import { NextFunction, Request, Response, Router } from "express";
import rateLimit from "express-rate-limit";
import { requireAuthorizedUser } from "../../../middlewares/auth";
import {
  addComment, CommentError, commentCounts, deleteComment, editComment, listComments, mentionCandidates,
} from "../domain/service";

/**
 * Bình luận use case / test case (features/comment/domain/service.ts tự kiểm tra thành viên dự án, kể cả người xem).
 *  GET    /api/comments/projects/:projectId/members                      gợi ý khi gõ @
 *  GET    /api/comments/projects/:projectId/:entity/counts               { lineageId: số bình luận }
 *  GET    /api/comments/projects/:projectId/:entity/:lineageId
 *  POST   /api/comments/projects/:projectId/:entity/:lineageId           { body, mentions?, targetId?, targetName? }
 *  PATCH  /api/comments/:id { body }      DELETE /api/comments/:id
 */
const me = (req: any) => String(req.getSubject?.() ?? "");

const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) => async (req: Request, res: Response, next: NextFunction) => {
  try {
    await fn(req, res);
  } catch (e) {
    if (e instanceof CommentError) return void res.status(e.status).json({ success: false, message: e.message });
    next(e);
  }
};

export default function initCommentRoute(): Router {
  const router = Router();
  router.use(requireAuthorizedUser);
  const writeLimit = rateLimit({
    windowMs: 60_000, limit: 30, standardHeaders: "draft-7", legacyHeaders: false,
    keyGenerator: (req) => me(req) || String(req.ip),
    message: { success: false, message: "Bạn bình luận quá nhanh, thử lại sau ít phút" },
  });

  router.get("/projects/:projectId/members", wrap(async (req, res) => {
    res.json({ success: true, data: await mentionCandidates(req.params.projectId, me(req)) });
  }));
  router.get("/projects/:projectId/:entity/counts", wrap(async (req, res) => {
    res.json({ success: true, data: await commentCounts(req.params.projectId, req.params.entity, me(req)) });
  }));
  router.get("/projects/:projectId/:entity/:lineageId", wrap(async (req, res) => {
    const { projectId, entity, lineageId } = req.params;
    res.json({ success: true, data: await listComments(projectId, entity, lineageId, me(req)) });
  }));
  router.post("/projects/:projectId/:entity/:lineageId", writeLimit, wrap(async (req, res) => {
    const { projectId, entity, lineageId } = req.params;
    res.status(201).json({ success: true, data: await addComment(projectId, entity, lineageId, me(req), req.body ?? {}) });
  }));
  router.patch("/:id", writeLimit, wrap(async (req, res) => {
    res.json({ success: true, data: await editComment(req.params.id, me(req), req.body?.body) });
  }));
  router.delete("/:id", wrap(async (req, res) => {
    await deleteComment(req.params.id, me(req));
    res.json({ success: true });
  }));
  return router;
}
