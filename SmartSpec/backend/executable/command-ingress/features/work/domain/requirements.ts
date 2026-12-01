import env from "../../../utils/env";
import crypto from "crypto";
import Project from "../../../../../internal/model/project";
import Usecase from "../../../../../internal/model/usecase";
import Version from "../../../../../internal/model/version";
import logger from "../../../../../lib/logger";
import { callWork } from "../../core/workClient";

/**
 * "Yêu cầu đã thay đổi": task ở module Công việc nhớ use case (`usecase_id` = lineage, ổn định qua các phiên bản) và
 * phiên bản đặc tả đã dùng. Khi một phiên bản mới hoàn tất, Lõi so từng use case với mốc đã báo lần trước
 * (`project.requirements_baseline`: phiên bản + băm nội dung từng use case), gửi các use case đổi/bị bỏ kèm phần khác
 * biệt sang Công việc (`POST /api/integrations/core/requirement-changes`), rồi dời mốc. Nội dung so sánh là văn bản
 * chuẩn hoá của use case (tất định), nên đổi thứ tự lưu hay trường kỹ thuật không tạo cảnh báo giả.
 */

const list = (xs: unknown): any[] => (Array.isArray(xs) ? xs : []);
const t = (s: unknown) => String(s ?? "").trim();

/** Văn bản chuẩn hoá của một use case: mỗi ý một dòng, theo thứ tự cố định. */
export function usecaseLines(uc: any): string[] {
  const lines: string[] = [];
  const add = (label: string, value: unknown) => { if (t(value)) lines.push(`${label}: ${t(value)}`); };
  add("Tên", uc.name);
  add("Mô tả", uc.description);
  add("Tác nhân", uc.actor?.name);
  add("Mục tiêu", uc.goal);
  add("Độ ưu tiên", uc.priority);
  add("Kích hoạt", uc.trigger?.event);
  list(uc.preconditions).forEach((p, i) => add(`Tiền điều kiện ${i + 1}`, p));
  list(uc.main_flow).forEach((s, i) => {
    add(`Bước ${s.step ?? i + 1}`, [t(s.actor), t(s.action)].filter(Boolean).join(": "));
    add(`Bước ${s.step ?? i + 1} kết quả`, s.expected_result);
  });
  list(uc.alternative_flows).forEach((a, i) => add(`Luồng thay thế ${a.id || i + 1} (bước ${a.at_step})`, [t(a.condition), t(a.system_response)].filter(Boolean).join(" → ")));
  list(uc.exceptions).forEach((e, i) => add(`Ngoại lệ ${e.id || i + 1} (bước ${e.at_step})`, [t(e.description), t(e.system_response)].filter(Boolean).join(" → ")));
  list(uc.postconditions).forEach((p, i) => add(`Hậu điều kiện ${i + 1}`, p));
  list(uc.rules).forEach((r, i) => add(`Quy tắc ${r.id || i + 1}`, typeof r === "string" ? r : r.description));
  list(uc.inputs).forEach((x) => add("Đầu vào", typeof x === "string" ? x : `${t(x.name)} (${t(x.type)}${x.required === false ? ", không bắt buộc" : ""})`));
  list(uc.outputs).forEach((x) => add("Đầu ra", typeof x === "string" ? x : `${t(x.name)} (${t(x.type)})`));
  return lines;
}

export const lineageOf = (uc: any) => String(uc.lineage_id || uc._id);
export const fingerprint = (uc: any) => crypto.createHash("sha256").update(usecaseLines(uc).join("\n")).digest("hex");

/** Khác biệt theo dòng (LCS), dạng "- cũ" / "+ mới"; dòng giống nhau bỏ qua. */
export function diffLines(before: string[], after: string[]): string {
  const n = before.length, m = after.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    dp[i][j] = before[i] === after[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }
  const out: string[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (before[i] === after[j]) { i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) out.push(`- ${before[i++]}`);
    else out.push(`+ ${after[j++]}`);
  }
  while (i < n) out.push(`- ${before[i++]}`);
  while (j < m) out.push(`+ ${after[j++]}`);
  return out.join("\n");
}

/** Phiên bản đặc tả mới nhất đã hoàn tất của dự án (cái task được tạo theo). */
export async function latestSpecVersion(projectId: string): Promise<{ id: string; number: string } | null> {
  const v: any = await Version.findOne({ project_id: projectId, status: "completed" }).sort({ created_at: -1 }).select("version_number").lean();
  return v ? { id: String(v._id), number: String(v.version_number ?? "") } : null;
}

