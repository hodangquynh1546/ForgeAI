import express, { NextFunction, Request, Response } from "express";
import { RunError } from "../../ai_runs/domain/service";
import { requireDevice } from "../../devices/adapter/route";
import { afterPush } from "../../ai_runs/domain/lifecycle";
import { addTaskComment, myRuns, myTasks, MyTasksError, RunAction, runAction, runMyTask, runView, setMyTaskStatus, taskDetail } from "../domain/myTasks";
import { pushToken } from "../../github/domain/pr";
import { ask, claimNext, context, fail, finish, heartbeat, ownRun, release, report, start } from "../domain/service";

type Req = Request & { getSubject(): string; deviceId: string };
const wrap = (fn: (req: Req, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
  fn(req as Req, res).catch((e) => {
    if (e instanceof RunError || e instanceof MyTasksError) return void res.status(e.status).json({ success: false, code: e.code, message: e.message });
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
 * - Sprint 12: `POST /runs/:id/git-token` → token đẩy nhánh (một kho, contents:write, 1 giờ; chỉ khi PUSHING, nhánh `ai/…`),
 *   `POST /runs/:id/pushed {headSha}` → Lõi mở/cập nhật PR, gửi kết quả về task → PR_OPEN.
 * - "Việc của tôi" (khung trong VS Code): `GET /my-tasks` (việc chưa xong được giao cho tôi, gom theo dự án),
 *   `PUT /my-tasks/:issueId/status {status}`, `POST /my-tasks/:issueId/run {projectId, instructions?, budgetUsd?}` (giao cho AI).
 * - Khung ForgeAI (webview): `GET /my-tasks/:issueId?projectId=` (chi tiết + bình luận + các lượt chạy của task),
 *   `POST /my-tasks/:issueId/comments {projectId, body}`, `GET /my-runs` (lượt chạy gần đây của tôi),
 *   `GET /my-runs/:runId` (chi tiết + dòng thời gian), `POST /my-runs/:runId/{cancel|answer|retry|follow-up} {text?}`.
 *   Quyền như trên web: thành viên dự án của lượt chạy (khác `/runs/*` chỉ dành cho thiết bị đã nhận lượt chạy).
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

  router.post("/runs/:runId/git-token", onRun(async (_req, res, run) => {
    if (run.status !== "PUSHING") return void res.status(409).json({ success: false, code: "NOT_PUSHING", message: "Chỉ cấp token khi lượt chạy đang đẩy nhánh" });
    if (!String(run.branch).startsWith("ai/") || run.branch === run.repo.base_branch) return void res.status(409).json({ success: false, code: "BRANCH_NOT_ALLOWED" });
    try {
      res.json({ success: true, data: { ...(await pushToken(run)), branch: run.branch } });
    } catch (e: any) {
      res.status(e.status ?? 502).json({ success: false, code: "GITHUB_ERROR", message: e.message });
    }
  }));
  router.get("/my-tasks", wrap(async (req, res) => {
    res.json({ success: true, data: await myTasks(req.getSubject(), req.deviceId) });
  }));
  router.put("/my-tasks/:issueId/status", wrap(async (req, res) => {
    await setMyTaskStatus(req.getSubject(), req.deviceId, String(req.params.issueId), String(req.body?.status ?? ""));
    res.status(204).end();
  }));
  router.post("/my-tasks/:issueId/run", wrap(async (req, res) => {
    const projectId = String(req.body?.projectId ?? "");
    if (!/^[a-f\d]{24}$/i.test(projectId)) return void res.status(400).json({ success: false, code: "INVALID_BODY", message: "Cần projectId" });
    const instructions = req.body?.instructions ? String(req.body.instructions).slice(0, 20000) : undefined;
    const budget = Number(req.body?.budgetUsd);
    const budgetUsd = Number.isFinite(budget) && budget > 0 ? Math.min(budget, 100) : null;
    res.status(201).json({ success: true, data: await runMyTask(req.getSubject(), req.deviceId, projectId, String(req.params.issueId), instructions, budgetUsd) });
  }));
  const projectIdOf = (v: unknown) => {
    const id = String(v ?? "");
    if (!/^[a-f\d]{24}$/i.test(id)) throw new MyTasksError(400, "INVALID_BODY", "Cần projectId");
    return id;
  };
  router.get("/my-tasks/:issueId", wrap(async (req, res) => {
    res.json({ success: true, data: await taskDetail(req.getSubject(), req.deviceId, projectIdOf(req.query.projectId), String(req.params.issueId)) });
  }));
  router.post("/my-tasks/:issueId/comments", wrap(async (req, res) => {
    res.status(201).json({ success: true, data: await addTaskComment(req.getSubject(), req.deviceId, projectIdOf(req.body?.projectId), String(req.params.issueId), String(req.body?.body ?? "")) });
  }));
  router.get("/my-runs", wrap(async (req, res) => {
    res.json({ success: true, data: await myRuns(req.getSubject(), Number(req.query.limit) || 20) });
  }));
  router.get("/my-runs/:runId", wrap(async (req, res) => {
    res.json({ success: true, data: await runView(req.getSubject(), String(req.params.runId)) });
  }));
  router.post("/my-runs/:runId/:action(cancel|answer|retry|follow-up)", wrap(async (req, res) => {
    res.json({ success: true, data: await runAction(req.getSubject(), String(req.params.runId), req.params.action as RunAction, req.body?.text) });
  }));
  router.post("/runs/:runId/pushed", onRun(async (req, res, run) => {
    res.json({ success: true, data: await afterPush(String(run._id), req.body?.headSha ? String(req.body.headSha) : null) });
  }));

  return router;
}
