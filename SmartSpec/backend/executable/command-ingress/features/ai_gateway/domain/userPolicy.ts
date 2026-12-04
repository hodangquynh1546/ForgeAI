import { Types } from "mongoose";
import AiRun from "../../../../../internal/model/ai_run";
import ApiUsage from "../../../../../internal/model/api_usage";
import UserAiPolicy from "../../../../../internal/model/user_ai_policy";

/**
 * Giới hạn AI theo từng tài khoản (ngoài hạn mức tháng của nhóm tài nguyên): bật/tắt AI, chỉ dùng trong một số dự án,
 * trần lệnh gọi / token / chi phí / số task giao cho AI theo ngày, tuần, tháng. Ép ở Cổng AI (`complete`, proxy của
 * agent) và khi tạo lượt chạy AI. Kỳ tính theo giờ Việt Nam (UTC+7), tuần bắt đầu thứ Hai.
 */
export const PERIODS = ["day", "week", "month"] as const;
export type Period = (typeof PERIODS)[number];
export const METRICS = ["calls", "tokens", "cost_usd", "runs"] as const;
export type Metric = (typeof METRICS)[number];
export type Limits = Record<Period, Partial<Record<Metric, number | null>>>;

export interface Policy {
  aiEnabled: boolean;
  projectScope: "all" | "list";
  projectIds: string[];
  limits: Limits;
  note: string;
  updatedAt: Date | null;
}

const TZ = 7 * 3600 * 1000;
const DAY = 86_400_000;

/** Đầu kỳ (ngày / tuần thứ Hai / tháng) theo giờ Việt Nam, dạng UTC. Hàm thuần. */
export function periodStart(period: Period, now = new Date()): Date {
  const local = new Date(now.getTime() + TZ);
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  if (period === "day") return new Date(midnight - TZ);
  if (period === "week") return new Date(midnight - ((local.getUTCDay() + 6) % 7) * DAY - TZ);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - TZ);
}

const emptyLimits = (): Limits => ({ day: {}, week: {}, month: {} });
export const DEFAULT_POLICY: Policy = { aiEnabled: true, projectScope: "all", projectIds: [], limits: emptyLimits(), note: "", updatedAt: null };

/** Kiểm tra + chuẩn hoá dữ liệu Admin gửi lên. Hàm thuần (có test). */
export function normalizePolicy(body: any): { value?: Omit<Policy, "updatedAt">; error?: string } {
  if (!body || typeof body !== "object") return { error: "Dữ liệu không hợp lệ" };
  const scope = body.projectScope ?? "all";
  if (scope !== "all" && scope !== "list") return { error: "Phạm vi dự án phải là all hoặc list" };
  const projectIds: string[] = Array.isArray(body.projectIds) ? Array.from(new Set<string>(body.projectIds.map(String))) : [];
  if (projectIds.some((id) => !Types.ObjectId.isValid(id))) return { error: "Mã dự án không hợp lệ" };
  if (scope === "list" && !projectIds.length) return { error: "Chọn ít nhất một dự án, hoặc cho phép mọi dự án" };
  const limits = emptyLimits();
  for (const p of PERIODS) {
    for (const m of METRICS) {
      const raw = body.limits?.[p]?.[m];
      if (raw === undefined || raw === null || raw === "") continue;
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0) return { error: `Giới hạn ${m} theo ${p} phải là số không âm` };
      limits[p][m] = m === "cost_usd" ? Math.round(n * 100) / 100 : Math.floor(n);
    }
  }
  return {
    value: {
      aiEnabled: body.aiEnabled !== false, projectScope: scope, projectIds: scope === "list" ? (projectIds as string[]) : [],
      limits, note: String(body.note ?? "").slice(0, 500),
    },
  };
}

