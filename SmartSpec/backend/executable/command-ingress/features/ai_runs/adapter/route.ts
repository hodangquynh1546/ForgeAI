import express, { NextFunction, Request, Response } from "express";
import AiRun from "../../../../../internal/model/ai_run";
import { requireAuthorizedUser } from "../../../middlewares/auth";
import { HttpRequest } from "../../../types";
import { canSeeProject } from "../../work/domain/service";
import { answer, createFollowUp, registerFollowUps, retry } from "../domain/lifecycle";
import { cancelRun, createRun, getRun, isObjectId, listRuns, RunError } from "../domain/service";

const wrap = (fn: (req: HttpRequest, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
  fn(req as HttpRequest, res).catch((e) => {
    if (e instanceof RunError) return void res.status(e.status).json({ success: false, code: e.code, message: e.message });
    next(e);
  });

const bearerOf = (req: HttpRequest): string | null => {
  const h = String(req.headers.authorization ?? "");
  return /^Bearer\s+/i.test(h) && !/^Bearer\s+ssp_/i.test(h) ? h : null;
};

/** Lượt chạy chỉ thấy được bởi thành viên dự án của nó. */
async function runFor(req: HttpRequest, res: Response): Promise<any | null> {
  const id = String(req.params.runId);
  const run: any = isObjectId(id) ? await AiRun.findById(id).select("project_id").lean() : null;
  if (!run || !(await canSeeProject(req.getSubject(), String(run.project_id)))) {
    res.status(404).json({ success: false, code: "RUN_NOT_FOUND" });
    return null;
  }
  return run;
}

/**
 * `/api/ai-runs` (sprint 10):
 * - `POST /projects/:projectId {issueId, instructions?, budgetUsd?, parentRunId?}` → tạo lượt chạy (QUEUED) cho task.
 * - `GET /projects/:projectId?issueId=&status=` → danh sách; `GET /:runId` → chi tiết + dòng thời gian; `POST /:runId/cancel`.
 * - Sprint 12: `POST /:runId/answer {answer}` (NEEDS_INFO → QUEUED), `POST /:runId/retry` (ERROR → QUEUED),
 *   `POST /:runId/follow-up {instructions}` (PR đang mở → lượt chạy tiếp trên cùng nhánh). Review "Request changes" tự tạo lượt chạy tiếp.
 */
export default function initAiRunsRoute(): express.Router {
  const router = express.Router();
  registerFollowUps();
  router.use(requireAuthorizedUser);

  router.post("/projects/:projectId", wrap(async (req, res) => {
    const projectId = String(req.params.projectId);
    if (!(await canSeeProject(req.getSubject(), projectId))) return void res.status(404).json({ success: false, code: "PROJECT_NOT_FOUND" });
    const bearer = bearerOf(req);
    if (!bearer) return void res.status(400).json({ success: false, code: "SESSION_TOKEN_REQUIRED", message: "Cần đăng nhập trên web" });
    const b = req.body ?? {};
    if (!b.issueId) return void res.status(400).json({ success: false, code: "INVALID_BODY", message: "Cần issueId (task ở Công việc)" });
    const budget = Number(b.budgetUsd);
    const data = await createRun({
      userId: req.getSubject(), bearer, projectId, issueId: String(b.issueId), instructions: b.instructions,
      budgetUsd: Number.isFinite(budget) && budget > 0 ? Math.min(budget, 100) : null,
      parentRunId: b.parentRunId && isObjectId(b.parentRunId) ? String(b.parentRunId) : null,
    });
    res.status(201).json({ success: true, data });
  }));

  router.get("/projects/:projectId", wrap(async (req, res) => {
    const projectId = String(req.params.projectId);
    if (!(await canSeeProject(req.getSubject(), projectId))) return void res.status(404).json({ success: false, code: "PROJECT_NOT_FOUND" });
    res.json({ success: true, data: await listRuns(projectId, {
      issueId: req.query.issueId ? String(req.query.issueId) : undefined, status: req.query.status ? String(req.query.status) : undefined,
      limit: Number(req.query.limit) || undefined,
    }) });
  }));

  router.get("/:runId", wrap(async (req, res) => {
    if (!(await runFor(req, res))) return;
    res.json({ success: true, data: await getRun(String(req.params.runId)) });
  }));

  router.post("/:runId/cancel", wrap(async (req, res) => {
    if (!(await runFor(req, res))) return;
    res.json({ success: true, data: await cancelRun(String(req.params.runId), req.getSubject()) });
  }));

  router.post("/:runId/answer", wrap(async (req, res) => {
    if (!(await runFor(req, res))) return;
    const text = String(req.body?.answer ?? "").trim();
    if (!text) return void res.status(400).json({ success: false, code: "INVALID_BODY", message: "Cần câu trả lời" });
    res.json({ success: true, data: await answer(String(req.params.runId), req.getSubject(), text) });
  }));
  router.post("/:runId/retry", wrap(async (req, res) => {
    if (!(await runFor(req, res))) return;
    res.json({ success: true, data: await retry(String(req.params.runId), req.getSubject()) });
  }));
  router.post("/:runId/follow-up", wrap(async (req, res) => {
    if (!(await runFor(req, res))) return;
    const text = String(req.body?.instructions ?? "").trim();
    if (!text) return void res.status(400).json({ success: false, code: "INVALID_BODY", message: "Cần nội dung cần sửa" });
    res.status(201).json({ success: true, data: await createFollowUp(String(req.params.runId), { requestedBy: req.getSubject(), instructions: text }) });
  }));

  return router;
}
