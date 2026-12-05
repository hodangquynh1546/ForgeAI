import { Types } from "mongoose";
import AccountPlan from "../../../../../internal/model/account_plan";
import BillingSetting from "../../../../../internal/model/billing_setting";
import User from "../../../../../internal/model/user";
import { getPolicy, METRICS, PERIODS, setPolicy, type Limits } from "../../ai_gateway/domain/userPolicy";

/**
 * Gói tài khoản (Basic / Premium / Pro do Admin sửa được, thêm gói mới được) và tài khoản "Tuỳ chỉnh" (không theo gói).
 * - Gán gói = chép giá, số dự án tối đa, AI bật/tắt + trần sang tài khoản; phạm vi dự án của AI giữ nguyên.
 * - Sửa gói → mọi tài khoản đang dùng gói nhận giá trị mới. Admin sửa riêng một tài khoản → tài khoản thành Tuỳ chỉnh.
 * - Tính giá Tuỳ chỉnh (hàm thuần `quotePrice`): phí nền + dự án (mỗi dự án × đơn giá, không giới hạn = giá riêng)
 *   + AI (trần chi phí AI/tháng USD × tỷ giá × hệ số; AI không trần = giá riêng; tắt AI = 0).
 */

export interface PlanInput {
  name: string;
  description: string;
  monthlyPrice: number;
  maxProjects: number | null;
  aiEnabled: boolean;
  limits: Limits;
}
export interface Pricing { baseFee: number; pricePerProject: number; unlimitedProjectsPrice: number; aiMarkup: number; aiUnlimitedPrice: number; usdRate: number; currency: string }

const emptyLimits = (): Limits => ({ day: {}, week: {}, month: {} });

export const DEFAULT_PLANS: Array<PlanInput & { code: string; sort: number }> = [
  { code: "basic", sort: 1, name: "Basic", description: "Cá nhân, dự án nhỏ", monthlyPrice: 99000, maxProjects: 3, aiEnabled: true,
    limits: { day: { calls: 30 }, week: {}, month: { calls: 300, tokens: 1_000_000, cost_usd: 3, runs: 5 } } },
  { code: "premium", sort: 2, name: "Premium", description: "Nhóm nhỏ, dùng AI thường xuyên", monthlyPrice: 299000, maxProjects: 10, aiEnabled: true,
    limits: { day: { calls: 150 }, week: {}, month: { calls: 2000, tokens: 5_000_000, cost_usd: 15, runs: 30 } } },
  { code: "pro", sort: 3, name: "Pro", description: "Không giới hạn dự án, hạn mức AI lớn", monthlyPrice: 699000, maxProjects: null, aiEnabled: true,
    limits: { day: {}, week: {}, month: { calls: 10000, tokens: 25_000_000, cost_usd: 50, runs: 150 } } },
];

/** Kiểm tra dữ liệu gói Admin gửi lên. Hàm thuần. */
export function normalizePlan(body: any): { value?: PlanInput; error?: string } {
  const name = String(body?.name ?? "").trim().slice(0, 60);
  if (!name) return { error: "Tên gói không được trống" };
  const monthlyPrice = Number(body?.monthlyPrice ?? 0);
  if (!Number.isFinite(monthlyPrice) || monthlyPrice < 0) return { error: "Giá gói phải là số không âm" };
  const rawMax = body?.maxProjects;
  const maxProjects = rawMax === null || rawMax === undefined || rawMax === "" ? null : Number(rawMax);
  if (maxProjects !== null && (!Number.isInteger(maxProjects) || maxProjects < 0 || maxProjects > 1000)) return { error: "Số dự án tối đa phải là số nguyên 0–1000 (để trống = không giới hạn)" };
  const limits = emptyLimits();
  for (const p of PERIODS) {
    for (const m of METRICS) {
      const raw = body?.limits?.[p]?.[m];
      if (raw === undefined || raw === null || raw === "") continue;
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0) return { error: `Trần ${m} theo ${p} phải là số không âm` };
      limits[p][m] = m === "cost_usd" ? Math.round(n * 100) / 100 : Math.floor(n);
    }
  }
  return { value: { name, description: String(body?.description ?? "").slice(0, 200), monthlyPrice, maxProjects, aiEnabled: body?.aiEnabled !== false, limits } };
}

