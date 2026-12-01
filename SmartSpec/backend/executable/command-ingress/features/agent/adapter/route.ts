import express, { NextFunction, Request, Response } from "express";
import { RunError } from "../../ai_runs/domain/service";
import { requireDevice } from "../../devices/adapter/route";
import { ask, claimNext, context, fail, finish, heartbeat, ownRun, release, report, start } from "../domain/service";

type Req = Request & { getSubject(): string; deviceId: string };
const wrap = (fn: (req: Req, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
  fn(req as Req, res).catch((e) => {
    if (e instanceof RunError) return void res.status(e.status).json({ success: false, code: e.code, message: e.message });
    next(e);
  });

/** Kiểm tra quyền trên lượt chạy rồi gọi tiếp. */
const onRun = (fn: (req: Req, res: Response, run: any) => Promise<unknown>) => wrap(async (req, res) => {
  const run = await ownRun(req.getSubject(), req.deviceId, String(req.params.runId));
  return fn(req, res, run);
});

/**
 * `/api/agent/*` (token thiết bị `fda_`, sprint 11):
 * - `POST /runs/claim` → nhận lượt chạy QUEUED cũ nhất của tôi (204 nếu không có / đã đủ số lượt song song).
 * - `GET /runs/:id/context`, `POST /runs/:id/start {sessionId}`, `POST /runs/:id/events {events:[{type,message,data}]}`,
 *   `POST /runs/:id/heartbeat` (trả trạng thái: thấy CANCELLED thì dừng), `POST /runs/:id/question {question}`,
 *   `POST /runs/:id/finish {summary, filesChanged, tests, turns, commitSha}`, `POST /runs/:id/fail {error}`,
 *   `POST /runs/:id/release {reason}`.
 */
export default function initAgentRoute(): express.Router {
  const router = express.Router();
  router.use(requireDevice);

  router.post("/runs/claim", wrap(async (req, res) => {
    const ctx = await claimNext(req.getSubject(), req.deviceId);
    if (!ctx) return void res.status(204).end();
    res.json({ success: true, data: ctx });
  }));
  router.get("/runs/:runId/context", onRun(async (_req, res, run) => res.json({ success: true, data: await context(run) })));
  router.post("/runs/:runId/start", onRun(async (req, res, run) => res.json({ success: true, data: await start(String(run._id), req.body?.sessionId ? String(req.body.sessionId) : null) })));
  router.post("/runs/:runId/events", onRun(async (req, res, run) => {
    await report(String(run._id), Array.isArray(req.body?.events) ? req.body.events : []);
    res.json({ success: true });
  }));
  router.post("/runs/:runId/heartbeat", onRun(async (_req, res, run) => res.json({ success: true, data: await heartbeat(String(run._id)) })));
  router.post("/runs/:runId/question", onRun(async (req, res, run) => {
    const q = String(req.body?.question ?? "").trim();
    if (!q) return void res.status(400).json({ success: false, code: "INVALID_BODY", message: "Cần question" });
    res.json({ success: true, data: await ask(String(run._id), q, req.body?.sessionId ?? null) });
  }));
  router.post("/runs/:runId/finish", onRun(async (req, res, run) => res.json({ success: true, data: await finish(String(run._id), req.body ?? {}) })));
  router.post("/runs/:runId/fail", onRun(async (req, res, run) => res.json({ success: true, data: await fail(String(run._id), String(req.body?.error ?? "Lỗi không rõ")) })));
  router.post("/runs/:runId/release", onRun(async (req, res, run) => res.json({ success: true, data: await release(String(run._id), String(req.body?.reason ?? "")) })));

  return router;
}
