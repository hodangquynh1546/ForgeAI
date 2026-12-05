import User from "../../../../../internal/model/user";
import env from "../../../utils/env";
import { signCoreAccessToken } from "../../auth/domain/coreToken";
import { callWorkAs } from "../../core/workClient";
import { workProjectsOf } from "../../work/domain/service";
import AiRun from "../../../../../internal/model/ai_run";
import Usecase from "../../../../../internal/model/usecase";
import { latestSpecVersion, lineageOf } from "../../work/domain/requirements";
import { canSeeProject } from "../../work/domain/service";
import { cancelRun, createRun, getRun, listRuns, RunError, view } from "../../ai_runs/domain/service";
import { answer, createFollowUp, retry } from "../../ai_runs/domain/lifecycle";

/**
 * "Việc của tôi" cho VS Code (ForgeAI Agent), gọi bằng token thiết bị. Module Công việc không biết token thiết bị nên Lõi
 * ký một access token Lõi rất ngắn (60 giây) cho CHÍNH người dùng của thiết bị (`sid = device:<id>`) và gọi module Công
 * việc thay mặt họ: quyền vẫn do module Công việc kiểm tra như khi họ mở web. Không lưu token này ở đâu.
 */
export interface MyTask {
  id: string; key: string; title: string; type: string; status: string; priority: string;
  dueDate: string | null; storyPoints: number | null; blocked: boolean;
  sprint: string | null; requirementChanged: boolean; webUrl: string;
}
export interface MyProjectTasks { projectId: string; projectName: string; projectKey: string | null; tasks: MyTask[] }

const STATUS_ORDER: Record<string, number> = { IN_PROGRESS: 0, CODE_REVIEW: 1, TESTING: 2, TO_DO: 3 };
const PRIORITY_ORDER: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

/** Việc chưa xong (không tính Epic), đang làm trước, rồi theo độ ưu tiên và hạn. Hàm thuần (có test). */
export function toMyTasks(issues: any[], webBase: string, projectId: string): MyTask[] {
  return (issues ?? [])
    .filter((i) => i && i.status !== "DONE" && i.type !== "EPIC")
    .map((i) => ({
      id: String(i.id), key: String(i.key), title: String(i.title ?? ""), type: String(i.type), status: String(i.status),
      priority: String(i.priority ?? "MEDIUM"), dueDate: i.dueDate ?? null, storyPoints: i.storyPoints ?? null, blocked: !!i.blocked,
      sprint: i.sprint && i.sprint.status !== "COMPLETED" ? String(i.sprint.name) : null,
      requirementChanged: !!i.spec?.change,
      webUrl: `${webBase}/project/${projectId}/work/issues/${i.id}`,
    }))
    .sort((a, b) =>
      (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9)
      || (PRIORITY_ORDER[a.priority] ?? 9) - (PRIORITY_ORDER[b.priority] ?? 9)
      || String(a.dueDate ?? "9999").localeCompare(String(b.dueDate ?? "9999"))
      || a.key.localeCompare(b.key, undefined, { numeric: true }));
}

export class MyTasksError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    Object.setPrototypeOf(this, MyTasksError.prototype);
  }
}

/** Access token Lõi 60 giây cho người dùng của thiết bị, dạng "Bearer …". */
export async function bearerFor(userId: string, deviceId: string): Promise<string> {
  const user: any = await User.findById(userId).select("email name system_role status").lean();
  if (!user || user.status === "INACTIVE") throw new MyTasksError(403, "ACCOUNT_LOCKED", "Tài khoản đã bị khoá");
  const token = signCoreAccessToken(user, `device:${deviceId}`, env.JWT_SECRET);
  return `Bearer ${token}`;
}

const webBase = () => env.CLIENT_URL.replace(/\/$/, "");

export async function myTasks(userId: string, deviceId: string): Promise<MyProjectTasks[]> {
  const bearer = await bearerFor(userId, deviceId);
  const me = await callWorkAs(bearer, "GET", "/api/me");
  if (!me.ok) throw new MyTasksError(me.status === 403 ? 403 : 502, "WORK_UNAVAILABLE", `Không đọc được module Công việc (${me.status || "không kết nối được"})`);
  const workUserId = String(me.body?.id ?? "");
  const projects = (await workProjectsOf(userId)).filter((p) => p.workProjectId);
  const rows = await Promise.all(projects.map(async (p) => {
    const r = await callWorkAs(bearer, "GET", `/api/projects/${p.workProjectId}/issues?assigneeId=${encodeURIComponent(workUserId)}&size=200&sort=rank`);
    if (!r.ok) return null; // dự án không còn quyền xem: bỏ qua, không làm hỏng cả danh sách
    return { projectId: p.projectId, projectName: p.name, projectKey: p.workProjectKey, tasks: toMyTasks(r.body?.items ?? [], webBase(), p.projectId) };
  }));
  return rows.filter((r): r is MyProjectTasks => !!r && r.tasks.length > 0).sort((a, b) => a.projectName.localeCompare(b.projectName));
}