/** Giá gợi ý cho cấu hình tài khoản (Tuỳ chỉnh). Hàm thuần: trả cả từng khoản để giao diện hiện cách tính. */
export function quotePrice(cfg: { maxProjects: number | null; aiEnabled: boolean; limits?: Limits }, pr: Pricing) {
  const projects = cfg.maxProjects === null ? pr.unlimitedProjectsPrice : Math.max(0, cfg.maxProjects) * pr.pricePerProject;
  const costCap = cfg.limits?.month?.cost_usd;
  const ai = !cfg.aiEnabled ? 0 : costCap === null || costCap === undefined ? pr.aiUnlimitedPrice : costCap * pr.usdRate * pr.aiMarkup;
  const round = (v: number) => (pr.currency === "VND" ? Math.round(v / 1000) * 1000 : Math.round(v * 100) / 100);
  const lines = [
    { label: "Phí nền", amount: round(pr.baseFee) },
    { label: cfg.maxProjects === null ? "Dự án không giới hạn" : `${cfg.maxProjects} dự án × ${pr.pricePerProject}`, amount: round(projects) },
    { label: !cfg.aiEnabled ? "AI tắt" : costCap == null ? "AI không đặt trần chi phí" : `AI trần $${costCap}/tháng × ${pr.usdRate} × ${pr.aiMarkup}`, amount: round(ai) },
  ];
  return { total: lines.reduce((s, l) => s + l.amount, 0), lines, currency: pr.currency };
}

export async function getPricing(): Promise<Pricing> {
  const d: any = await BillingSetting.findOne({ key: "default" }).lean();
  return {
    currency: d?.currency ?? "VND", usdRate: d?.usd_rate ?? 25000, baseFee: d?.base_fee ?? 49000, pricePerProject: d?.price_per_project ?? 20000,
    unlimitedProjectsPrice: d?.unlimited_projects_price ?? 400000, aiMarkup: d?.ai_markup ?? 1.5, aiUnlimitedPrice: d?.ai_unlimited_price ?? 500000,
  };
}

export async function setPricing(body: any): Promise<{ value?: Pricing; error?: string }> {
  const keys: Array<[string, string]> = [["baseFee", "base_fee"], ["pricePerProject", "price_per_project"], ["unlimitedProjectsPrice", "unlimited_projects_price"], ["aiMarkup", "ai_markup"], ["aiUnlimitedPrice", "ai_unlimited_price"]];
  const $set: Record<string, number> = {};
  for (const [k, db] of keys) {
    if (body?.[k] === undefined) continue;
    const n = Number(body[k]);
    if (!Number.isFinite(n) || n < 0) return { error: `${k} phải là số không âm` };
    $set[db] = n;
  }
  await BillingSetting.updateOne({ key: "default" }, { $set }, { upsert: true });
  return { value: await getPricing() };
}

const toPlan = (d: any) => ({
  id: String(d._id), code: d.code, name: d.name, description: d.description ?? "", monthlyPrice: d.monthly_price ?? 0, maxProjects: d.max_projects ?? null,
  aiEnabled: d.ai_enabled !== false,
  limits: PERIODS.reduce((acc, p) => { acc[p] = {}; for (const m of METRICS) if (d.limits?.[p]?.[m] != null) acc[p][m] = d.limits[p][m]; return acc; }, emptyLimits()),
  sort: d.sort ?? 0,
});

