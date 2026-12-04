import express, { NextFunction, Request, Response } from "express";
import mongoose from "mongoose";
import AiGroup from "../../../../../internal/model/ai_resource_group";
import { requireAuthorizedUser, requireRole } from "../../../middlewares/auth";
import { HttpRequest } from "../../../types";
import { myUsage } from "../domain/quota";
import { alerts, GroupBy, groupsRemaining, usageReport } from "../domain/reports";
import { prices } from "../domain/pricing";
import { getPolicy, periodStart, usedSince } from "../domain/userPolicy";

const wrap = (fn: (req: HttpRequest, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
  fn(req as HttpRequest, res).catch(next);

const ids = (v: unknown) => (Array.isArray(v) ? v : []).map(String).filter((x) => mongoose.isValidObjectId(x));
const num = (v: unknown) => (v === null || v === "" || v === undefined ? null : Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : undefined);

/** Đọc thân yêu cầu nhóm tài nguyên; trả lỗi nếu sai. */
function groupBody(b: any): { value?: Record<string, unknown>; error?: string } {
  const out: Record<string, unknown> = {};
  if (b.name !== undefined) {
    if (!String(b.name).trim()) return { error: "Tên nhóm không được trống" };
    out.name = String(b.name).trim().slice(0, 100);
  }
  if (b.description !== undefined) out.description = String(b.description ?? "").slice(0, 1000);
  if (b.isDefault !== undefined) out.is_default = !!b.isDefault;
  if (b.keyIds !== undefined) out.key_ids = ids(b.keyIds);
  if (b.userIds !== undefined) out.user_ids = ids(b.userIds);
  if (b.projectIds !== undefined) out.project_ids = ids(b.projectIds);
  if (b.defaultModel !== undefined) {
    if (b.defaultModel && !prices()[b.defaultModel]) return { error: `Model không hỗ trợ: ${b.defaultModel}` };
    out.default_model = b.defaultModel || null;
  }
  if (b.maxConcurrentRuns !== undefined) out.max_concurrent_runs = Math.max(1, Math.min(10, Number(b.maxConcurrentRuns) || 1));
  if (b.quota !== undefined) {
    const q = b.quota ?? {};
    const fields = { user_tokens: num(q.userTokens), user_cost_usd: num(q.userCostUsd), user_runs: num(q.userRuns), group_tokens: num(q.groupTokens), group_cost_usd: num(q.groupCostUsd) };
    if (Object.values(fields).some((v) => v === undefined)) return { error: "Hạn mức phải là số không âm (hoặc để trống = không giới hạn)" };
    if (q.onExceed && !["block", "warn"].includes(q.onExceed)) return { error: "onExceed phải là block hoặc warn" };
    out.quota = { ...fields, on_exceed: q.onExceed ?? "block" };
  }
  return { value: out };
}

/**
 * `/api/ai/*` — Cổng AI.
 * Người dùng: `GET /me/usage` (mức dùng tháng này, hạn mức của nhóm).
 * Admin: nhóm tài nguyên (CRUD, gán key/người/dự án, quota), báo cáo mức dùng, tài nguyên còn lại, cảnh báo, bảng giá.
 */
export default function initAiGatewayRoute(): express.Router {
  const router = express.Router();

  router.get("/me/usage", requireAuthorizedUser, wrap(async (req, res) => {
    const userId = req.getSubject();
    const [usage, policy, day, week, month] = await Promise.all([
      myUsage(userId), getPolicy(userId),
      usedSince(userId, periodStart("day")), usedSince(userId, periodStart("week")), usedSince(userId, periodStart("month")),
    ]);
    // giới hạn riêng của tài khoản (Admin đặt): bật/tắt, phạm vi dự án, trần theo ngày/tuần/tháng
    res.json({ success: true, data: { ...usage, personal: { aiEnabled: policy.aiEnabled, projectScope: policy.projectScope, projectCount: policy.projectIds.length, limits: policy.limits, used: { day, week, month } } } });
  }));

  const admin = express.Router();
  admin.use(requireAuthorizedUser, requireRole("ADMIN"));

  admin.get("/groups", wrap(async (_req, res) => {
    res.json({ success: true, data: await AiGroup.find({}).sort({ is_default: -1, name: 1 }).lean() });
  }));
  admin.post("/groups", wrap(async (req, res) => {
    const { value, error } = groupBody(req.body ?? {});
    if (error || !value?.name) return void res.status(400).json({ success: false, code: "INVALID_GROUP", message: error ?? "Cần tên nhóm" });
    if (value.is_default) await AiGroup.updateMany({}, { $set: { is_default: false } });
    // một người / một dự án chỉ thuộc một nhóm: gán vào nhóm mới thì rời nhóm cũ
    if (Array.isArray(value.user_ids) && value.user_ids.length) await AiGroup.updateMany({}, { $pull: { user_ids: { $in: value.user_ids } } });
    if (Array.isArray(value.project_ids) && value.project_ids.length) await AiGroup.updateMany({}, { $pull: { project_ids: { $in: value.project_ids } } });
    const created = await AiGroup.create({ ...value, created_by: req.getSubject() });
    res.status(201).json({ success: true, data: created });
  }));
  admin.put("/groups/:id", wrap(async (req, res) => {
    const { value, error } = groupBody(req.body ?? {});
    if (error) return void res.status(400).json({ success: false, code: "INVALID_GROUP", message: error });
    const id = String(req.params.id);
    if (value!.is_default) await AiGroup.updateMany({ _id: { $ne: id } }, { $set: { is_default: false } });
    if (Array.isArray(value!.user_ids) && value!.user_ids.length) await AiGroup.updateMany({ _id: { $ne: id } }, { $pull: { user_ids: { $in: value!.user_ids } } });
    if (Array.isArray(value!.project_ids) && value!.project_ids.length) await AiGroup.updateMany({ _id: { $ne: id } }, { $pull: { project_ids: { $in: value!.project_ids } } });
    const updated = await AiGroup.findByIdAndUpdate(id, { $set: value }, { new: true }).lean();
    if (!updated) return void res.status(404).json({ success: false, code: "GROUP_NOT_FOUND" });
    res.json({ success: true, data: updated });
  }));
  admin.delete("/groups/:id", wrap(async (req, res) => {
    const deleted = await AiGroup.findByIdAndDelete(String(req.params.id)).lean();
    if (!deleted) return void res.status(404).json({ success: false, code: "GROUP_NOT_FOUND" });
    res.status(204).end();
  }));

  admin.get("/usage", wrap(async (req, res) => {
    const groupBy = String(req.query.groupBy ?? "user") as GroupBy;
    if (!["user", "project", "task", "group", "model", "feature", "day"].includes(groupBy)) {
      return void res.status(400).json({ success: false, code: "INVALID_GROUP_BY" });
    }
    const date = (v: unknown) => (v ? new Date(String(v)) : undefined);
    res.json({ success: true, data: await usageReport({
      groupBy, from: date(req.query.from), to: date(req.query.to), limit: Number(req.query.limit) || undefined,
      userId: mongoose.isValidObjectId(req.query.userId) ? String(req.query.userId) : undefined,
      projectId: mongoose.isValidObjectId(req.query.projectId) ? String(req.query.projectId) : undefined,
    }) });
  }));
  admin.get("/usage/top-tasks", wrap(async (req, res) => {
    const rows = await usageReport({ groupBy: "task", limit: Number(req.query.limit) || 10 });
    res.json({ success: true, data: rows.filter((r) => r.key) });
  }));
  admin.get("/groups-remaining", wrap(async (_req, res) => res.json({ success: true, data: await groupsRemaining() })));
  admin.get("/alerts", wrap(async (_req, res) => res.json({ success: true, data: await alerts() })));
  admin.get("/pricing", wrap(async (_req, res) => res.json({ success: true, data: prices() })));

  router.use("/admin", admin);
  return router;
}
