import { Types } from "mongoose";
import User from "../../../../../internal/model/user";
import Project from "../../../../../internal/model/project";
import Usecase from "../../../../../internal/model/usecase";
import Testcase from "../../../../../internal/model/testcase";
import ApiUsage from "../../../../../internal/model/api_usage";
import AiRun from "../../../../../internal/model/ai_run";
import BillingSetting from "../../../../../internal/model/billing_setting";
import RevenueMonth from "../../../../../internal/model/revenue_month";

/**
 * Doanh thu, chi phí, lợi nhuận và số liệu vận hành cho trang Tổng quan của Admin.
 * - Doanh thu tháng = tổng giá thuê bao của các tài khoản (không tính quản trị viên) đang hoạt động và đã tạo trước cuối tháng;
 *   giá = `user.monthly_price` hoặc giá mặc định. Tháng đã qua được chốt (`revenue_months`) ở lần xem đầu sau khi kết thúc.
 *   Chỉ tính từ `started_month` (tháng Admin lưu cài đặt doanh thu lần đầu).
 * - Chi phí = chi phí AI thật (api_usages.cost_usd) đổi sang đơn vị tiền theo tỷ giá. Lợi nhuận = doanh thu − chi phí.
 * Mọi mốc tháng/ngày theo giờ Việt Nam (UTC+7).
 */
const TZ = 7 * 3600 * 1000;
const NOT_ADMIN = { system_role: { $ne: "ADMIN" } } as const;

export interface BillingSettings { currency: string; defaultPrice: number; usdRate: number; startedMonth: string | null; updatedAt: Date | null }

/** "YYYY-MM" theo giờ Việt Nam. Hàm thuần. */
export const monthKey = (d: Date): string => new Date(d.getTime() + TZ).toISOString().slice(0, 7);
/** Đầu tháng (giờ VN) dạng UTC. Hàm thuần. */
export function monthStart(key: string): Date {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1) - TZ);
}
export const nextMonth = (key: string): string => {
  const [y, m] = key.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};
/** `n` tháng gần nhất, cũ → mới, kết thúc ở tháng của `now`. Hàm thuần. */
export function lastMonths(n: number, now = new Date()): string[] {
  const out: string[] = [];
  let [y, m] = monthKey(now).split("-").map(Number);
  for (let i = 0; i < n; i++) {
    out.unshift(`${y}-${String(m).padStart(2, "0")}`);
    m -= 1;
    if (m === 0) { m = 12; y -= 1; }
  }
  return out;
}
/** `n` ngày gần nhất (giờ VN), dạng "YYYY-MM-DD". Hàm thuần. */
export function lastDays(n: number, now = new Date()): string[] {
  const today = Date.parse(new Date(now.getTime() + TZ).toISOString().slice(0, 10)); // nửa đêm UTC của ngày VN
  return Array.from({ length: n }, (_, i) => new Date(today - (n - 1 - i) * 86_400_000).toISOString().slice(0, 10));
}

/** Doanh thu một tháng từ danh sách tài khoản. Hàm thuần (có test). */
export function revenueOf(users: Array<{ created_at?: Date | null; monthly_price?: number | null }>, monthEnd: Date, defaultPrice: number): { revenue: number; payingUsers: number } {
  let revenue = 0, payingUsers = 0;
  for (const u of users) {
    if (u.created_at && new Date(u.created_at) >= monthEnd) continue;
    const price = typeof u.monthly_price === "number" ? u.monthly_price : defaultPrice;
    if (price > 0) { revenue += price; payingUsers += 1; }
  }
  return { revenue: Math.round(revenue * 100) / 100, payingUsers };
}

export async function getBilling(): Promise<BillingSettings> {
  const d: any = await BillingSetting.findOne({ key: "default" }).lean();
  return { currency: d?.currency ?? "VND", defaultPrice: d?.default_price ?? 0, usdRate: d?.usd_rate ?? 25000, startedMonth: d?.started_month ?? null, updatedAt: d?.updated_at ?? null };
}

export function normalizeBilling(body: any): { value?: { currency: string; defaultPrice: number; usdRate: number }; error?: string } {
  const currency = String(body?.currency ?? "VND").toUpperCase();
  if (!["VND", "USD", "JPY"].includes(currency)) return { error: "Đơn vị tiền phải là VND, USD hoặc JPY" };
  const defaultPrice = Number(body?.defaultPrice ?? 0);
  const usdRate = currency === "USD" ? 1 : Number(body?.usdRate ?? 0);
  if (!Number.isFinite(defaultPrice) || defaultPrice < 0) return { error: "Giá mặc định phải là số không âm" };
  if (!Number.isFinite(usdRate) || usdRate <= 0) return { error: "Tỷ giá USD phải là số dương" };
  return { value: { currency, defaultPrice, usdRate } };
}

export async function setBilling(v: { currency: string; defaultPrice: number; usdRate: number }, actorId: string | null): Promise<BillingSettings> {
  const cur: any = await BillingSetting.findOne({ key: "default" }).lean();
  await BillingSetting.updateOne(
    { key: "default" },
    { $set: { currency: v.currency, default_price: v.defaultPrice, usd_rate: v.usdRate, updated_by: actorId && Types.ObjectId.isValid(actorId) ? actorId : null,
      started_month: cur?.started_month ?? monthKey(new Date()) } },
    { upsert: true },
  );
  return getBilling();
}

