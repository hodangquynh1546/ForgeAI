import express, { NextFunction, Request, Response } from "express";
import { requireAuthorizedUser } from "../../../middlewares/auth";
import { HttpRequest } from "../../../types";
import { canSeeProject, projectOfWorkProject, workProjectsOf } from "../domain/service";
import { latestSpecVersion, usecaseDiff } from "../domain/requirements";
import { createMissingStories, StoryError } from "../domain/stories";
import { bearerForUser, callWorkForProject, WorkProxyError } from "../domain/workProxy";
import { markClaudeActivity } from "../../../shared/projectActivity";
import { io } from "../../../socket";

const wrap = (fn: (req: HttpRequest, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
  fn(req as HttpRequest, res).catch(next);

/**
 * `/api/work/*`: những gì các màn hình Công việc trong ứng dụng chung cần từ Lõi.
 * - `GET /projects`: dự án của tôi kèm id dự án Công việc tương ứng (một lời gọi cho cả danh sách).
 * - `GET /projects/by-work-id/:workProjectId`: dự án Lõi của một dự án Công việc (404 nếu không có hoặc không được xem).
 */
export default function initWorkRoute(): express.Router {
  const router = express.Router();
  router.use(requireAuthorizedUser);

  router.get("/projects", wrap(async (req, res) => {
    res.json({ success: true, data: await workProjectsOf(req.getSubject()) });
  }));

  router.get("/projects/by-work-id/:workProjectId", wrap(async (req, res) => {
    const row = await projectOfWorkProject(req.getSubject(), String(req.params.workProjectId));
    if (!row) return void res.status(404).json({ success: false, code: "PROJECT_NOT_FOUND", message: "Không tìm thấy dự án" });
    res.json({ success: true, data: row });
  }));

  // Phiên bản đặc tả hiện hành (task mới ghi vào specVersion) — dùng khi tạo task/kế hoạch.
  router.get("/projects/:projectId/spec-version", wrap(async (req, res) => {
    const projectId = String(req.params.projectId);
    if (!(await canSeeProject(req.getSubject(), projectId))) return void res.status(404).json({ success: false, code: "PROJECT_NOT_FOUND" });
    res.json({ success: true, data: await latestSpecVersion(projectId) });
  }));

  // Khác biệt của một use case từ phiên bản `from` tới phiên bản hiện hành (cờ "Yêu cầu đã thay đổi" trên task).
  router.get("/projects/:projectId/usecases/:lineageId/diff", wrap(async (req, res) => {
    const projectId = String(req.params.projectId);
    if (!(await canSeeProject(req.getSubject(), projectId))) return void res.status(404).json({ success: false, code: "PROJECT_NOT_FOUND" });
    const from = String(req.query.from ?? "");
    if (!from) return void res.status(400).json({ success: false, code: "FROM_REQUIRED", message: "Cần ?from=<số phiên bản>" });
    const diff = await usecaseDiff(projectId, String(req.params.lineageId), from);
    if (!diff) return void res.status(404).json({ success: false, code: "USECASE_NOT_FOUND" });
    res.json({ success: true, data: diff });
  }));

  // Tạo USER_STORY cho mọi use case của phiên bản mới nhất chưa có task (không cần AI); body.usecaseIds để giới hạn.
  router.post("/projects/:projectId/usecase-stories", wrap(async (req, res) => {
    const projectId = String(req.params.projectId);
    if (!(await canSeeProject(req.getSubject(), projectId))) return void res.status(404).json({ success: false, code: "PROJECT_NOT_FOUND" });
    try {
      const ids = Array.isArray(req.body?.usecaseIds) ? req.body.usecaseIds.map(String) : undefined;
      // Token ssp_ (Claude qua MCP) không phải JWT: module Công việc không nhận, nên ký token Lõi ngắn hạn thay người gọi.
      const bearer = (req as any).viaAccessToken ? await bearerForUser(req.getSubject()) : String(req.headers.authorization ?? "");
      if ((req as any).viaAccessToken) markClaudeActivity(projectId);
      res.status(201).json({ success: true, data: await createMissingStories(req.getSubject(), bearer, projectId, ids) });
    } catch (e) {
      if (e instanceof StoryError || e instanceof WorkProxyError) return void res.status(e.status).json({ success: false, code: e.code, message: e.message });
      throw e;
    }
  }));

  /**
   * Gọi module Công việc thay người dùng trong phạm vi một dự án (sprint, công việc, thành viên): dùng cho Claude qua MCP.
   * Body `{method, path, body?}`; danh sách đường dẫn cho phép và kiểm tra "thuộc dự án" ở `work/domain/workProxy.ts`.
   */
  router.post("/projects/:projectId/call", wrap(async (req, res) => {
    const projectId = String(req.params.projectId);
    const method = String(req.body?.method ?? "GET").toUpperCase();
    try {
      const r = await callWorkForProject(req.getSubject(), projectId, method, String(req.body?.path ?? ""), req.body?.body);
      if (method !== "GET" && (req as any).viaAccessToken) {
        markClaudeActivity(projectId);
        io?.to(`project_${projectId}`).emit("spec_changed", { projectId, entity: "work", by: "claude", at: Date.now() });
      }
      res.status(r.status === 204 ? 200 : r.status).json({ success: true, data: r.body ?? null });
    } catch (e) {
      if (e instanceof WorkProxyError) return void res.status(e.status).json({ success: false, code: e.code, message: e.message });
      throw e;
    }
  }));

  return router;
}
