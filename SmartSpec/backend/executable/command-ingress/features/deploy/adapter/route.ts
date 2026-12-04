import cors from "cors";
import express, { NextFunction, Request, Response } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import Project from "../../../../../internal/model/project";
import { requireAuthorizedUser } from "../../../middlewares/auth";
import { HttpRequest } from "../../../types";
import { onWorkflowRun } from "../../github/domain/webhook";
import { isProjectOwner } from "../../github/domain/service";
import { canSeeProject } from "../../work/domain/service";
import { workflowTemplate } from "../domain/logic";
import {
  createBugForError, createRelease, deleteRelease, DeployFailure, ingestErrors, listDeployments, listErrors, listReleases, listSprints,
  onWorkflowRun as deploymentFromRun, publicUrl, publishRelease, refreshRelease, reportDeploymentUpdate, reportExternalDeployment,
  requestDeployment, rotateKey, setErrorStatus, settingsOf, updateRelease, updateSettings,
} from "../domain/service";

const wrap = (fn: (req: HttpRequest, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
  fn(req as HttpRequest, res).catch((e) => {
    if (e instanceof DeployFailure) return void res.status(e.status).json({ success: false, code: e.code, message: e.message });
    next(e);
  });

type Level = "member" | "editor" | "owner";

/** Thành viên đọc; chủ + biên tập viên tạo/phát hành/deploy; chỉ chủ đổi cấu hình và khoá dự án. */
async function allowed(userId: string, projectId: string, level: Level): Promise<boolean> {
  if (!(await canSeeProject(userId, projectId))) return false;
  if (level === "member") return true;
  if (await isProjectOwner(userId, projectId)) return true;
  if (level === "owner") return false;
  const p: any = await Project.findById(projectId).select("members").lean();
  return (p?.members ?? []).some((m: any) => String(m.user_id) === userId && m.status === "accepted" && m.role === "editor");
}

const guard = (level: Level, fn: (req: HttpRequest, res: Response, projectId: string) => Promise<unknown>) =>
  wrap(async (req, res) => {
    const projectId = String(req.params.projectId);
    if (!(await allowed(req.getSubject(), projectId, level))) {
      return void res.status(level === "member" ? 404 : 403).json({ success: false, code: level === "member" ? "PROJECT_NOT_FOUND" : "FORBIDDEN", message: level === "member" ? "Không tìm thấy dự án" : "Bạn không có quyền với thao tác này" });
    }
    await fn(req, res, projectId);
  });

const bearer = (req: HttpRequest) => String(req.headers.authorization ?? "");
const ok = (res: Response, data: unknown, status = 200) => res.status(status).json({ success: true, data });

/**
 * Bản đã deploy và CI gọi bằng khoá dự án (`X-ForgeAI-Key`, hoặc `?key=` cho sendBeacon): CORS mở cho mọi origin,
 * không cookie, giới hạn tần suất. Gắn TRƯỚC cors chung của app.
 */
export function initDeployIngestRoute(): express.Router {
  const router = express.Router();
  router.use(cors({ origin: "*", credentials: false, allowedHeaders: ["Content-Type", "X-ForgeAI-Key"], methods: ["POST", "OPTIONS"] }));
  router.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: "draft-7", legacyHeaders: false, keyGenerator: (req) => {
    // theo khoá dự án nếu có; không thì theo IP, gộp IPv6 theo dải /56 để không lách giới hạn bằng cách đổi địa chỉ
    const key = req.headers["x-forgeai-key"] ?? req.query.key;
    return key ? `key:${String(key)}` : ipKeyGenerator(req.ip ?? "");
  } }));
  const key = (req: Request) => req.headers["x-forgeai-key"] ?? req.query.key;
  // sendBeacon gửi text/plain
  router.use(express.text({ type: "text/plain", limit: "256kb" }));
  const json = (req: Request) => (typeof req.body === "string" ? (() => { try { return JSON.parse(req.body); } catch { return {}; } })() : req.body ?? {});

  router.post("/errors", wrap(async (req, res) => ok(res, await ingestErrors(key(req), json(req)), 202)));
  router.post("/deployments", wrap(async (req, res) => ok(res, await reportExternalDeployment(key(req), json(req)), 201)));
  router.post("/deployments/:id", wrap(async (req, res) => ok(res, await reportDeploymentUpdate(key(req), String(req.params.id), json(req)))));
  return router;
}

export default function initDeployRoute(): express.Router {
  onWorkflowRun(deploymentFromRun);
  const router = express.Router();
  router.use(requireAuthorizedUser);

  // cấu hình + khoá dự án (khoá chỉ chủ dự án thấy)
  router.get("/projects/:projectId/settings", guard("member", async (req, res, id) => {
    const s: any = await settingsOf(id);
    const owner = await isProjectOwner(req.getSubject(), id);
    ok(res, { ...s, ingest_key: owner ? s.ingest_key : null, ingestUrl: `${publicUrl()}/api/deploy/ingest`, workflowTemplate: workflowTemplate(publicUrl()) });
  }));
  router.put("/projects/:projectId/settings", guard("owner", async (req, res, id) => ok(res, await updateSettings(id, req.body ?? {}))));
  router.post("/projects/:projectId/settings/rotate-key", guard("owner", async (_req, res, id) => ok(res, await rotateKey(id))));

  // phát hành
  router.get("/projects/:projectId/sprints", guard("member", async (req, res, id) => ok(res, await listSprints(req.getSubject(), bearer(req), id))));
  router.get("/projects/:projectId/releases", guard("member", async (_req, res, id) => ok(res, await listReleases(id))));
  router.post("/projects/:projectId/releases", guard("editor", async (req, res, id) => ok(res, await createRelease(req.getSubject(), bearer(req), id, req.body ?? {}), 201)));
  router.put("/projects/:projectId/releases/:releaseId", guard("editor", async (req, res, id) => ok(res, await updateRelease(id, String(req.params.releaseId), req.body ?? {}))));
  router.post("/projects/:projectId/releases/:releaseId/refresh", guard("editor", async (req, res, id) => ok(res, await refreshRelease(req.getSubject(), bearer(req), id, String(req.params.releaseId)))));
  router.post("/projects/:projectId/releases/:releaseId/publish", guard("editor", async (req, res, id) => ok(res, await publishRelease(req.getSubject(), id, String(req.params.releaseId)))));
  router.delete("/projects/:projectId/releases/:releaseId", guard("editor", async (_req, res, id) => { await deleteRelease(id, String(_req.params.releaseId)); res.status(204).end(); }));

  // deploy
  router.get("/projects/:projectId/deployments", guard("member", async (_req, res, id) => ok(res, await listDeployments(id))));
  router.post("/projects/:projectId/deployments", guard("editor", async (req, res, id) => ok(res, await requestDeployment(req.getSubject(), id, req.body ?? {}), 201)));

  // lỗi từ bản deploy
  router.get("/projects/:projectId/errors", guard("member", async (req, res, id) => ok(res, await listErrors(id, String(req.query.status ?? "")))));
  router.put("/projects/:projectId/errors/:errorId/status", guard("editor", async (req, res, id) => ok(res, await setErrorStatus(id, String(req.params.errorId), req.body?.status))));
  router.post("/projects/:projectId/errors/:errorId/bug", guard("editor", async (req, res, id) => ok(res, await createBugForError(id, String(req.params.errorId), { userId: req.getSubject(), bearer: bearer(req) }), 201)));
  return router;
}
