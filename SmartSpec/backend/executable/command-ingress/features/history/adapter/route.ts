import { NextFunction, Request, Response, Router } from "express";
import mongoose from "mongoose";
import { requireAuthorizedUser } from "../../../middlewares/auth";
import { guardProjectResources } from "../../../middlewares/projectAccess";
import EntityRevision from "../../../../../internal/model/entity_revision";

/**
 * Lịch sử nội dung một use case / test case (`internal/hooks/revisions.ts` ghi). Chỉ đọc: khôi phục do giao diện gửi lại
 * nội dung cũ qua đúng API sửa/tạo sẵn có, nên vẫn đi qua bump bản nháp, khoá lạc quan, realtime, nhật ký.
 * GET /api/history/projects/:projectId/:entity/:lineageId  (entity = usecase | testcase; thành viên dự án đọc được)
 */
export default function initHistoryRoute(): Router {
  const router = Router();
  router.use(requireAuthorizedUser);
  guardProjectResources(router, ["projectId"]);

  router.get("/projects/:projectId/:entity/:lineageId", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { projectId, entity, lineageId } = req.params;
      if (!["usecase", "testcase"].includes(entity) || !mongoose.Types.ObjectId.isValid(projectId)) {
        return void res.status(400).json({ success: false, message: "Yêu cầu không hợp lệ" });
      }
      const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 50);
      const rows = await EntityRevision.find({ project_id: projectId, entity, lineage_id: String(lineageId) })
        .sort({ created_at: -1 })
        .limit(limit)
        .populate("by", "name email")
        .lean();
      res.json({
        success: true,
        data: rows.map((r: any) => ({
          id: String(r._id), action: r.action, at: r.created_at, versionId: r.version_id ? String(r.version_id) : null,
          by: r.by ? { id: String(r.by._id), name: r.by.name || r.by.email } : null, label: r.label, snapshot: r.snapshot,
        })),
      });
    } catch (e) {
      next(e);
    }
  });
  return router;
}
