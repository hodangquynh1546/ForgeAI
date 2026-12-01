import { Types } from "mongoose";
import AiGroup from "../../../../../internal/model/ai_resource_group";
import ApiUsage from "../../../../../internal/model/api_usage";
import Notification from "../../../../../internal/model/notification";
import User from "../../../../../internal/model/user";
import logger from "../../../../../lib/logger";

/**
 * Quota AI (sprint 8): hạn mức token + chi phí mỗi người mỗi tháng và mỗi nhóm mỗi tháng, đặt trên nhóm tài nguyên.
 * Vượt: chặn lệnh gọi mới (`on_exceed: block`, mặc định) hoặc chỉ cảnh báo (`warn`). Chạm 80% (người hoặc nhóm): thông
 * báo người dùng và mọi Admin, một lần mỗi tháng. Tháng tính theo giờ Việt Nam (UTC+7).
 */
export interface Meter { tokens: number; costUsd: number; runs: number; limitTokens: number | null; limitCostUsd: number | null; limitRuns: number | null; ratio: number }
export interface QuotaDecision {
  allowed: boolean;
  level: "ok" | "warn80" | "exceeded";
  reason?: string;
  user?: Meter;
  group?: Meter;
  onExceed?: "block" | "warn";
}

const TZ_OFFSET_MS = 7 * 3600 * 1000;

/** Đầu tháng hiện tại theo giờ Việt Nam, dạng UTC. */
export function monthStart(now = new Date()): Date {
  const local = new Date(now.getTime() + TZ_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - TZ_OFFSET_MS);
}