const toPolicy = (doc: any): Policy => (doc ? {
  aiEnabled: doc.ai_enabled !== false,
  projectScope: doc.project_scope === "list" ? "list" : "all",
  projectIds: (doc.project_ids ?? []).map(String),
  limits: PERIODS.reduce((acc, p) => {
    const src = doc.limits?.[p] ?? {};
    acc[p] = {};
    for (const m of METRICS) if (src[m] != null) acc[p][m] = src[m];
    return acc;
  }, emptyLimits()),
  note: doc.note ?? "",
  updatedAt: doc.updated_at ?? null,
} : { ...DEFAULT_POLICY, limits: emptyLimits() });

export async function getPolicy(userId: string): Promise<Policy> {
  if (!Types.ObjectId.isValid(userId)) return toPolicy(null);
  return toPolicy(await UserAiPolicy.findOne({ user_id: userId }).lean());
}

export async function setPolicy(userId: string, value: Omit<Policy, "updatedAt">, actorId: string | null): Promise<Policy> {
  const doc = await UserAiPolicy.findOneAndUpdate(
    { user_id: userId },
    { $set: { ai_enabled: value.aiEnabled, project_scope: value.projectScope, project_ids: value.projectIds, limits: value.limits, note: value.note, updated_by: actorId } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean();
  return toPolicy(doc);
}

export const deletePolicy = (userId: string) => UserAiPolicy.deleteOne({ user_id: userId });

export interface Used { calls: number; failed: number; tokens: number; costUsd: number; runs: number; tasks: number }

/** Mức dùng của một người từ `since` (tuỳ chọn tới `until`, lọc theo dự án). */
export async function usedSince(userId: string, since: Date, opts: { until?: Date; projectId?: string } = {}): Promise<Used> {
  const uid = new Types.ObjectId(userId);
  const created = { $gte: since, ...(opts.until ? { $lt: opts.until } : {}) };
  const match: any = { user_id: uid, created_at: created };
  const runMatch: any = { requested_by: uid, created_at: created };
  if (opts.projectId) { match.project_id = new Types.ObjectId(opts.projectId); runMatch.project_id = match.project_id; }
  const [u] = await ApiUsage.aggregate([
    { $match: match },
    { $group: {
      _id: null,
      calls: { $sum: { $cond: [{ $eq: ["$status", "success"] }, 1, 0] } },
      failed: { $sum: { $cond: [{ $eq: ["$status", "success"] }, 0, 1] } },
      tokens: { $sum: { $cond: [{ $eq: ["$status", "success"] }, { $add: [{ $ifNull: ["$prompt_tokens", 0] }, { $ifNull: ["$completion_tokens", 0] }] }, 0] } },
      cost: { $sum: { $ifNull: ["$cost_usd", 0] } },
    } },
  ]);
  const [r] = await AiRun.aggregate([
    { $match: runMatch },
    { $group: { _id: null, runs: { $sum: 1 }, tasks: { $addToSet: "$task.work_issue_id" } } },
  ]);
  return { calls: u?.calls ?? 0, failed: u?.failed ?? 0, tokens: u?.tokens ?? 0, costUsd: Math.round((u?.cost ?? 0) * 1e6) / 1e6, runs: r?.runs ?? 0, tasks: (r?.tasks ?? []).filter(Boolean).length };
}

const LABEL: Record<Period, string> = { day: "hôm nay", week: "tuần này", month: "tháng này" };
const METRIC_LABEL: Record<Metric, string> = { calls: "lệnh gọi AI", tokens: "token", cost_usd: "chi phí", runs: "task giao cho AI" };

/** Hàm thuần: giới hạn đầu tiên bị chạm (dùng + thêm `adding` vượt trần) hoặc null. */
export function firstExceeded(limits: Limits, used: Record<Period, Used>, adding: Partial<Record<Metric, number>> = {}): { period: Period; metric: Metric; limit: number } | null {
  for (const p of PERIODS) {
    const u = used[p];
    const val: Record<Metric, number> = { calls: u.calls, tokens: u.tokens, cost_usd: u.costUsd, runs: u.runs };
    for (const m of METRICS) {
      const lim = limits[p]?.[m];
      if (lim == null) continue;
      const next = val[m] + (adding[m] ?? 0);
      if (adding[m] ? next > lim : next >= lim) return { period: p, metric: m, limit: lim };
    }
  }
  return null;
}

export interface PolicyDecision { allowed: boolean; code?: "AI_DISABLED" | "AI_PROJECT_NOT_ALLOWED" | "AI_USER_LIMIT"; reason?: string }

/**
 * Chỉ phần "được phép" của chính sách (AI bật/tắt, phạm vi dự án), không đếm hạn mức: dùng cho Claude của người dùng ghi qua
 * MCP (token ssp_). Claude chạy bằng tài khoản Claude của chính họ nên không tiêu hạn mức AI của hệ thống, nhưng vẫn phải
 * theo luật Admin đặt: tắt AI = Claude không được đọc/ghi dự án; phạm vi danh sách = chỉ những dự án được chọn.
 * `projectId = null` (ví dụ tạo dự án mới): chỉ xét AI bật/tắt.
 */
export async function checkPolicyScope(userId: string | null | undefined, projectId: string | null | undefined): Promise<PolicyDecision> {
  if (!userId || !Types.ObjectId.isValid(userId)) return { allowed: true };
  const doc: any = await UserAiPolicy.findOne({ user_id: userId }).lean();
  if (!doc) return { allowed: true };
  const p = toPolicy(doc);
  if (!p.aiEnabled) return { allowed: false, code: "AI_DISABLED", reason: "Quản trị viên đã tắt AI cho tài khoản này: Claude không được truy cập dự án" };
  if (p.projectScope === "list" && projectId && !p.projectIds.includes(String(projectId))) {
    return { allowed: false, code: "AI_PROJECT_NOT_ALLOWED", reason: "Tài khoản này không được dùng AI (kể cả Claude) trong dự án này" };
  }
  return { allowed: true };
}

/**
 * Được gọi AI không? `kind = "run"` khi sắp tạo một lượt chạy AI (đếm thêm 1 task). Lệnh gọi không gắn dự án (null) không
 * bị chặn bởi phạm vi dự án. Không có chính sách = luôn cho phép (không đọc thêm gì).
 */
export async function checkUserPolicy(userId: string | null | undefined, projectId: string | null | undefined, kind: "call" | "run" = "call"): Promise<PolicyDecision> {
  if (!userId || !Types.ObjectId.isValid(userId)) return { allowed: true };
  const doc: any = await UserAiPolicy.findOne({ user_id: userId }).lean();
  if (!doc) return { allowed: true };
  const p = toPolicy(doc);
  if (!p.aiEnabled) return { allowed: false, code: "AI_DISABLED", reason: "Quản trị viên đã tắt AI cho tài khoản của bạn" };
  if (p.projectScope === "list" && projectId && !p.projectIds.includes(String(projectId))) {
    return { allowed: false, code: "AI_PROJECT_NOT_ALLOWED", reason: "Tài khoản của bạn không được dùng AI trong dự án này" };
  }
  const needed = PERIODS.filter((per) => METRICS.some((m) => p.limits[per][m] != null));
  if (!needed.length) return { allowed: true };
  const used = {} as Record<Period, Used>;
  const zero: Used = { calls: 0, failed: 0, tokens: 0, costUsd: 0, runs: 0, tasks: 0 };
  await Promise.all(PERIODS.map(async (per) => { used[per] = needed.includes(per) ? await usedSince(userId, periodStart(per)) : zero; }));
  const hit = firstExceeded(p.limits, used, kind === "run" ? { runs: 1 } : {});
  if (!hit) return { allowed: true };
  const lim = hit.metric === "cost_usd" ? `${hit.limit} USD` : `${hit.limit} ${METRIC_LABEL[hit.metric]}`;
  return { allowed: false, code: "AI_USER_LIMIT", reason: `Đã chạm giới hạn ${METRIC_LABEL[hit.metric]} ${LABEL[hit.period]} của tài khoản (${lim})` };
}
