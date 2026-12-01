import express, { NextFunction, Request, Response } from "express";
import logger from "../../../../../lib/logger";
import { requireAuthorizedUser, requireInteractiveSession } from "../../../middlewares/auth";
import { HttpRequest } from "../../../types";
import env from "../../../utils/env";
import { canSeeProject } from "../../work/domain/service";
import { GithubError, verifyWebhookSignature } from "../domain/app";
import { completeSetup, GithubSetupError, installUrl, isProjectOwner, linkRepo, listRepos, repoStatus, unlinkRepo } from "../domain/service";
import { handleWebhook } from "../domain/webhook";

const wrap = (fn: (req: HttpRequest, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
  fn(req as HttpRequest, res).catch((e) => {
    if (e instanceof GithubSetupError) return void res.status(e.status).json({ success: false, code: e.code, message: e.message });
    if (e instanceof GithubError) return void res.status(502).json({ success: false, code: "GITHUB_ERROR", message: `GitHub: ${e.message}` });
    next(e);
  });

const member = async (req: HttpRequest, res: Response): Promise<string | null> => {
  const id = String(req.params.projectId);
  if (await canSeeProject(req.getSubject(), id)) return id;
  res.status(404).json({ success: false, code: "PROJECT_NOT_FOUND" });
  return null;
};
const owner = async (req: HttpRequest, res: Response): Promise<string | null> => {
  const id = await member(req, res);
  if (!id) return null;
  if (await isProjectOwner(req.getSubject(), id)) return id;
  res.status(403).json({ success: false, code: "NOT_OWNER", message: "Chỉ chủ dự án được đổi kết nối GitHub" });
  return null;
};

/**
 * `/api/github`:
 * - `GET /projects/:projectId` trạng thái (kho đã liên kết, các lần cài), `GET /projects/:projectId/install-url` (chủ dự án),
 *   `GET /setup` (GitHub chuyển về sau khi cài), `GET /projects/:projectId/repos`, `PUT|DELETE /projects/:projectId/repo`.
 * - `POST /webhook` (GitHub gọi, ký HMAC bằng GITHUB_WEBHOOK_SECRET).
 */
export default function initGithubRoute(): express.Router {
  const router = express.Router();

  router.post("/webhook", wrap(async (req, res) => {
    if (!env.GITHUB_WEBHOOK_SECRET) return void res.status(503).json({ success: false, code: "GITHUB_DISABLED" });
    if (!verifyWebhookSignature((req as any).rawBody, req.header("x-hub-signature-256"), env.GITHUB_WEBHOOK_SECRET)) {
      return void res.status(401).json({ success: false, code: "BAD_SIGNATURE" });
    }
    const event = String(req.header("x-github-event") ?? "");
    if (event === "ping") return void res.json({ success: true, pong: true });
    const r = await handleWebhook(event, String(req.header("x-github-delivery") ?? ""), req.body);
    logger.info(`[github] ${event}${req.body?.action ? `.${req.body.action}` : ""} → ${r.duplicate ? "trùng" : `${r.runs} lượt chạy`}`);
    res.status(202).json({ success: true, ...r });
  }));

  // GitHub chuyển trình duyệt về đây (không có header Authorization): danh tính nằm trong state đã ký.
  router.get("/setup", async (req, res) => {
    const web = env.CLIENT_URL.replace(/\/$/, "");
    try {
      const { projectId } = await completeSetup({ installationId: Number(req.query.installation_id), state: String(req.query.state ?? ""), code: req.query.code ? String(req.query.code) : undefined });
      res.redirect(`${web}/project/${projectId}/work/settings?github=installed`);
    } catch (e: any) {
      logger.warn(`[github] setup: ${e.message}`);
      res.redirect(`${web}/?github_error=${encodeURIComponent(e.code ?? "GITHUB_ERROR")}`);
    }
  });

  router.get("/projects/:projectId", requireAuthorizedUser, wrap(async (req, res) => {
    const id = await member(req, res);
    if (id) res.json({ success: true, data: await repoStatus(id) });
  }));
  router.get("/projects/:projectId/install-url", requireInteractiveSession, wrap(async (req, res) => {
    const id = await owner(req, res);
    if (id) res.json({ success: true, data: { url: installUrl(req.getSubject(), id) } });
  }));
  router.get("/projects/:projectId/repos", requireInteractiveSession, wrap(async (req, res) => {
    const id = await owner(req, res);
    if (id) res.json({ success: true, data: await listRepos(id) });
  }));
  router.put("/projects/:projectId/repo", requireInteractiveSession, wrap(async (req, res) => {
    const id = await owner(req, res);
    if (!id) return;
    if (!req.body?.fullName) return void res.status(400).json({ success: false, code: "INVALID_BODY", message: "Cần fullName (owner/name)" });
    res.json({ success: true, data: await linkRepo(req.getSubject(), id, String(req.body.fullName)) });
  }));
  router.delete("/projects/:projectId/repo", requireInteractiveSession, wrap(async (req, res) => {
    const id = await owner(req, res);
    if (!id) return;
    await unlinkRepo(id);
    res.status(204).end();
  }));

  return router;
}
