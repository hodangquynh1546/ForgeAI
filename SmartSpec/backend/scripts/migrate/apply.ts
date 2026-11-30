/**
 * Thực thi kế hoạch gộp (sprint 4: viết + thử; sprint 5: chạy trên bản sao; sprint 6: chạy thật).
 *
 * Thứ tự: (1) Lõi — tạo người dùng còn thiếu (giữ hash bcrypt cũ), nhận mật khẩu mới hơn, tạo dự án chỉ có ở Công việc,
 * hợp thành viên, ghi `work_link` cho cặp đã có; (2) Công việc — gửi trạng thái của MỌI người dùng và dự án Lõi qua
 * `POST /api/integrations/core/events` (cùng đường với sự kiện thường): Công việc gắn `core_id`/`core_project_id` theo
 * email/gợi ý dự án, tạo dự án còn thiếu, đặt thành viên = của Lõi (đã là hợp hai bên ở bước 1).
 *
 * Chạy lại an toàn: mỗi lần lập kế hoạch từ trạng thái hiện tại, hành động đã làm không còn trong kế hoạch.
 */
import fs from "fs";
import mongoose from "mongoose";
import Project from "../../internal/model/project";
import User from "../../internal/model/user";
import Version from "../../internal/model/version";
import { temporaryPassword } from "../../executable/command-ingress/features/auth/domain/coreToken";
import { projectState, sendStates, userState } from "../../executable/command-ingress/features/core/events";
import { rememberWorkLink } from "../../executable/command-ingress/features/work/domain/service";
import { MergePlan, normalizeEmail, Snapshot } from "./plan";

export interface ApplyLog {
  at: string;
  step: string;
  detail: string;
  ok: boolean;
}