/** Danh sách gói (lần đầu tạo sẵn Basic/Premium/Pro) kèm số tài khoản đang dùng mỗi gói. */
export async function listPlans() {
  if ((await AccountPlan.estimatedDocumentCount()) === 0) {
    await AccountPlan.insertMany(DEFAULT_PLANS.map((p) => ({ code: p.code, sort: p.sort, name: p.name, description: p.description, monthly_price: p.monthlyPrice, max_projects: p.maxProjects, ai_enabled: p.aiEnabled, limits: p.limits })), { ordered: false }).catch(() => undefined);
  }
  const [plans, counts] = await Promise.all([
    AccountPlan.find({}).sort({ sort: 1, created_at: 1 }).lean(),
    User.aggregate([{ $match: { plan_id: { $ne: null }, system_role: { $ne: "ADMIN" } } }, { $group: { _id: "$plan_id", n: { $sum: 1 } } }]),
  ]);
  const n = new Map(counts.map((c: any) => [String(c._id), c.n]));
  return plans.map((p: any) => ({ ...toPlan(p), users: n.get(String(p._id)) ?? 0 }));
}

const planDoc = (v: PlanInput, actorId: string | null) => ({
  name: v.name, description: v.description, monthly_price: v.monthlyPrice, max_projects: v.maxProjects, ai_enabled: v.aiEnabled, limits: v.limits,
  updated_by: actorId && Types.ObjectId.isValid(actorId) ? actorId : null,
});

export async function createPlan(v: PlanInput, actorId: string | null) {
  const last: any = await AccountPlan.findOne({}).sort({ sort: -1 }).select("sort").lean();
  const doc = await AccountPlan.create({ ...planDoc(v, actorId), code: `plan-${Date.now().toString(36)}`, sort: (last?.sort ?? 0) + 1 });
  return toPlan(doc.toObject());
}

/** Sửa gói và áp lại cho mọi tài khoản đang dùng gói. Trả số tài khoản được cập nhật. */
export async function updatePlan(id: string, v: PlanInput, actorId: string | null) {
  const doc: any = await AccountPlan.findByIdAndUpdate(id, { $set: planDoc(v, actorId) }, { new: true }).lean();
  if (!doc) return null;
  const users = await User.find({ plan_id: id }).select("_id").lean();
  for (const u of users) await applyPlanValues(String(u._id), doc, actorId);
  return { plan: toPlan(doc), usersUpdated: users.length };
}

/** Xoá gói: tài khoản đang dùng gói giữ nguyên giá trị, chuyển sang Tuỳ chỉnh. */
export async function deletePlan(id: string) {
  const r = await AccountPlan.deleteOne({ _id: id });
  if (!r.deletedCount) return null;
  const u = await User.updateMany({ plan_id: id }, { $set: { plan_id: null } });
  return { usersMovedToCustom: u.modifiedCount };
}

async function applyPlanValues(userId: string, plan: any, actorId: string | null) {
  await User.updateOne({ _id: userId }, { $set: { plan_id: plan._id, max_projects: plan.max_projects ?? null, monthly_price: plan.monthly_price ?? 0 } });
  const cur = await getPolicy(userId);
  await setPolicy(userId, { aiEnabled: plan.ai_enabled !== false, projectScope: cur.projectScope, projectIds: cur.projectIds, limits: toPlan(plan).limits, note: cur.note }, actorId);
}

/** Gán gói cho tài khoản (null = chuyển sang Tuỳ chỉnh, giữ nguyên giá trị hiện có). */
export async function assignPlan(userId: string, planId: string | null, actorId: string | null) {
  if (!planId) {
    await User.updateOne({ _id: userId }, { $set: { plan_id: null } });
    return { planId: null };
  }
  const plan: any = await AccountPlan.findById(planId).lean();
  if (!plan) return null;
  await applyPlanValues(userId, plan, actorId);
  return { planId: String(plan._id), name: plan.name };
}

/** Admin sửa riêng giá/số dự án/AI của một tài khoản → tài khoản thành Tuỳ chỉnh. */
export const markCustom = (userId: string) => User.updateOne({ _id: userId }, { $set: { plan_id: null } });
