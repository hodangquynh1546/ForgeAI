import { Types } from "mongoose";
import AiGroup from "../../../../../internal/model/ai_resource_group";
import ApiKey from "../../../../../internal/model/api_key";
import ApiUsage from "../../../../../internal/model/api_usage";
import Project from "../../../../../internal/model/project";
import User from "../../../../../internal/model/user";
import { monthStart, spent } from "./quota";

/**
 * Báo cáo mức dùng AI cho Admin (sprint 8): token, chi phí, số lệnh gọi theo người / dự án / task / nhóm / model /
 * tính năng / ngày; task tốn nhiều nhất; tài nguyên còn lại của từng nhóm; cảnh báo (key lỗi, nhóm sắp hết hạn mức).
 */
export type GroupBy = "user" | "project" | "task" | "group" | "model" | "feature" | "day";

const FIELD: Record<GroupBy, unknown> = {
  user: "$user_id", project: "$project_id", task: "$task_id", group: "$group_id", model: "$model_name", feature: "$feature",
  day: { $dateToString: { format: "%Y-%m-%d", date: "$created_at", timezone: "+07:00" } },
};

const DELETED_LABEL: Partial<Record<GroupBy, string>> = { user: "(tài khoản đã xoá)", project: "(dự án đã xoá)", group: "(nhóm đã xoá)", task: "(task đã xoá)" };

export interface UsageRow { key: string | null; label: string; calls: number; failed: number; inputTokens: number; outputTokens: number; costUsd: number }

export async function usageReport(opts: { from?: Date; to?: Date; groupBy: GroupBy; userId?: string; projectId?: string; limit?: number }): Promise<UsageRow[]> {
  const match: Record<string, unknown> = { created_at: { $gte: opts.from ?? monthStart(), ...(opts.to ? { $lt: opts.to } : {}) } };
  if (opts.userId) match.user_id = new Types.ObjectId(opts.userId);
  if (opts.projectId) match.project_id = new Types.ObjectId(opts.projectId);
  const rows: any[] = await ApiUsage.aggregate([
    { $match: match },
    { $group: {
      _id: FIELD[opts.groupBy],
      calls: { $sum: 1 },
      failed: { $sum: { $cond: [{ $eq: ["$status", "success"] }, 0, 1] } },
      inputTokens: { $sum: "$prompt_tokens" },
      outputTokens: { $sum: "$completion_tokens" },
      costUsd: { $sum: "$cost_usd" },
    } },
    { $sort: opts.groupBy === "day" ? { _id: 1 } : { costUsd: -1, inputTokens: -1 } },
    { $limit: Math.min(opts.limit ?? 200, 1000) },
  ]);
  const labels = await labelsFor(opts.groupBy, rows.map((r) => r._id).filter(Boolean));
  return rows.map((r) => ({
    key: r._id == null ? null : String(r._id),
    // không hiện mã: bản ghi đã bị xoá (tài khoản, dự án, nhóm…) thì ghi rõ là đã xoá
    label: r._id == null ? "(không rõ)" : labels.get(String(r._id)) ?? (/^[a-f0-9]{24}$/i.test(String(r._id)) ? DELETED_LABEL[opts.groupBy] ?? "(đã xoá)" : String(r._id)),
    calls: r.calls, failed: r.failed, inputTokens: r.inputTokens, outputTokens: r.outputTokens,
    costUsd: Math.round(r.costUsd * 1e6) / 1e6,
  }));
}

async function labelsFor(groupBy: GroupBy, ids: unknown[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!ids.length) return map;
  if (groupBy === "user") (await User.find({ _id: { $in: ids } }).select("name email").lean()).forEach((u: any) => map.set(String(u._id), u.name ? `${u.name} (${u.email})` : u.email));
  if (groupBy === "project") (await Project.find({ _id: { $in: ids } }).select("name").lean()).forEach((p: any) => map.set(String(p._id), p.name));
  if (groupBy === "group") (await AiGroup.find({ _id: { $in: ids } }).select("name").lean()).forEach((g: any) => map.set(String(g._id), g.name));
  return map;
}

/** Hạn mức tháng của từng nhóm và phần còn lại. */
export async function groupsRemaining(): Promise<Array<{ id: string; name: string; isDefault: boolean; keys: number; activeKeys: number; used: { tokens: number; costUsd: number }; limitTokens: number | null; limitCostUsd: number | null; remainingTokens: number | null; remainingCostUsd: number | null; ratio: number }>> {
  const groups: any[] = await AiGroup.find({}).lean();
  const out = [];
  for (const g of groups) {
    const used = await spent({ group_id: g._id });
    const limitTokens = g.quota?.group_tokens ?? null;
    const limitCostUsd = g.quota?.group_cost_usd ?? null;
    const activeKeys = g.key_ids?.length ? await ApiKey.countDocuments({ _id: { $in: g.key_ids }, is_active: true }) : 0;
    out.push({
      id: String(g._id), name: g.name, isDefault: !!g.is_default, keys: g.key_ids?.length ?? 0, activeKeys,
      used: { tokens: used.tokens, costUsd: used.costUsd }, limitTokens, limitCostUsd,
      remainingTokens: limitTokens == null ? null : Math.max(0, limitTokens - used.tokens),
      remainingCostUsd: limitCostUsd == null ? null : Math.max(0, Math.round((limitCostUsd - used.costUsd) * 1e6) / 1e6),
      ratio: Math.max(limitTokens ? used.tokens / limitTokens : 0, limitCostUsd ? used.costUsd / limitCostUsd : 0),
    });
  }
  return out;
}

/** Cảnh báo cho trang Quản trị: key bị tắt vì lỗi, nhóm không còn key hoạt động, nhóm ≥ 80% hạn mức, tỷ lệ lỗi cao 24h. */
export async function alerts(): Promise<Array<{ kind: string; level: "warning" | "critical"; message: string }>> {
  const out: Array<{ kind: string; level: "warning" | "critical"; message: string }> = [];
  const disabled: any[] = await ApiKey.find({ provider: "claude", is_active: false }).select("display_name updatedAt").lean();
  for (const k of disabled) out.push({ kind: "key_disabled", level: "warning", message: `Key ${k.display_name || k._id} đang tắt (lỗi xác thực hoặc Admin tắt)` });
  for (const g of await groupsRemaining()) {
    if (g.keys > 0 && g.activeKeys === 0) out.push({ kind: "group_no_key", level: "critical", message: `Nhóm ${g.name} không còn key nào hoạt động` });
    if (g.ratio >= 1) out.push({ kind: "group_quota", level: "critical", message: `Nhóm ${g.name} đã hết hạn mức tháng` });
    else if (g.ratio >= 0.8) out.push({ kind: "group_quota", level: "warning", message: `Nhóm ${g.name} đã dùng ${Math.round(g.ratio * 100)}% hạn mức tháng` });
  }
  const since = new Date(Date.now() - 86_400_000);
  const [total, failed] = await Promise.all([
    ApiUsage.countDocuments({ provider: "claude", created_at: { $gte: since } }),
    ApiUsage.countDocuments({ provider: "claude", created_at: { $gte: since }, status: { $ne: "success" } }),
  ]);
  if (total >= 20 && failed / total > 0.2) out.push({ kind: "error_rate", level: "warning", message: `Tỷ lệ lỗi gọi AI 24 giờ qua: ${Math.round((failed / total) * 100)}% (${failed}/${total})` });
  return out;
}
