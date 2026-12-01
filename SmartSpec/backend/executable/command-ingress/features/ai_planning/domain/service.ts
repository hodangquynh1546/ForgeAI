import Project from "../../../../../internal/model/project";
import Usecase from "../../../../../internal/model/usecase";
import { complete } from "../../ai_gateway/domain/gateway";
import { callWorkAs } from "../../core/workClient";
import { usecaseIssues } from "../../work/domain/progress";
import { latestSpecVersion, lineageOf, usecaseLines } from "../../work/domain/requirements";
import { BacklogIssue, BreakdownItem, extractJson, Member, parseBreakdown, parseSprintPlan, SprintProposal } from "./parse";

/**
 * AI chia task và AI lập kế hoạch sprint (sprint 9). Hai bước cho cả hai: **đề xuất** (Claude qua Cổng AI, không ghi gì)
 * → người dùng xem/sửa → **áp dụng** (tạo task / sprint ở module Công việc bằng chính token của người dùng, nên quyền
 * kiểm tra ở đó). AI không bao giờ đổi trạng thái task (không đặt DONE), không tự bắt đầu sprint.
 */
export class PlanningError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    Object.setPrototypeOf(this, PlanningError.prototype);
  }
}

async function workProjectOf(projectId: string): Promise<string> {
  const p: any = await Project.findById(projectId).select("work_link").lean();
  if (!p?.work_link?.project_id) throw new PlanningError(409, "WORK_NOT_LINKED", "Dự án chưa có phân hệ Công việc");
  return String(p.work_link.project_id);
}

function workError(r: { status: number; body?: any }, what: string): PlanningError {
  const msg = r.body?.message ?? r.body?.error ?? (r.status ? `HTTP ${r.status}` : "không kết nối được");
  return new PlanningError(r.status === 403 ? 403 : 502, r.status === 403 ? "WORK_FORBIDDEN" : "WORK_UNAVAILABLE", `${what}: ${msg}`);
}

// ------------------------------------------------------------------ chia task

const BREAKDOWN_SYSTEM =
  "Bạn là tech lead nhiều kinh nghiệm, chia use case thành việc lập trình cụ thể cho một nhóm Scrum. Mỗi use case thành " +
  "một User Story (tiêu đề dạng \"Là <tác nhân>, tôi muốn … để …\", tiêu chí chấp nhận dạng Given/When/Then, điểm Fibonacci) " +
  "và 2–10 việc con độc lập, mỗi việc ≤ 1 ngày công, có lĩnh vực (FE, BE, DB, QA, DEVOPS, DOC) và giờ ước lượng. " +
  "Bám sát nội dung use case, không bịa tính năng. Chỉ trả JSON hợp lệ, không lời dẫn.";

export interface BreakdownProposal { specVersion: string; items: BreakdownItem[]; skipped: Array<{ usecaseId: string; name: string; reason: string }>; costUsd: number }