async function revenueSeries(months: string[], billing: BillingSettings): Promise<Array<{ month: string; revenue: number; payingUsers: number }>> {
  const current = monthKey(new Date());
  const users = await User.find({ ...NOT_ADMIN, status: { $ne: "INACTIVE" } }).select("created_at monthly_price").lean();
  const closed = new Map((await RevenueMonth.find({ month: { $in: months } }).lean()).map((r: any) => [r.month, r]));
  const out = [];
  for (const m of months) {
    if (!billing.startedMonth || m < billing.startedMonth) { out.push({ month: m, revenue: 0, payingUsers: 0 }); continue; }
    const saved: any = closed.get(m);
    if (saved) { out.push({ month: m, revenue: saved.revenue, payingUsers: saved.paying_users }); continue; }
    const r = revenueOf(users as any[], monthStart(nextMonth(m)), billing.defaultPrice);
    if (m < current) await RevenueMonth.updateOne({ month: m }, { $setOnInsert: { revenue: r.revenue, paying_users: r.payingUsers, currency: billing.currency } }, { upsert: true });
    out.push({ month: m, ...r });
  }
  return out;
}

/** Đếm theo tháng (giờ VN) cho một collection, trường ngày tạo có thể là created_at hoặc createdAt. */
/** Chỉ bản gốc (không tính bản sao khi tạo phiên bản mới: bản sao có lineage_id = id bản gốc, khác _id của nó). */
const ORIGINALS = { $expr: { $or: [{ $eq: [{ $ifNull: ["$lineage_id", null] }, null] }, { $eq: ["$lineage_id", "$_id"] }] } };

async function perMonth(model: any, since: Date, match: Record<string, unknown> = {}): Promise<Map<string, number>> {
  const rows = await model.aggregate([
    { $addFields: { _at: { $ifNull: ["$created_at", "$createdAt", "$audit.created_at", { $toDate: "$_id" }] } } },
    { $match: { ...match, _at: { $gte: since } } },
    { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$_at", timezone: "+07:00" } }, n: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r: any) => [r._id, r.n]));
}

export async function dashboardCharts(monthsBack = 12) {
  const months = lastMonths(Math.min(Math.max(monthsBack, 3), 24));
  const days = lastDays(30);
  const since = monthStart(months[0]);
  const daySince = new Date(Date.parse(days[0]) - TZ);
  const billing = await getBilling();

  const [revenue, costRows, usersNew, projectsNew, usecasesNew, testcasesNew, dailyAi, byFeature, runsByStatus, usersBefore] = await Promise.all([
    revenueSeries(months, billing),
    ApiUsage.aggregate([
      { $match: { created_at: { $gte: since } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$created_at", timezone: "+07:00" } }, cost: { $sum: { $ifNull: ["$cost_usd", 0] } }, calls: { $sum: 1 } } },
    ]),
    perMonth(User, since, NOT_ADMIN), perMonth(Project, since), perMonth(Usecase, since, ORIGINALS), perMonth(Testcase, since, ORIGINALS),
    ApiUsage.aggregate([
      { $match: { created_at: { $gte: daySince } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$created_at", timezone: "+07:00" } },
        ok: { $sum: { $cond: [{ $eq: ["$status", "success"] }, 1, 0] } }, failed: { $sum: { $cond: [{ $eq: ["$status", "success"] }, 0, 1] } },
        cost: { $sum: { $ifNull: ["$cost_usd", 0] } } } },
    ]),
    ApiUsage.aggregate([
      { $match: { created_at: { $gte: monthStart(months[months.length - 1]) } } },
      { $group: { _id: { $ifNull: ["$feature", "other"] }, calls: { $sum: 1 }, cost: { $sum: { $ifNull: ["$cost_usd", 0] } } } },
      { $sort: { calls: -1 } },
    ]),
    AiRun.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
    User.countDocuments({ ...NOT_ADMIN, created_at: { $lt: since } }),
  ]);

  const cost = new Map(costRows.map((r: any) => [r._id, r]));
  const rate = billing.usdRate;
  let totalUsers = usersBefore;
  const monthly = months.map((m, i) => {
    const c: any = cost.get(m);
    const costUsd = Math.round((c?.cost ?? 0) * 1e4) / 1e4;
    const aiCost = Math.round(costUsd * rate * 100) / 100;
    totalUsers += usersNew.get(m) ?? 0;
    return {
      month: m, revenue: revenue[i].revenue, payingUsers: revenue[i].payingUsers, aiCostUsd: costUsd, aiCost,
      profit: Math.round((revenue[i].revenue - aiCost) * 100) / 100, aiCalls: c?.calls ?? 0,
      newUsers: usersNew.get(m) ?? 0, totalUsers, newProjects: projectsNew.get(m) ?? 0, newUsecases: usecasesNew.get(m) ?? 0, newTestcases: testcasesNew.get(m) ?? 0,
    };
  });
  const daily = new Map(dailyAi.map((r: any) => [r._id, r]));
  return {
    billing,
    monthly,
    daily: days.map((d) => { const r: any = daily.get(d); return { day: d, ok: r?.ok ?? 0, failed: r?.failed ?? 0, costUsd: Math.round((r?.cost ?? 0) * 1e4) / 1e4 }; }),
    aiByFeature: byFeature.map((r: any) => ({ feature: r._id, calls: r.calls, costUsd: Math.round(r.cost * 1e4) / 1e4 })),
    runsByStatus: runsByStatus.map((r: any) => ({ status: r._id, count: r.n })),
  };
}
