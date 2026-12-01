import express, { NextFunction, Request, Response } from "express";
import { requireAuthorizedUser } from "../../../middlewares/auth";
import { HttpRequest } from "../../../types";
import { AiGatewayError } from "../../ai_gateway/domain/gateway";
import { canSeeProject } from "../../work/domain/service";
import { applyBreakdown, applySprint, PlanningError, proposeBreakdown, proposeSprint } from "../domain/service";

type Handler = (req: HttpRequest, res: Response) => Promise<unknown>;

/** Lỗi nghiệp vụ / Cổng AI → mã trạng thái + code; còn lại cho error handler chung. */
const wrap = (fn: Handler) => (req: Request, res: Response, next: NextFunction) =>
  fn(req as HttpRequest, res).catch((e) => {
    if (e instanceof PlanningError || e instanceof AiGatewayError) return void res.status(e.status).json({ success: false, code: e.code, message: e.message });
    next(e);
  });

/** Chỉ thành viên dự án; áp dụng cần access token thật của Lõi (module Công việc không nhận token cá nhân `ssp_`). */
const project = (fn: (req: HttpRequest, res: Response, projectId: string) => Promise<unknown>): Handler => async (req, res) => {
  const projectId = String(req.params.projectId);
  if (!(await canSeeProject(req.getSubject(), projectId))) return void res.status(404).json({ success: false, code: "PROJECT_NOT_FOUND" });
  return fn(req, res, projectId);
};

const bearerOf = (req: HttpRequest): string => {
  const h = String(req.headers.authorization ?? "");
  if (!/^Bearer\s+/i.test(h) || /^Bearer\s+ssp_/i.test(h)) throw new PlanningError(400, "SESSION_TOKEN_REQUIRED", "Cần đăng nhập trên web (token cá nhân không dùng được cho thao tác này)");
  return h;
};

const posNum = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);

/**
 * `/api/ai/plan/projects/:projectId/*` (sprint 9):
 * - `POST breakdown {usecaseIds?, language?, note?}` → đề xuất User Story + việc con cho từng use case (không ghi gì).
 * - `POST breakdown/apply {specVersion, items}` → tạo task ở Công việc (dùng lại story đã có).
 * - `POST sprint {capacityPoints?, days?, note?}` → đề xuất sprint từ backlog (năng lực mặc định = vận tốc).
 * - `POST sprint/apply {sprintId?|name, goal, startDate, endDate, capacityPoints, issues:[{id, assigneeId}]}` → tạo sprint
 *   (chưa bắt đầu), đưa việc vào, giao người. AI không đổi trạng thái việc.
 */
export default function initAiPlanningRoute(): express.Router {
  const router = express.Router();
  router.use(requireAuthorizedUser);

  router.post("/projects/:projectId/breakdown", wrap(project(async (req, res, projectId) => {
    const b = req.body ?? {};
    const data = await proposeBreakdown({
      userId: req.getSubject(), projectId, note: b.note,
      usecaseIds: Array.isArray(b.usecaseIds) ? b.usecaseIds.map(String).slice(0, 200) : undefined,
      language: b.language === "en" ? "en" : "vi",
    });
    res.json({ success: true, data });
  })));

  router.post("/projects/:projectId/breakdown/apply", wrap(project(async (req, res, projectId) => {
    const b = req.body ?? {};
    if (!b.specVersion || !Array.isArray(b.items)) return void res.status(400).json({ success: false, code: "INVALID_BODY", message: "Cần specVersion và items" });
    const data = await applyBreakdown(bearerOf(req), projectId, String(b.specVersion).slice(0, 32), b.items.slice(0, 50));
    res.status(201).json({ success: true, data });
  })));

  router.post("/projects/:projectId/sprint", wrap(project(async (req, res, projectId) => {
    const b = req.body ?? {};
    const days = posNum(b.days);
    const data = await proposeSprint({
      userId: req.getSubject(), bearer: bearerOf(req), projectId, note: b.note,
      capacityPoints: posNum(b.capacityPoints), days: days ? Math.min(31, Math.round(days)) : undefined,
    });
    res.json({ success: true, data });
  })));

  router.post("/projects/:projectId/sprint/apply", wrap(project(async (req, res, projectId) => {
    const b = req.body ?? {};
    if (!Array.isArray(b.issues)) return void res.status(400).json({ success: false, code: "INVALID_BODY", message: "Cần danh sách issues" });
    const date = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
    const data = await applySprint(bearerOf(req), projectId, {
      sprintId: b.sprintId ? String(b.sprintId) : null, name: b.name, goal: b.goal,
      startDate: date(b.startDate), endDate: date(b.endDate), capacityPoints: posNum(b.capacityPoints),
      issues: b.issues.slice(0, 200).map((i: any) => ({ id: String(i?.id ?? ""), assigneeId: i?.assigneeId ? String(i.assigneeId) : null })),
    });
    res.status(201).json({ success: true, data });
  })));

  return router;
}
