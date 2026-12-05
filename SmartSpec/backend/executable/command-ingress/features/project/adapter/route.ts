import { Router, Request, Response, NextFunction } from 'express';
import { ProjectController } from './controller'; // đường dẫn tới controller của bạn
import { requireAuthorizedUser, requireRole } from '../../../middlewares/auth';
import multer from 'multer';
import env from '../../../utils/env';

export default function initProjectRoute(controller: ProjectController) {

  const router = Router();
  // GET /myproject -> lấy danh sách project của user
  router.get('/myproject',
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) => controller.getMyProjects(req as any, res, next));

  // POST /projects -> tạo project mới với upload file
  router.post("/",
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) => controller.createProject(req as any, res, next));

  // POST /projects/demo -> dữ liệu mẫu cho e2e/smoke test. Đã bỏ khỏi giao diện (12/2026): chỉ bật khi DEV=true.
  if (env.DEV) router.post('/demo',
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) => controller.createDemoProject(req as any, res, next));

  // PUT /:projectId -> update project
  router.put('/:projectId',
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) => controller.updateProject(req as any, res, next));

  // DELETE /:projectId -> xóa project
  router.delete('/:projectId',
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) => controller.deleteProject(req as any, res, next));

  // POST /:projectId/restore -> restore project từ trash
  router.post('/:projectId/restore',
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) => controller.restoreProject(req as any, res, next));

  // GET /recent -> lấy 5 dự án gần đây
  router.get('/recent',
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) => controller.getRecentProjects(req as any, res, next));

  // GET /summary -> số liệu tóm tắt cho thẻ dự án ở trang chủ ({ [projectId]: {...} })
  router.get('/summary',
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) => controller.getProjectSummaries(req as any, res, next));

  // GET /shared -> lấy danh sách project đã được chia sẻ cho user
  router.get('/shared',
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) => controller.getSharedProjects(req as any, res, next));

  // GET /trashed -> lấy danh sách project đã xóa (trash)
  router.get('/trashed',
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) => controller.getDeleteProjects(req as any, res, next)
  );
  // GET /admin/all -> Lấy tất cả dự án (dành cho admin)
  router.get(
    '/admin/all',
    requireAuthorizedUser,
    requireRole('ADMIN'),
    (req: Request, res: Response, next: NextFunction) =>
      controller.getAllProjectsForAdmin(req as any, res, next)
  );
  // GET /:projectId -> lấy chi tiết project với version hiện tại 
  router.get('/:projectId',
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) => controller.getProjectDetail(req as any, res, next));

  router.get(
    "/versions/:versionId/status",
    requireAuthorizedUser,
    controller.getVersionStatus // Thêm phương thức này vào controller
  )

  // router.post('/:versionId/suggest-relations',
  //   requireAuthorizedUser, (req: Request, res: Response, next: NextFunction) => controller.suggestRelations(req as any, res, next));

  return router;
}