const STATUSES = ["TO_DO", "IN_PROGRESS", "CODE_REVIEW", "TESTING", "DONE"];

export async function setMyTaskStatus(userId: string, deviceId: string, issueId: string, status: string): Promise<void> {
  if (!STATUSES.includes(status)) throw new MyTasksError(400, "BAD_STATUS", "Trạng thái không hợp lệ");
  const bearer = await bearerFor(userId, deviceId);
  const r = await callWorkAs(bearer, "PUT", `/api/issues/${encodeURIComponent(issueId)}/status`, { status });
  if (!r.ok) throw new MyTasksError(r.status || 502, r.body?.code ?? "WORK_ERROR", r.body?.detail ?? `Công việc trả ${r.status}`);
}

/** Giao task cho AI từ VS Code: tạo lượt chạy như nút "Giao cho AI" trên web (dự án phải đã liên kết kho GitHub). */
export async function runMyTask(userId: string, deviceId: string, projectId: string, issueId: string, instructions?: string, budgetUsd?: number | null) {
  const projects = await workProjectsOf(userId);
  if (!projects.some((p) => p.projectId === projectId)) throw new MyTasksError(404, "PROJECT_NOT_FOUND", "Không tìm thấy dự án");
  const bearer = await bearerFor(userId, deviceId);
  try {
    return await createRun({ userId, bearer, projectId, issueId, instructions, budgetUsd: budgetUsd ?? null });
  } catch (e) {
    if (e instanceof RunError) throw new MyTasksError(e.status, e.code, e.message);
    throw e;
  }
}

/* ---------- Khung ForgeAI trong VS Code: chi tiết task, bình luận, lượt chạy ---------- */

const userRef = (u: any) => (u ? { id: String(u.id), name: String(u.fullName ?? ""), avatarUrl: u.avatarUrl ?? null } : null);

/** Chi tiết task từ module Công việc → dạng gọn cho VS Code (hàm thuần, có test). */
export function toTaskDetail(detail: any, comments: any[], webBase: string, projectId: string) {
  const i = detail?.issue ?? detail ?? {};
  const change = i.spec?.change ?? null;
  return {
    id: String(i.id), key: String(i.key ?? ""), title: String(i.title ?? ""), type: String(i.type ?? ""), status: String(i.status ?? ""),
    priority: String(i.priority ?? "MEDIUM"), dueDate: i.dueDate ?? null, storyPoints: i.storyPoints ?? null,
    blocked: !!i.blocked, blockedReason: i.blockedReason ?? null, labels: Array.isArray(i.labels) ? i.labels.map(String) : [],
    sprint: i.sprint && i.sprint.status !== "COMPLETED" ? String(i.sprint.name) : null,
    description: String(i.description ?? ""), acceptanceCriteria: String(i.acceptanceCriteria ?? ""),
    reporter: userRef(i.reporter), assignee: userRef(i.assignee),
    parent: i.parent ? { key: String(i.parent.key ?? ""), title: String(i.parent.title ?? "") } : null,
    children: (detail?.children ?? []).map((c: any) => ({ id: String(c.id), key: String(c.key ?? ""), title: String(c.title ?? ""), status: String(c.status ?? "") })),
    checklist: (detail?.checklist ?? []).map((c: any) => ({ text: String(c.text ?? ""), done: !!c.done })),
    spec: i.spec?.usecaseId ? { usecaseId: String(i.spec.usecaseId), version: i.spec.specVersion ?? null } : null,
    requirementChange: change ? { fromVersion: change.fromVersion ?? null, toVersion: change.toVersion ?? null, removed: !!change.removed, diff: String(change.diff ?? "").slice(0, 20000) } : null,
    canEdit: Array.isArray(detail?.permissions) ? detail.permissions.includes("EDIT_ISSUES") : true,
    canComment: Array.isArray(detail?.permissions) ? detail.permissions.includes("COMMENT") : true,
    comments: (comments ?? []).map((c: any) => ({ id: String(c.id), author: userRef(c.author), body: String(c.body ?? ""), at: c.createdAt ?? null, edited: !!c.updatedAt && c.updatedAt !== c.createdAt })),
    webUrl: `${webBase}/project/${projectId}/work/issues/${i.id}`,
  };
}

async function projectOf(userId: string, projectId: string) {
  const project = (await workProjectsOf(userId)).find((p) => p.projectId === projectId);
  if (!project) throw new MyTasksError(404, "PROJECT_NOT_FOUND", "Không tìm thấy dự án");
  return project;
}