export async function proposeBreakdown(opts: { userId: string; projectId: string; usecaseIds?: string[]; language?: "vi" | "en"; note?: string }): Promise<BreakdownProposal> {
  const version = await latestSpecVersion(opts.projectId);
  if (!version) throw new PlanningError(409, "NO_SPEC", "Dự án chưa có phiên bản đặc tả hoàn tất để chia task");
  const all: any[] = await Usecase.find({ version_id: version.id }).lean();
  const wanted = opts.usecaseIds?.length ? new Set(opts.usecaseIds.map(String)) : null;
  let usecases = all.filter((u) => !wanted || wanted.has(lineageOf(u)));
  if (!usecases.length) throw new PlanningError(400, "NO_USECASES", "Không có use case nào để chia");

  // use case đã có task con thì bỏ qua (tránh tạo trùng); đã có story nhưng chưa có việc con thì vẫn chia
  const skipped: BreakdownProposal["skipped"] = [];
  const issues = (await usecaseIssues(opts.projectId)) ?? [];
  const withSubtasks = new Set(issues.filter((i) => i.type === "SUB_TASK").map((i) => i.spec?.usecaseId).filter(Boolean));
  usecases = usecases.filter((u) => {
    if (!withSubtasks.has(lineageOf(u))) return true;
    skipped.push({ usecaseId: lineageOf(u), name: String(u.name ?? ""), reason: "Đã có việc con" });
    return false;
  });
  if (usecases.length > 25) {
    usecases.slice(25).forEach((u) => skipped.push({ usecaseId: lineageOf(u), name: String(u.name ?? ""), reason: "Quá 25 use case mỗi lần: chạy lại cho phần còn lại" }));
    usecases = usecases.slice(0, 25);
  }
  if (!usecases.length) return { specVersion: version.number, items: [], skipped, costUsd: 0 };

  const known = new Map(usecases.map((u) => [lineageOf(u), String(u.name ?? "")]));
  const lang = opts.language === "en" ? "English" : "tiếng Việt";
  const prompt = [
    `Viết bằng ${lang}. Chia các use case sau (đặc tả phiên bản ${version.number}).`,
    opts.note ? `Ghi chú của người dùng: ${String(opts.note).slice(0, 1000)}` : "",
    ...usecases.map((u) => `<usecase id="${lineageOf(u)}">\n${usecaseLines(u).join("\n")}\n</usecase>`),
    'Trả về đúng dạng: {"items":[{"usecaseId":"<id ở trên>","story":{"title":"","description":"","acceptanceCriteria":"","storyPoints":3},' +
      '"tasks":[{"title":"","description":"","area":"BE","estimateHours":4,"acceptanceCriteria":""}]}]}',
  ].filter(Boolean).join("\n\n");

  const r = await complete({ feature: "ai_task_breakdown", userId: opts.userId, projectId: opts.projectId, system: BREAKDOWN_SYSTEM, prompt, maxTokens: 32000, effort: "medium" });
  let parsed: unknown;
  try { parsed = extractJson(r.text); } catch (e) { throw new PlanningError(502, "AI_BAD_OUTPUT", `Không đọc được đề xuất của AI: ${(e as Error).message}`); }
  return { specVersion: version.number, items: parseBreakdown(parsed, known), skipped, costUsd: r.costUsd };
}

export interface BreakdownApplied { usecaseId: string; storyId: string; storyKey: string; storyCreated: boolean; tasks: string[]; errors: string[] }

/**
 * Tạo task ở Công việc: dùng lại User Story của use case nếu đã có, nếu không thì tạo; rồi tạo các việc con (SUB_TASK).
 * Mọi task mang `usecaseId` + `specVersion` (cờ "Yêu cầu đã thay đổi" áp cho cả việc con) và nhãn `ai`.
 */
export async function applyBreakdown(bearer: string, projectId: string, specVersion: string, items: BreakdownItem[]): Promise<BreakdownApplied[]> {
  const wp = await workProjectOf(projectId);
  const known = new Map<string, string>();
  const allowed: any[] = await Usecase.find({ project_id: projectId }).select("_id lineage_id name").lean();
  allowed.forEach((u) => known.set(lineageOf(u), String(u.name ?? "")));
  const clean = parseBreakdown({ items }, known); // dữ liệu người dùng đã sửa: kiểm tra lại như câu trả lời AI
  if (!clean.length) throw new PlanningError(400, "NOTHING_TO_APPLY", "Không có use case hợp lệ để tạo task");

  const issues = (await usecaseIssues(projectId)) ?? [];
  const out: BreakdownApplied[] = [];
  for (const item of clean) {
    const res: BreakdownApplied = { usecaseId: item.usecaseId, storyId: "", storyKey: "", storyCreated: false, tasks: [], errors: [] };
    const existing = issues.find((i) => i.type === "USER_STORY" && i.spec?.usecaseId === item.usecaseId);
    if (existing) {
      res.storyId = existing.id; res.storyKey = existing.key;
    } else {
      const r = await callWorkAs(bearer, "POST", `/api/projects/${wp}/issues`, {
        type: "USER_STORY", title: item.story.title, description: item.story.description || null,
        acceptanceCriteria: item.story.acceptanceCriteria || null, storyPoints: item.story.storyPoints,
        labels: ["ai"], usecaseId: item.usecaseId, specVersion,
      });
      if (!r.ok) {
        if (r.status === 401 || r.status === 403) throw workError(r, "Không tạo được User Story");
        res.errors.push(`Story: ${r.body?.message ?? `HTTP ${r.status}`}`);
        out.push(res);
        continue;
      }
      res.storyId = r.body.id; res.storyKey = r.body.key; res.storyCreated = true;
    }
    for (const t of item.tasks) {
      const r = await callWorkAs(bearer, "POST", `/api/projects/${wp}/issues`, {
        type: "SUB_TASK", parentId: res.storyId, title: t.title, description: t.description || null,
        acceptanceCriteria: t.acceptanceCriteria || null, originalEstimateMinutes: Math.round(t.estimateHours * 60),
        labels: ["ai", t.area.toLowerCase()], usecaseId: item.usecaseId, specVersion,
      });
      if (r.ok) res.tasks.push(r.body.key);
      else res.errors.push(`${t.title}: ${r.body?.message ?? `HTTP ${r.status}`}`);
    }
    out.push(res);
  }
  return out;
}