export function monthKey(now = new Date()): string {
  const local = new Date(now.getTime() + TZ_OFFSET_MS);
  return `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Tổng token/chi phí/lượt chạy AI (run_id khác nhau) từ đầu tháng theo một bộ lọc. */
export async function spent(match: Record<string, unknown>, since = monthStart()): Promise<{ tokens: number; costUsd: number; runs: number }> {
  const rows = await ApiUsage.aggregate([
    { $match: { ...match, status: "success", created_at: { $gte: since } } },
    { $group: { _id: null, tokens: { $sum: { $add: ["$prompt_tokens", "$completion_tokens"] } }, cost: { $sum: "$cost_usd" }, runs: { $addToSet: "$run_id" } } },
  ]);
  const r = rows[0];
  return { tokens: r?.tokens ?? 0, costUsd: Math.round((r?.cost ?? 0) * 1e6) / 1e6, runs: (r?.runs ?? []).filter(Boolean).length };
}

function meter(used: { tokens: number; costUsd: number; runs: number }, limits: { tokens?: number | null; cost?: number | null; runs?: number | null }): Meter {
  const ratios = [
    limits.tokens ? used.tokens / limits.tokens : 0,
    limits.cost ? used.costUsd / limits.cost : 0,
    limits.runs ? used.runs / limits.runs : 0,
  ];
  return { ...used, limitTokens: limits.tokens ?? null, limitCostUsd: limits.cost ?? null, limitRuns: limits.runs ?? null, ratio: Math.max(...ratios) };
}

/** Quyết định cho một lệnh gọi sắp diễn ra (không đọc gì khi nhóm không đặt hạn mức). */
export async function checkQuota(userId: string | null, groupId: string | null): Promise<QuotaDecision> {
  if (!groupId) return { allowed: true, level: "ok" };
  const group: any = await AiGroup.findById(groupId).select("name quota").lean();
  const q = group?.quota ?? {};
  const hasUser = !!(q.user_tokens || q.user_cost_usd || q.user_runs);
  const hasGroup = !!(q.group_tokens || q.group_cost_usd);
  if (!hasUser && !hasGroup) return { allowed: true, level: "ok" };

  const decision: QuotaDecision = { allowed: true, level: "ok", onExceed: q.on_exceed ?? "block" };
  if (hasUser && userId) {
    decision.user = meter(await spent({ user_id: new Types.ObjectId(userId) }), { tokens: q.user_tokens, cost: q.user_cost_usd, runs: q.user_runs });
  }
  if (hasGroup) {
    decision.group = meter(await spent({ group_id: new Types.ObjectId(groupId) }), { tokens: q.group_tokens, cost: q.group_cost_usd });
  }
  const worst = Math.max(decision.user?.ratio ?? 0, decision.group?.ratio ?? 0);
  if (worst >= 1) {
    decision.level = "exceeded";
    const who = (decision.user?.ratio ?? 0) >= 1 ? "của bạn" : `của nhóm ${group.name}`;
    decision.reason = `Đã dùng hết hạn mức AI tháng này ${who}`;
    decision.allowed = decision.onExceed !== "block";
  } else if (worst >= 0.8) {
    decision.level = "warn80";
  }
  if (decision.level !== "ok" && userId) void alertOnce(userId, String(groupId), group.name, decision).catch((e) => logger.warn(`[quota] alert: ${e.message}`));
  return decision;
}

/** Thông báo 80%/vượt cho người dùng và Admin, mỗi (người, nhóm, mức) một lần một tháng. */
const sent = new Set<string>();
async function alertOnce(userId: string, groupId: string, groupName: string, d: QuotaDecision): Promise<void> {
  const key = `${userId}:${groupId}:${monthKey()}:${d.level}`;
  if (sent.has(key)) return;
  sent.add(key);
  // nhiều tiến trình: đánh dấu trong CSDL để không gửi trùng
  const marker = `quota:${key}`;
  if (await Notification.exists({ type: "AI_QUOTA", link: `/ai-usage#${marker}` })) return;
  const pct = Math.round(Math.max(d.user?.ratio ?? 0, d.group?.ratio ?? 0) * 100);
  const user: any = await User.findById(userId).select("email name").lean();
  const title = d.level === "exceeded" ? "Đã hết hạn mức AI tháng này" : `Đã dùng ${pct}% hạn mức AI tháng này`;
  const message = d.level === "exceeded"
    ? `${d.reason}. ${d.onExceed === "block" ? "Lệnh gọi AI mới bị chặn tới tháng sau hoặc khi Admin nâng hạn mức." : "Vẫn chạy được nhưng đã vượt hạn mức."}`
    : `Nhóm tài nguyên ${groupName}: ${pct}% hạn mức tháng này.`;
  const admins: any[] = await User.find({ system_role: "ADMIN", status: { $ne: "INACTIVE" } }).select("_id").lean();
  const recipients = [userId, ...admins.map((a) => String(a._id)).filter((id) => id !== userId)];
  await Notification.insertMany(recipients.map((r) => ({
    recipient_id: r, type: "AI_QUOTA", link: `/ai-usage#${marker}`,
    title: r === userId ? title : `${user?.name || user?.email || "Người dùng"}: ${title.toLowerCase()}`, message,
  })));
}

/** Mức dùng tháng này của một người (trang "Mức dùng AI của tôi"). */
export async function myUsage(userId: string): Promise<{ month: string; used: { tokens: number; costUsd: number; runs: number }; group: { id: string; name: string } | null; user?: Meter; groupMeter?: Meter; onExceed?: string }> {
  const group: any = (await AiGroup.findOne({ user_ids: userId }).select("name quota").lean()) ?? (await AiGroup.findOne({ is_default: true }).select("name quota").lean());
  const used = await spent({ user_id: new Types.ObjectId(userId) });
  if (!group) return { month: monthKey(), used, group: null };
  const q = group.quota ?? {};
  return {
    month: monthKey(), used, group: { id: String(group._id), name: group.name }, onExceed: q.on_exceed ?? "block",
    user: meter(used, { tokens: q.user_tokens, cost: q.user_cost_usd, runs: q.user_runs }),
    groupMeter: (q.group_tokens || q.group_cost_usd) ? meter(await spent({ group_id: group._id }), { tokens: q.group_tokens, cost: q.group_cost_usd }) : undefined,
  };
}
