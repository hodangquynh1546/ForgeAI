import { Router } from "express";
import { TextController } from "./controller";
import { requireAuthorizedUser } from "../../../middlewares/auth";
import { guardProjectResources } from "../../../middlewares/projectAccess";

export default function initTextRoute(controller: TextController): Router {
  const router = Router();
  // chỉ thành viên dự án (không phải người xem) được thêm đầu vào cho phiên bản
  router.use(requireAuthorizedUser);
  guardProjectResources(router, ["project_id", "version_id"]);
  const handler = controller.createText.bind(controller);

  router.post(
    "/projects/:project_id/versions/:version_id/process",
    requireAuthorizedUser,
    handler
  );
  router.post("/process", requireAuthorizedUser, handler);

  return router;
}

