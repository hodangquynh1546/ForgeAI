import { Types } from "mongoose";
import AiRun from "../../../../../internal/model/ai_run";
import ApiUsage from "../../../../../internal/model/api_usage";
import Project from "../../../../../internal/model/project";
import User from "../../../../../internal/model/user";
import UserAiPolicy from "../../../../../internal/model/user_ai_policy";
import env from "../../../utils/env";
import { signCoreAccessToken } from "../../auth/domain/coreToken";
import { callWorkAs } from "../../core/workClient";
import { workProjectsOf } from "../../work/domain/service";
import { getPolicy, PERIODS, Period, periodStart, Used, usedSince } from "../../ai_gateway/domain/userPolicy";

/**
 * Báo cáo theo tài khoản cho trang Quản trị → Người dùng: mức dùng AI theo ngày/tuần/tháng, theo dự án, theo tính năng,
 * theo ngày (30 ngày), lượt chạy AI gần đây, và task được giao ở module Công việc.
 */
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
const isPeriod = (v: unknown): v is Period => PERIODS.includes(v as Period);

/** Mức dùng trong kỳ của mọi người (cột của bảng người dùng). */
export async function usageByUser(period: Period): Promise<Record<string, Used & { limited: boolean }>> {
  const since = periodStart(period);
  const [usage, runs, policies] = await Promise.all([
    ApiUsage.aggregate([
      { $match: { created_at: { $gte: since }, user_id: { $ne: null } } },
      { $group: {
        _id: "$user_id",
        calls: { $sum: { $cond: [{ $eq: ["$status", "success"] }, 1, 0] } },
        failed: { $sum: { $cond: [{ $eq: ["$status", "success"] }, 0, 1] } },
        tokens: { $sum: { $cond: [{ $eq: ["$status", "success"] }, { $add: [{ $ifNull: ["$prompt_tokens", 0] }, { $ifNull: ["$completion_tokens", 0] }] }, 0] } },
        cost: { $sum: { $ifNull: ["$cost_usd", 0] } },
      } },
    ]),
    AiRun.aggregate([
      { $match: { created_at: { $gte: since } } },
      { $group: { _id: "$requested_by", runs: { $sum: 1 }, tasks: { $addToSet: "$task.work_issue_id" } } },
    ]),
    UserAiPolicy.find({}).select("user_id ai_enabled project_scope limits").lean(),
  ]);
  const out: Record<string, Used & { limited: boolean }> = {};
  const row = (id: string) => (out[id] ??= { calls: 0, failed: 0, tokens: 0, costUsd: 0, runs: 0, tasks: 0, limited: false });
  for (const u of usage) Object.assign(row(String(u._id)), { calls: u.calls, failed: u.failed, tokens: u.tokens, costUsd: round6(u.cost) });
  for (const r of runs) Object.assign(row(String(r._id)), { runs: r.runs, tasks: (r.tasks ?? []).filter(Boolean).length });
  for (const p of policies as any[]) {
    const hasLimit = PERIODS.some((per) => Object.values(p.limits?.[per] ?? {}).some((v) => v != null));
    if (p.ai_enabled === false || p.project_scope === "list" || hasLimit) row(String(p.user_id)).limited = true;
  }
  return out;
}

