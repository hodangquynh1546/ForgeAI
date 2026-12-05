import { Router, Request, Response, NextFunction } from 'express';
import { UsecaseController } from './controller'; // đường dẫn tới controller của bạn
import { requireAuthorizedUser } from '../../../middlewares/auth';
import { guardProjectResources } from '../../../middlewares/projectAccess';
import multer from 'multer';
import { usecaseImpact } from '../domain/impact';
import { specQuality } from '../domain/quality';
import { buildSrs } from '../domain/srs';

export default function initUsecaseRoute(controller: UsecaseController) {

  const router = Router();
  // Chỉ thành viên dự án được đọc; người xem không được thêm/sửa/xoá (trước đây route này không kiểm tra thành viên)
  router.use(requireAuthorizedUser);
  guardProjectResources(router, ['versionId']);
  // GET /myproject -> lấy danh sách project của user
  // Thêm vào file route.ts

  // GET /versions/:versionId/usecases -> Lấy danh sách usecases
  router.get(
    '/versions/:versionId/usecases',
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) => controller.getUsecasesByVersion(req as any, res, next)
  );

  // POST /versions/:versionId/usecases -> Thêm usecase mới
  router.post(
    '/versions/:versionId/usecases',
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) => controller.addUsecaseToVersion(req as any, res, next)
  );

  // GET /versions/:versionId/quality -> kiểm tra chất lượng đặc tả (không dùng AI)
  router.get('/versions/:versionId/quality', async (req: Request, res: Response) => {
    try {
      const data = await specQuality(req.params.versionId);
      if (!data) return void res.status(404).json({ success: false, message: 'Phiên bản không hợp lệ' });
      res.json({ success: true, data });
    } catch (e: any) {
      res.status(500).json({ success: false, message: e?.message ?? 'Lỗi' });
    }
  });

  // GET /versions/:versionId/srs -> tài liệu SRS (Markdown) để giao diện xuất DOCX/PDF
  router.get('/versions/:versionId/srs', async (req: Request, res: Response) => {
    try {
      const data = await buildSrs(req.params.versionId);
      if (!data) return void res.status(404).json({ success: false, message: 'Không tìm thấy phiên bản' });
      res.json({ success: true, data });
    } catch (e: any) {
      res.status(500).json({ success: false, message: e?.message ?? 'Lỗi' });
    }
  });

  // GET /versions/:versionId/usecases/:usecaseId/impact -> tác động khi sửa/xoá (test case, bảng, sơ đồ, task)
  router.get('/versions/:versionId/usecases/:usecaseId/impact', async (req: Request, res: Response) => {
    try {
      const data = await usecaseImpact(req.params.versionId, req.params.usecaseId);
      if (!data) return void res.status(404).json({ success: false, message: 'Không tìm thấy use case trong phiên bản này' });
      res.json({ success: true, data });
    } catch (e: any) {
      res.status(500).json({ success: false, message: e?.message ?? 'Lỗi' });
    }
  });

  // PUT /versions/:versionId/usecases/:usecaseId -> Cập nhật usecase
  router.put(
    '/versions/:versionId/usecases/:usecaseId',
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) => controller.updateUsecaseInVersion(req as any, res, next)
  );

  // DELETE /versions/:versionId/usecases/:usecaseId -> Xóa usecase
  router.delete(
    '/versions/:versionId/usecases/:usecaseId',
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) => controller.deleteUsecaseFromVersion(req as any, res, next)
  );

  // DELETE /versions/:versionId/usecases/:usecaseId -> Xóa usecase
  router.delete(
    '/versions/:versionId/conflicts/:conflictId',
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) => controller.deleteConflicts(req as any, res, next)
  );

  return router;
}