export async function usecasesOf(versionId: string): Promise<Map<string, any>> {
  const rows: any[] = await Usecase.find({ version_id: versionId }).lean();
  return new Map(rows.map((u) => [lineageOf(u), u]));
}

export interface RequirementChange { usecaseId: string; name: string; removed: boolean; diff: string }

/** Use case đổi giữa mốc cũ (băm + phiên bản) và phiên bản hiện tại. */
export async function changesSince(baseline: { version_id: string; hashes: Record<string, string> }, current: Map<string, any>): Promise<RequirementChange[]> {
  const changes: RequirementChange[] = [];
  let before: Map<string, any> | null = null;
  const old = async () => (before ??= await usecasesOf(baseline.version_id));
  for (const [lineage, uc] of Array.from(current.entries())) {
    const prev = baseline.hashes[lineage];
    if (!prev || prev === fingerprint(uc)) continue; // mới thêm (chưa có task) hoặc không đổi
    const was = (await old()).get(lineage);
    changes.push({ usecaseId: lineage, name: t(uc.name), removed: false, diff: diffLines(was ? usecaseLines(was) : [], usecaseLines(uc)) });
  }
  for (const lineage of Object.keys(baseline.hashes)) {
    if (current.has(lineage)) continue;
    const was = (await old()).get(lineage);
    changes.push({ usecaseId: lineage, name: t(was?.name), removed: true, diff: was ? diffLines(usecaseLines(was), []) : "" });
  }
  return changes;
}

/** So phiên bản mới nhất với mốc, báo Công việc, dời mốc. Lần đầu chỉ đặt mốc. */
export async function checkRequirements(projectId: string): Promise<{ version: string | null; changes: number; sent: boolean }> {
  const latest = await latestSpecVersion(projectId);
  if (!latest) return { version: null, changes: 0, sent: false };
  const project: any = await Project.findById(projectId).select("requirements_baseline work_link").lean();
  if (!project) return { version: null, changes: 0, sent: false };
  const baseline = project.requirements_baseline;
  if (baseline?.version_id === latest.id) return { version: latest.number, changes: 0, sent: false };
  const current = await usecasesOf(latest.id);
  const hashes: Record<string, string> = {};
  current.forEach((uc, lineage) => { hashes[lineage] = fingerprint(uc); });
  const changes = baseline ? await changesSince(baseline, current) : [];
  let sent = false;
  if (changes.length && project.work_link?.project_id) {
    const r = await callWork("POST", "/api/integrations/core/requirement-changes", { coreProjectId: String(projectId), workProjectId: project.work_link.project_id, version: latest.number, changes });
    if (!r.ok && !r.skipped) throw new Error(`Công việc trả ${r.status}`); // giữ mốc cũ: lần sau thử lại
    sent = r.ok;
  }
  await Project.updateOne({ _id: projectId }, { $set: { requirements_baseline: { version_id: latest.id, version_number: latest.number, hashes, at: new Date() } } });
  return { version: latest.number, changes: changes.length, sent };
}

const timers = new Map<string, NodeJS.Timeout>();

/** Gọi khi use case/phiên bản của dự án đổi (cùng chỗ với đồng bộ WorkHub); gộp trong 10 giây. */
export function scheduleRequirementCheck(projectId: string, delayMs = 10_000): void {
  // chạy ở cả giai đoạn 1 (Bridge) khi đã cấu hình khoá nội bộ với Công việc; không có khoá thì không gửi được
  if (!env.INTEGRATION_KEY || !projectId) return;
  clearTimeout(timers.get(projectId));
  const timer = setTimeout(() => {
    timers.delete(projectId);
    checkRequirements(projectId).catch((e) => {
      logger.warn(`[requirements] ${projectId}: ${(e as Error).message}`);
      scheduleRequirementCheck(projectId, 60_000);
    });
  }, delayMs);
  timer.unref?.();
  timers.set(projectId, timer);
}

/** Khác biệt của một use case giữa phiên bản `from` (số hiệu, ví dụ 1.0) và phiên bản mới nhất. */
export async function usecaseDiff(projectId: string, lineageId: string, fromNumber: string): Promise<{ from: string; to: string; diff: string } | null> {
  const latest = await latestSpecVersion(projectId);
  const from: any = await Version.findOne({ project_id: projectId, version_number: fromNumber }).select("_id version_number").lean();
  if (!latest || !from) return null;
  const [a, b] = await Promise.all([usecasesOf(String(from._id)), usecasesOf(latest.id)]);
  const before = a.get(lineageId), after = b.get(lineageId);
  if (!before && !after) return null;
  return { from: fromNumber, to: latest.number, diff: diffLines(before ? usecaseLines(before) : [], after ? usecaseLines(after) : []) };
}