export async function userOverview(userId: string, periodArg: unknown) {
  const period: Period = isPeriod(periodArg) ? periodArg : "month";
  const uid = new Types.ObjectId(userId);
  const since = periodStart(period);
  const daysAgo30 = new Date(periodStart("day").getTime() - 29 * 86_400_000);

  const [policy, day, week, month, projects, byProject, runsByProject, byFeature, daily, runsDaily, recentRuns] = await Promise.all([
    getPolicy(userId),
    usedSince(userId, periodStart("day")),
    usedSince(userId, periodStart("week")),
    usedSince(userId, periodStart("month")),
    Project.find({ $or: [{ owner_id: uid }, { "members.user_id": uid }] }).select("name owner_id members status").lean(),
    ApiUsage.aggregate([
      { $match: { user_id: uid, created_at: { $gte: since } } },
      { $group: { _id: "$project_id", calls: { $sum: 1 }, tokens: { $sum: { $add: [{ $ifNull: ["$prompt_tokens", 0] }, { $ifNull: ["$completion_tokens", 0] }] } }, cost: { $sum: { $ifNull: ["$cost_usd", 0] } } } },
    ]),
    AiRun.aggregate([
      { $match: { requested_by: uid, created_at: { $gte: since } } },
      { $group: { _id: "$project_id", runs: { $sum: 1 }, tasks: { $addToSet: "$task.work_issue_id" } } },
    ]),
    ApiUsage.aggregate([
      { $match: { user_id: uid, created_at: { $gte: since } } },
      { $group: { _id: "$feature", calls: { $sum: 1 }, failed: { $sum: { $cond: [{ $eq: ["$status", "success"] }, 0, 1] } }, tokens: { $sum: { $add: [{ $ifNull: ["$prompt_tokens", 0] }, { $ifNull: ["$completion_tokens", 0] }] } }, cost: { $sum: { $ifNull: ["$cost_usd", 0] } } } },
      { $sort: { cost: -1, tokens: -1 } },
    ]),
    ApiUsage.aggregate([
      { $match: { user_id: uid, created_at: { $gte: daysAgo30 } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$created_at", timezone: "+07:00" } }, calls: { $sum: 1 }, tokens: { $sum: { $add: [{ $ifNull: ["$prompt_tokens", 0] }, { $ifNull: ["$completion_tokens", 0] }] } }, cost: { $sum: { $ifNull: ["$cost_usd", 0] } } } },
    ]),
    AiRun.aggregate([
      { $match: { requested_by: uid, created_at: { $gte: daysAgo30 } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$created_at", timezone: "+07:00" } }, runs: { $sum: 1 } } },
    ]),
    AiRun.find({ requested_by: uid }).sort({ created_at: -1 }).limit(10).select("project_id task.key task.title status cost_usd created_at").lean(),
  ]);

  // dự án: mọi dự án người này tham gia + dự án có mức dùng trong kỳ (kể cả đã rời)
  const projectNames = new Map<string, any>((projects as any[]).map((p) => [String(p._id), p]));
  const extraIds = [...byProject.map((r: any) => r._id), ...runsByProject.map((r: any) => r._id)].filter((id) => id && !projectNames.has(String(id)));
  if (extraIds.length) (await Project.find({ _id: { $in: extraIds } }).select("name status").lean()).forEach((p: any) => projectNames.set(String(p._id), { ...p, former: true }));
  const usageMap = new Map(byProject.map((r: any) => [String(r._id), r]));
  const runMap = new Map(runsByProject.map((r: any) => [String(r._id), r]));
  const allowed = policy.projectScope === "all" ? null : new Set(policy.projectIds);
  const projectRows = Array.from(projectNames.entries()).map(([id, p]) => {
    const member = (p.members ?? []).find((m: any) => String(m.user_id) === userId);
    const u: any = usageMap.get(id);
    const r: any = runMap.get(id);
    return {
      id, name: p.name, trashed: !!p.status?.is_trashed,
      role: String(p.owner_id) === userId ? "owner" : member?.role ?? null, memberStatus: p.former ? "former" : member?.status ?? (String(p.owner_id) === userId ? "accepted" : null),
      aiAllowed: allowed ? allowed.has(id) : true,
      calls: u?.calls ?? 0, tokens: u?.tokens ?? 0, costUsd: round6(u?.cost ?? 0), runs: r?.runs ?? 0, tasks: (r?.tasks ?? []).filter(Boolean).length,
    };
  }).sort((a, b) => b.costUsd - a.costUsd || b.calls - a.calls || a.name.localeCompare(b.name));
  const noProject: any = usageMap.get("null");
  if (noProject) projectRows.push({ id: "", name: "(không gắn dự án)", trashed: false, role: null, memberStatus: null, aiAllowed: true, calls: noProject.calls, tokens: noProject.tokens, costUsd: round6(noProject.cost), runs: 0, tasks: 0 });

  // chuỗi 30 ngày (đủ ngày, kể cả ngày trống)
  const dmap = new Map(daily.map((d: any) => [d._id, d]));
  const rmap = new Map(runsDaily.map((d: any) => [d._id, d.runs]));
  const series = Array.from({ length: 30 }, (_, i) => {
    const key = new Date(daysAgo30.getTime() + i * 86_400_000 + 7 * 3600 * 1000).toISOString().slice(0, 10);
    const d: any = dmap.get(key);
    return { date: key, calls: d?.calls ?? 0, tokens: d?.tokens ?? 0, costUsd: round6(d?.cost ?? 0), runs: rmap.get(key) ?? 0 };
  });

  const runProjects = new Map<string, string>();
  for (const r of recentRuns as any[]) runProjects.set(String(r.project_id), projectNames.get(String(r.project_id))?.name ?? "");
  return {
    period, since, policy,
    periods: { day, week, month },
    projects: projectRows,
    features: byFeature.map((f: any) => ({ feature: f._id ?? "(khác)", calls: f.calls, failed: f.failed, tokens: f.tokens, costUsd: round6(f.cost) })),
    daily: series,
    recentRuns: (recentRuns as any[]).map((r) => ({
      id: String(r._id), projectId: String(r.project_id), projectName: runProjects.get(String(r.project_id)) || "—",
      taskKey: r.task?.key ?? null, taskTitle: r.task?.title ?? "", status: r.status, costUsd: round6(r.cost_usd ?? 0), createdAt: r.created_at,
    })),
  };
}

/**
 * Task được giao cho người này ở module Công việc (mọi dự án họ thấy). Lõi ký token Lõi ngắn hạn cho chính người đó
 * (`sid = system:admin-report`) và chỉ ĐỌC; quyền vẫn do module Công việc kiểm tra như khi họ tự mở.
 */
export async function userWorkTasks(userId: string, periodArg: unknown) {
  const period: Period = isPeriod(periodArg) ? periodArg : "month";
  const since = periodStart(period).getTime();
  const user: any = await User.findById(userId).select("email name system_role status").lean();
  if (!user) return { available: false, reason: "Không tìm thấy người dùng", projects: [] };
  const bearer = `Bearer ${signCoreAccessToken(user, "system:admin-report", env.JWT_SECRET)}`;
  const me = await callWorkAs(bearer, "GET", "/api/me", undefined, 10_000);
  if (!me.ok) return { available: false, reason: me.status === 403 ? "Tài khoản chưa có ở module Công việc hoặc đã bị khoá" : `Không đọc được module Công việc (${me.status || "không kết nối được"})`, projects: [] };
  const workUserId = String(me.body?.id ?? "");
  const projects = (await workProjectsOf(userId)).filter((p) => p.workProjectId);
  const rows = await Promise.all(projects.map(async (p) => {
    const r = await callWorkAs(bearer, "GET", `/api/projects/${p.workProjectId}/issues?assigneeId=${encodeURIComponent(workUserId)}&size=500`, undefined, 15_000);
    if (!r.ok) return null;
    const items: any[] = (r.body?.items ?? []).filter((i: any) => i?.type !== "EPIC");
    const count = (pred: (i: any) => boolean) => items.filter(pred).length;
    return {
      projectId: p.projectId, name: p.name,
      total: items.length,
      open: count((i) => i.status !== "DONE"),
      inProgress: count((i) => ["IN_PROGRESS", "CODE_REVIEW", "TESTING"].includes(i.status)),
      done: count((i) => i.status === "DONE"),
      doneInPeriod: count((i) => i.status === "DONE" && i.doneAt && new Date(i.doneAt).getTime() >= since),
      overdue: count((i) => i.status !== "DONE" && i.dueDate && new Date(`${i.dueDate}T23:59:59+07:00`).getTime() < Date.now()),
      blocked: count((i) => i.status !== "DONE" && !!i.blocked),
    };
  }));
  return { available: true, period, projects: rows.filter((r): r is NonNullable<typeof r> => !!r && r.total > 0).sort((a, b) => b.open - a.open) };
}