// ------------------------------------------------------------------ lập sprint

const SPRINT_SYSTEM =
  "Bạn là Scrum Master. Chọn việc từ backlog cho sprint tới: ưu tiên theo thứ tự backlog và độ ưu tiên, giữ tổng điểm " +
  "trong năng lực của nhóm, gom việc cùng một story/use case, không chọn việc bị chặn, chia đều tải theo điểm đang mở " +
  "của từng người. Đặt mục tiêu sprint một câu. Chỉ trả JSON hợp lệ, không lời dẫn.";

export interface SprintContext { workProjectId: string; backlog: BacklogIssue[]; members: Member[]; velocity: number | null }

export async function sprintContext(bearer: string, projectId: string): Promise<SprintContext> {
  const wp = await workProjectOf(projectId);
  const [list, members, workload, velocity] = await Promise.all([
    callWorkAs(bearer, "GET", `/api/projects/${wp}/issues?unplanned=true&status=TO_DO&sort=rank&size=100`),
    callWorkAs(bearer, "GET", `/api/projects/${wp}/members`),
    callWorkAs(bearer, "GET", `/api/projects/${wp}/reports/workload`),
    callWorkAs(bearer, "GET", `/api/projects/${wp}/reports/velocity`),
  ]);
  if (!list.ok) throw workError(list, "Không đọc được backlog");
  if (!members.ok) throw workError(members, "Không đọc được thành viên");
  const open = new Map<string, number>((workload.ok ? workload.body?.rows ?? [] : []).map((r: any) => [String(r.userId), Number(r.openPoints) || 0]));
  return {
    workProjectId: wp,
    // việc con đi theo cha khi đưa vào sprint (includeChildren), không chọn riêng
    backlog: (list.body?.items ?? []).filter((i: any) => i.type !== "SUB_TASK" && i.type !== "EPIC").map((i: any) => ({
      id: String(i.id), key: String(i.key), type: String(i.type), title: String(i.title), storyPoints: i.storyPoints ?? null,
      priority: String(i.priority ?? "MEDIUM"), blocked: !!i.blocked, assigneeId: i.assignee?.id ? String(i.assignee.id) : null,
    })),
    members: (members.body ?? []).map((m: any) => ({ userId: String(m.userId), email: String(m.email ?? ""), name: String(m.fullName ?? ""), openPoints: open.get(String(m.userId)) ?? 0 })),
    velocity: velocity.ok && velocity.body?.average != null ? Number(velocity.body.average) : null,
  };
}