export async function applyPlan(plan: MergePlan, snapshot: Snapshot, journal: (e: ApplyLog) => void): Promise<{ coreWrites: number; workFailures: number; temporary: Array<{ email: string; password: string }> }> {
  let coreWrites = 0;
  const log = (step: string, detail: string, ok = true) => journal({ at: new Date().toISOString(), step, detail, ok });
  const workUser = new Map(snapshot.workUsers.map((u) => [u.id, u]));
  const temporary: Array<{ email: string; password: string }> = [];

  // ---------------------------------------------------------------- 1. Lõi: người dùng
  for (const a of plan.users) {
    if (a.kind === "create-core-user") {
      const exists = await User.findOne({ email: a.email }).select("_id").lean();
      if (exists) { log("user.create", `${a.email} đã có`); continue; }
      const password = a.passwordHash ?? null;
      const temp = password ? null : temporaryPassword();
      await new User({
        email: a.email, name: a.name || a.email.split("@")[0], email_verified: true,
        password: password ?? (await (await import("bcrypt")).hash(temp!, 10)),
        password_changed_at: workUser.get(a.workId)?.passwordChangedAt ?? new Date(), must_change_password: !password,
      }).save();
      if (temp) temporary.push({ email: a.email, password: temp });
      coreWrites++;
      log("user.create", a.email);
    } else if (a.kind === "link" && a.adoptWorkPassword) {
      const w = workUser.get(a.workId)!;
      const hash = w.passwordHash.replace(/^\{bcrypt\}/, "");
      await User.updateOne({ _id: a.coreId }, { $set: { password: hash, password_changed_at: w.passwordChangedAt } });
      coreWrites++;
      log("user.password", `${a.email}: nhận mật khẩu mới hơn từ Công việc`);
    }
  }

  const coreIdOf = async (email: string | null) => {
    if (!email) return null;
    const u: any = await User.findOne({ email: normalizeEmail(email) }).select("_id").lean();
    return u ? String(u._id) : null;
  };
  const member = (userId: string, role: string, by: string) => ({
    user_id: userId, role, status: "accepted", invited_by: by, invited_at: new Date(), responded_at: new Date(),
    history: [{ action: "accepted", by, at: new Date() }],
  });

  // ---------------------------------------------------------------- 1. Lõi: dự án
  const coreOfWork = new Map<string, string>();
  for (const a of plan.projects) {
    if (a.kind === "link") {
      coreOfWork.set(a.workProjectId, a.coreProjectId);
      if (a.source === "bridge") {
        const wp = snapshot.workProjects.find((p) => p.id === a.workProjectId);
        await rememberWorkLink(a.coreProjectId, { project_id: a.workProjectId, project_key: wp?.key ?? null });
        coreWrites++;
        log("project.link", `${a.coreProjectId} ↔ ${a.workProjectId}`);
      }
    } else if (a.kind === "create-core-project") {
      const ownerId = await coreIdOf(a.ownerEmail);
      if (!ownerId) { log("project.create", `${a.name}: không có chủ ở Lõi`, false); continue; }
      const wp = snapshot.workProjects.find((p) => p.id === a.workProjectId);
      const p: any = await Project.create({
        name: a.name, description: a.name, owner_id: ownerId, language: "vi-VN", members: [member(ownerId, "owner", ownerId)],
        ...(a.archived ? { status: { is_trashed: true, trashed_at: new Date() } } : {}),
        work_link: { project_id: a.workProjectId, project_key: wp?.key ?? null, linked_at: new Date() },
      });
      const v: any = await Version.create({ project_id: p._id, version_number: 1, status: "completed", stage: "completed", created_by: ownerId });
      await Project.updateOne({ _id: p._id }, { $set: { current_version: v._id } });
      coreOfWork.set(a.workProjectId, String(p._id));
      coreWrites++;
      log("project.create", `${a.name} (${a.workProjectId}) → ${p._id}`);
    }
  }

  // ---------------------------------------------------------------- 1. Lõi: thành viên (hợp hai bên, không hạ vai trò)
  for (const a of plan.members) {
    if (a.kind === "add-work-member") continue; // bước 2 đặt thành viên Công việc = của Lõi
    const projectId = a.coreProjectId ?? (a.kind === "add-core-member" ? coreOfWork.get(a.workProjectId) : undefined);
    const userId = await coreIdOf(a.email);
    if (!projectId || !userId) { log(`member.${a.kind}`, `${a.email}: thiếu dự án/người dùng`, false); continue; }
    const p: any = await Project.findById(projectId).select("owner_id members").lean();
    if (!p || String(p.owner_id) === userId) continue;
    if (a.kind === "raise-core-role") {
      await Project.updateOne({ _id: projectId, "members.user_id": userId }, { $set: { "members.$.role": a.to } });
    } else {
      const existing = (p.members ?? []).find((m: any) => String(m.user_id) === userId);
      if (existing) {
        await Project.updateOne({ _id: projectId, "members.user_id": userId }, { $set: { "members.$.status": "accepted", "members.$.role": a.role } });
      } else {
        await Project.updateOne({ _id: projectId }, { $push: { members: member(userId, a.role, String(p.owner_id)) } });
      }
    }
    coreWrites++;
    log(`member.${a.kind}`, `${a.email} @ ${projectId}`);
  }

  // ---------------------------------------------------------------- 2. Công việc: trạng thái của mọi người dùng và dự án Lõi
  let workFailures = 0;
  const userIds: any[] = await User.find({}).select("_id").lean();
  for (let i = 0; i < userIds.length; i += 100) {
    const states = (await Promise.all(userIds.slice(i, i + 100).map((u) => userState(String(u._id))))).filter(Boolean) as any[];
    const r = await sendStates(states, []);
    workFailures += r.failures.length;
    r.failures.forEach((f) => log("work.user", `${f.id}: ${f.code} ${f.message}`, false));
  }
  const projectIds: any[] = await Project.find({}).select("_id status").lean();
  for (let i = 0; i < projectIds.length; i += 20) {
    const states = (await Promise.all(projectIds.slice(i, i + 20).map((p) => projectState(String(p._id))))).filter(Boolean) as any[];
    // dự án trong thùng rác chưa từng có ở Công việc: không tạo mới chỉ để lưu trữ
    const send = states.filter((s) => !(s.archived && !s.workProjectId));
    if (!send.length) continue;
    const r = await sendStates([], send);
    workFailures += r.failures.length;
    r.projects.forEach((p) => log("work.project", `${p.coreProjectId} → ${p.workProjectId} ${p.created ? "(tạo mới)" : ""}`));
    r.failures.forEach((f) => log("work.project", `${f.id}: ${f.code} ${f.message}`, false));
  }

  if (temporary.length) log("user.temporary-passwords", `${temporary.length} tài khoản nhận mật khẩu tạm (temporary-passwords.csv, xoá sau khi gửi)`);
  return { coreWrites, workFailures, temporary };
}

/** Ghi danh sách mật khẩu tạm ra file riêng (chỉ khi có), quyền đọc hạn chế. */
export function writeTemporaryPasswords(dir: string, list: Array<{ email: string; password: string }>): void {
  if (!list.length) return;
  const file = `${dir}/temporary-passwords.csv`;
  fs.writeFileSync(file, "email,password\n" + list.map((t) => `${t.email},${t.password}`).join("\n") + "\n", { mode: 0o600 });
}

export async function connectCore(uri: string): Promise<void> {
  await mongoose.connect(uri);
}

export async function disconnectCore(): Promise<void> {
  await mongoose.disconnect();
}
