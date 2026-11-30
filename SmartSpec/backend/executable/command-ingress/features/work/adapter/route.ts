import express, { NextFunction, Request, Response } from "express";
import { requireAuthorizedUser } from "../../../middlewares/auth";
import { HttpRequest } from "../../../types";
import { projectOfWorkProject, workProjectsOf } from "../domain/service";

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

  return router;
}