export async function proposeSprint(opts: { userId: string; bearer: string; projectId: string; capacityPoints?: number | null; days?: number; note?: string }): Promise<SprintProposal & { velocity: number | null; costUsd: number }> {
  const ctx = await sprintContext(opts.bearer, opts.projectId);
  const candidates = ctx.backlog.filter((i) => !i.blocked);
  if (!candidates.length) throw new PlanningError(409, "BACKLOG_EMPTY", "Backlog không còn việc nào chưa vào sprint");
  const capacity = opts.capacityPoints && opts.capacityPoints > 0 ? opts.capacityPoints : ctx.velocity ? Math.round(ctx.velocity) : null;
  const prompt = [
    `Sprint dài ${opts.days ?? 14} ngày. Năng lực: ${capacity ? `${capacity} điểm` : "chưa biết (nhóm chưa có sprint nào): chọn vừa sức, khoảng 20 điểm"}.`,
    ctx.velocity != null ? `Vận tốc trung bình 3 sprint gần nhất: ${ctx.velocity} điểm.` : "",
    opts.note ? `Ghi chú của người dùng: ${String(opts.note).slice(0, 1000)}` : "",
    "Thành viên (email | tên | điểm đang mở):\n" + ctx.members.map((m) => `${m.email} | ${m.name} | ${m.openPoints}`).join("\n"),
    "Backlog theo thứ tự ưu tiên (key | loại | độ ưu tiên | điểm | tiêu đề):\n" +
      candidates.map((i) => `${i.key} | ${i.type} | ${i.priority} | ${i.storyPoints ?? "?"} | ${i.title}`).join("\n"),
    'Trả về đúng dạng: {"name":"Sprint …","goal":"…","issues":[{"key":"ABC-1","assignee":"email thành viên","reason":"…"}],"risks":["…"]}',
  ].filter(Boolean).join("\n\n");
  const r = await complete({ feature: "ai_sprint_planning", userId: opts.userId, projectId: opts.projectId, system: SPRINT_SYSTEM, prompt, maxTokens: 16000, effort: "medium" });
  let parsed: unknown;
  try { parsed = extractJson(r.text); } catch (e) { throw new PlanningError(502, "AI_BAD_OUTPUT", `Không đọc được đề xuất của AI: ${(e as Error).message}`); }
  return { ...parseSprintPlan(parsed, ctx.backlog, ctx.members, capacity), velocity: ctx.velocity, costUsd: r.costUsd };
}

/**
 * Áp dụng kế hoạch: tạo sprint (chưa bắt đầu) hoặc dùng sprint đã chọn, đưa việc vào (kèm việc con), giao người.
 * Không đổi trạng thái việc, không bắt đầu sprint: PM bắt đầu khi đã xem lại.
 */
export async function applySprint(bearer: string, projectId: string, plan: {
  sprintId?: string | null; name?: string; goal?: string; startDate?: string; endDate?: string; capacityPoints?: number | null;
  issues: Array<{ id: string; assigneeId?: string | null }>;
}): Promise<{ sprintId: string; added: number; assigned: number; errors: string[] }> {
  const ctx = await sprintContext(bearer, projectId);
  const inBacklog = new Map(ctx.backlog.map((i) => [i.id, i]));
  const memberIds = new Set(ctx.members.map((m) => m.userId));
  const rows = (plan.issues ?? []).filter((i) => inBacklog.has(String(i.id)) && !inBacklog.get(String(i.id))!.blocked);
  if (!rows.length) throw new PlanningError(400, "NOTHING_TO_APPLY", "Không có việc hợp lệ (phải còn trong backlog, không bị chặn)");

  let sprintId = plan.sprintId ? String(plan.sprintId) : "";
  if (!sprintId) {
    const start = plan.startDate ?? new Date().toISOString().slice(0, 10);
    const end = plan.endDate ?? new Date(Date.parse(start) + 13 * 86_400_000).toISOString().slice(0, 10);
    const r = await callWorkAs(bearer, "POST", `/api/projects/${ctx.workProjectId}/sprints`, {
      name: String(plan.name || "Sprint mới").slice(0, 100), goal: plan.goal ? String(plan.goal).slice(0, 1000) : null,
      startDate: start, endDate: end, capacityPoints: plan.capacityPoints ?? null,
    });
    if (!r.ok) throw workError(r, "Không tạo được sprint");
    sprintId = String(r.body.id);
  }
  const add = await callWorkAs(bearer, "POST", `/api/sprints/${sprintId}/issues`, { issueIds: rows.map((i) => String(i.id)), includeChildren: true });
  if (!add.ok) throw workError(add, "Không đưa được việc vào sprint");
  const errors: string[] = [];
  let assigned = 0;
  for (const row of rows) {
    const who = row.assigneeId ? String(row.assigneeId) : null;
    if (!who || !memberIds.has(who) || inBacklog.get(String(row.id))!.assigneeId === who) continue;
    const r = await callWorkAs(bearer, "PUT", `/api/issues/${row.id}/assignee`, { assigneeId: who });
    if (r.ok) assigned++;
    else errors.push(`${inBacklog.get(String(row.id))!.key}: ${r.body?.message ?? `HTTP ${r.status}`}`);
  }
  return { sprintId, added: rows.length, assigned, errors };
}
