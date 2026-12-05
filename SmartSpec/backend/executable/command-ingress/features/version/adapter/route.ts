// file: route.ts
import { Router, Request, Response, NextFunction } from "express";
import { VersionController } from "./controller";
import { requireAuthorizedUser } from "../../../middlewares/auth";
import { guardProjectResources } from "../../../middlewares/projectAccess";
import { compareVersions } from "../domain/compare";

export default function initVersionRoute(controller: VersionController) {
  const router = Router();
  // Mọi route đều yêu cầu đăng nhập + kiểm tra quyền theo project của tài nguyên
  router.use(requireAuthorizedUser);
  guardProjectResources(router, ["projectId", "versionId"]);

  // ✅ Version Management
  router.get(
    "/project/:projectId",
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) =>
      controller.getVersionsByProject(req as any, res, next)
  );

  router.patch(
    "/projects/:projectId/current-version/:versionId",
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) =>
      controller.setCurrentVersion(req as any, res, next)
  );

  router.delete(
    "/:versionId",
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) =>
      controller.deleteVersion(req as any, res, next)
  );

  // ✅ Preview & Approval Workflow
  router.post(
    "/:versionId/preview",
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) =>
      controller.createOrUpdatePreview(req as any, res, next)
  );

  router.get(
    "/:versionId/preview",
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) =>
      controller.getPreview(req as any, res, next)
  );

  router.post(
    "/:versionId/approve",
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) =>
      controller.approve(req as any, res, next)
  );

  // ✅ THÊM API ROLLBACK - QUAN TRỌNG
  router.post(
    "/:versionId/rollback",
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) =>
      controller.rollbackVersion(req as any, res, next)
  );

  // So sánh với phiên bản khác cùng dự án: GET /:versionId/compare/:otherId (versionId = bản mới, otherId = bản cũ)
  router.get("/:versionId/compare/:otherId", async (req: Request, res: Response) => {
    try {
      const data = await compareVersions(req.params.otherId, req.params.versionId);
      if (!data) return void res.status(404).json({ success: false, message: "Không tìm thấy hai phiên bản cùng dự án để so sánh" });
      res.json({ success: true, data });
    } catch (e: any) {
      res.status(500).json({ success: false, message: e?.message ?? "Lỗi" });
    }
  });

  // ✅ Version Actions
  router.post(
    "/:versionId/bump",
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) =>
      controller.bumpVersion(req as any, res, next)
  );

  router.post(
    "/:versionId/change/:changeId/revert",
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) =>
      controller.revertChangeController(req as any, res, next)
  );

  // ✅ Version Flags
  router.patch(
    "/:versionId/editing",
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) =>
      controller.markEditingController(req as any, res, next)
  );

  router.patch(
    "/:versionId/locked",
    requireAuthorizedUser,
    (req: Request, res: Response, next: NextFunction) =>
      controller.markLockedController(req as any, res, next)
  );

  return router;
}