/** Tên use case gắn với task (theo phiên bản đặc tả mới nhất), hoặc null. */
async function usecaseName(projectId: string, lineage: string): Promise<string | null> {
  const version = await latestSpecVersion(projectId);
  if (!version) return null;
  const rows: any[] = await Usecase.find({ version_id: version.id }).select("name lineage_id").lean();
  const uc = rows.find((u) => lineageOf(u) === lineage);
  return uc ? String(uc.name ?? "") : null;
}

export async function taskDetail(userId: string, deviceId: string, projectId: string, issueId: string) {
  await projectOf(userId, projectId);
  const bearer = await bearerFor(userId, deviceId);
  const id = encodeURIComponent(issueId);
  const [d, c] = await Promise.all([callWorkAs(bearer, "GET", `/api/issues/${id}`), callWorkAs(bearer, "GET", `/api/issues/${id}/comments`)]);
  if (!d.ok) throw new MyTasksError(d.status === 404 || d.status === 403 ? 404 : 502, "TASK_NOT_FOUND", "Không đọc được task ở Công việc");
  const task = toTaskDetail(d.body, c.ok && Array.isArray(c.body) ? c.body : [], webBase(), projectId);
  const [usecase, runs] = await Promise.all([
    task.spec ? usecaseName(projectId, task.spec.usecaseId).catch(() => null) : Promise.resolve(null),
    listRuns(projectId, { issueId: task.id, limit: 20 }),
  ]);
  return { ...task, projectId, usecaseName: usecase, runs };
}

export async function addTaskComment(userId: string, deviceId: string, projectId: string, issueId: string, body: string) {
  await projectOf(userId, projectId);
  const text = String(body ?? "").trim();
  if (!text) throw new MyTasksError(400, "INVALID_BODY", "Bình luận không được để trống");
  if (text.length > 5000) throw new MyTasksError(400, "INVALID_BODY", "Bình luận tối đa 5000 ký tự");
  const bearer = await bearerFor(userId, deviceId);
  const r = await callWorkAs(bearer, "POST", `/api/issues/${encodeURIComponent(issueId)}/comments`, { body: text, mentions: [] });
  if (!r.ok) throw new MyTasksError(r.status || 502, r.body?.code ?? "WORK_ERROR", r.body?.detail ?? `Công việc trả ${r.status}`);
  return r.body;
}

/** Lượt chạy gần đây tôi giao hoặc tôi chạy (mọi dự án còn quyền xem). */
export async function myRuns(userId: string, limit = 20) {
  const rows: any[] = await AiRun.find({ $or: [{ requested_by: userId }, { runner_id: userId }] })
    .select("-events").sort({ created_at: -1 }).limit(Math.min(Math.max(limit, 1), 50)).lean();
  const visible = new Map<string, boolean>();
  const out = [];
  for (const r of rows) {
    const pid = String(r.project_id);
    if (!visible.has(pid)) visible.set(pid, await canSeeProject(userId, pid));
    if (visible.get(pid)) out.push(view(r));
  }
  return out;
}

/** Lượt chạy thành viên dự án được xem/điều khiển từ VS Code (như trên web). */
async function visibleRun(userId: string, runId: string) {
  if (!/^[a-f\d]{24}$/i.test(runId)) throw new MyTasksError(404, "RUN_NOT_FOUND", "Không tìm thấy lượt chạy");
  const run: any = await AiRun.findById(runId).select("project_id").lean();
  if (!run || !(await canSeeProject(userId, String(run.project_id)))) throw new MyTasksError(404, "RUN_NOT_FOUND", "Không tìm thấy lượt chạy");
  return runId;
}

const asMyTasksError = async <T>(p: Promise<T>): Promise<T> => {
  try { return await p; } catch (e) {
    if (e instanceof RunError) throw new MyTasksError(e.status, e.code, e.message);
    throw e;
  }
};

export type RunAction = "cancel" | "answer" | "retry" | "follow-up";

export async function runView(userId: string, runId: string) {
  return getRun(await visibleRun(userId, runId));
}

export async function runAction(userId: string, runId: string, action: RunAction, text?: string) {
  const id = await visibleRun(userId, runId);
  const body = String(text ?? "").trim().slice(0, 20000);
  if ((action === "answer" || action === "follow-up") && !body) throw new MyTasksError(400, "INVALID_BODY", action === "answer" ? "Cần câu trả lời" : "Cần nội dung cần sửa");
  if (action === "cancel") return asMyTasksError(cancelRun(id, userId));
  if (action === "answer") return asMyTasksError(answer(id, userId, body));
  if (action === "retry") return asMyTasksError(retry(id, userId));
  return asMyTasksError(createFollowUp(id, { requestedBy: userId, instructions: body }));
}
