import express from "express";
import { UserController } from "./controller";
import { requireAuthorizedUser, requireInteractiveSession, requireRole } from "../../../middlewares/auth";
import User from "../../../../../internal/model/user";
import { projectQuotaOf } from "../../../shared/projectQuota";
import { emailOffOf, parseEmailOff } from "../../../shared/emailPrefs";

const THEMES = ["light", "dark", "system"];
const LANGS = ["vi", "en", "ja"];
const prefsOf = (u: any) => ({
  theme: THEMES.includes(u?.setting?.theme) ? u.setting.theme : "light",
  language: LANGS.includes(u?.setting?.language) ? u.setting.language : "vi",
  pinnedProjects: (u?.setting?.pinned_projects ?? []).map(String),
  emailOff: emailOffOf(u), // loại email không bắt buộc người dùng đã tắt (shared/emailPrefs.ts)
});
const MAX_PINS = 20;

const initUserRoute: (controller: UserController) => express.Router = (
  controller
) => {
  const router = express.Router();

   //for admin
  // Giới hạn dự án của chính tôi (trang chủ hiện "đang dùng x/y", chặn nút tạo khi đã đủ).
  router.get("/me/project-quota", requireAuthorizedUser, async (req: any, res) => {
    res.json({ success: true, data: await projectQuotaOf(String(req.getSubject())) });
  });
  // Cài đặt cá nhân: giao diện sáng/tối/theo hệ thống, ngôn ngữ (vi/en/ja). Lưu theo tài khoản (cả quản trị viên).
  router.get("/me/preferences", requireAuthorizedUser, async (req: any, res) => {
    const u: any = await User.findById(req.getSubject()).select("setting").lean();
    res.json({ success: true, data: prefsOf(u) });
  });
  router.put("/me/preferences", requireAuthorizedUser, async (req: any, res) => {
    const $set: any = {};
    if (req.body?.theme !== undefined) {
      if (!THEMES.includes(req.body.theme)) return void res.status(400).json({ success: false, message: "Giao diện phải là light, dark hoặc system" });
      $set["setting.theme"] = req.body.theme;
    }
    if (req.body?.language !== undefined) {
      if (!LANGS.includes(req.body.language)) return void res.status(400).json({ success: false, message: "Ngôn ngữ phải là vi, en hoặc ja" });
      $set["setting.language"] = req.body.language;
    }
    // Dự án ghim lên đầu trang chủ: danh sách mã dự án theo thứ tự ghim
    if (req.body?.pinnedProjects !== undefined) {
      const ids = req.body.pinnedProjects;
      if (!Array.isArray(ids) || ids.length > MAX_PINS || !ids.every((x: any) => typeof x === "string" && /^[a-f0-9]{24}$/i.test(x))) {
        return void res.status(400).json({ success: false, message: `Danh sách dự án ghim không hợp lệ (tối đa ${MAX_PINS} dự án)` });
      }
      $set["setting.pinned_projects"] = Array.from(new Set(ids));
    }
    if (req.body?.emailOff !== undefined) {
      const off = parseEmailOff(req.body.emailOff);
      if (!off) return void res.status(400).json({ success: false, message: "Danh sách loại email không hợp lệ" });
      $set["setting.email_off"] = off;
    }
    const u: any = await User.findByIdAndUpdate(req.getSubject(), { $set }, { new: true }).select("setting").lean();
    res.json({ success: true, data: prefsOf(u) });
  });

  router.route("/bulk-action").post(requireAuthorizedUser, requireRole("ADMIN"), controller.bulk.bind(controller));
  router.route("/:id/status").patch(requireAuthorizedUser, requireRole("ADMIN"), controller.setStatus.bind(controller));
  router
    .route("/update-profile")
    .patch(requireAuthorizedUser, controller.updateProfile.bind(controller));
  router
    .route("/upload-avatar")
    .post(requireAuthorizedUser, controller.uploadAvatar.bind(controller));
  router
    .route("/search")
    .post(
      requireAuthorizedUser,
      requireRole("ADMIN"),
      controller.searchUsersByNameAndEmail.bind(controller)
    );
  router
    .route("/filter")
    .post(
      requireAuthorizedUser,
      requireRole("ADMIN"),
      controller.filterUsers.bind(controller)
    );
  router.route("").post(requireAuthorizedUser, requireRole("ADMIN"), controller.createUser.bind(controller));
  router
    .route("")
    .get(
      requireAuthorizedUser,
      requireRole("ADMIN"),
      controller.getAllUsers.bind(controller)
    );
  router
    .route("/:id")
    .get(
      requireAuthorizedUser,
      requireRole("ADMIN"),
      controller.getUserById.bind(controller)
    );
  router
    .route("/:id")
    .patch(
      requireAuthorizedUser,
      requireRole("ADMIN"),
      controller.updateUserById.bind(controller)
    );
  router
    .route("/reset-password/:id")
    .put(
      requireAuthorizedUser,
      requireRole("ADMIN"),
      controller.resetPasswordById.bind(controller)
    );

  // Tự xoá tài khoản của mình (phải đặt trước "/:id"); token cá nhân (ssp_) không được dùng.
  router.route("/me").delete(requireAuthorizedUser, requireInteractiveSession, async (req: any, res) => {
    const r = await (controller as any).service.deleteOwnAccount(req.getSubject(), req.body?.password);
    if (r.ok) return void res.status(204).end();
    res.status(r.code === "WRONG_PASSWORD" || r.code === "ADMIN_ACCOUNT" ? 403 : r.code === "OWNS_PROJECTS" ? 409 : 404).json({ status: "Error", code: r.code, message: r.message });
  });

  router
    .route("/:id")
    .delete(
      requireAuthorizedUser,
      requireRole("ADMIN"),
      controller.deleteUserById.bind(controller)
    );

  //for user
  router
    .route("/change-email")
    .post(requireAuthorizedUser, controller.changeEmail.bind(controller));
  router
    .route("/change-password")
    .post(requireAuthorizedUser, controller.changePassword.bind(controller));

  return router;
};

export default initUserRoute;
