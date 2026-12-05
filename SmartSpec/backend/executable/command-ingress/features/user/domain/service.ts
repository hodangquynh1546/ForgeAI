import { syncAvatarToWork } from "../../core/avatarSync";
import { assertPasswordPolicy } from "../../auth/domain/password";
import { temporaryPassword } from "../../auth/domain/coreToken";
import { revokeEverywhere } from "../../core/sessions";
import env from "../../../utils/env";
import { workhubIdentity } from "../../auth/domain/identity";
import { workhubSyncService } from "../../workhub/domain/service";
import logger from "../../../../../lib/logger";
import { v4 as uuidv4 } from "uuid";
import path from "path";
import fs from "fs";
import {
  UserResponse,
  UserService,
  ExchangeTokenResult,
  ExchangeTokenRequest,
} from "../types";
import User from "../../../../../internal/model/user";
import Session from "../../../../../internal/model/session";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import { generateJwt, generateJwtOTP } from "../../../services/jwtService";
import mailService from "../../../services/sendMail.service";

function escapeHtml(v: string): string {
  return String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}

const ADMIN_LOCKED = "Tài khoản quản trị là duy nhất của hệ thống: không khoá, đổi quyền, đặt lại mật khẩu hay xoá được";

export class UserServiceImpl implements UserService {
  async getAllUsers(): Promise<UserResponse[]> {
    // Tài khoản quản trị là duy nhất và không nằm trong danh sách người dùng (không sửa/khoá/xoá được từ trang quản trị)
    const users = await User.find({ system_role: { $ne: "ADMIN" } }).sort({ created_at: -1 });
    const Project = (await import("../../../../../internal/model/project")).default;
    const owned = new Map<string, number>(
      (await Project.aggregate([{ $match: { "status.is_trashed": { $ne: true } } }, { $group: { _id: "$owner_id", n: { $sum: 1 } } }]))
        .map((r: any) => [String(r._id), r.n]),
    );
    return users.map((user) => ({
      id: user.id,
      email: user.email,
      avatar_url: user.avatar_url,
      name: user.name,
      dob: user.dob,
      system_role: user.system_role,
      status: user.status,
      gender: user.gender,
      isTwoFactorEnabled: user.isTwoFactorEnabled,
      email_verified: user.email_verified,
      must_change_password: user.must_change_password,
      provider: user.provider,
      created_at: user.created_at,
      owned_projects: owned.get(String(user._id)) ?? 0,
    })) as UserResponse[];
  }

  async getUserById(id: string): Promise<UserResponse> {
    const user = await User.findOne({ _id: id, system_role: { $ne: "ADMIN" } });
    if (!user) {
      throw new Error("User not found");
    }
    return {
      id: user.id,
      email: user.email,
      avatar_url: user.avatar_url,
      name: user.name,
      dob: user.dob,
      system_role: user.system_role,
      status: user.status,
      gender: user.gender,
      isTwoFactorEnabled: user.isTwoFactorEnabled,
    };
  }

  async getme(token: string): Promise<any> {
    throw new Error("Method not implemented.");
  }
  async changePassword(
    userId: string,
    body: { oldPassword: string; newPassword: string }
  ): Promise<string> {
    const user = await User.findOne({ _id: userId });
    if (!user) {
      throw new Error("User not found");
    }
    if (body.oldPassword === body.newPassword) {
      throw new Error("New password must be different from old password");
    }

    const isMatch = await bcrypt.compare(body.oldPassword, user.password);
    if (!isMatch) {
      throw new Error("Old password is incorrect");
    }

    assertPasswordPolicy(body.newPassword);
    const hashedPassword = await bcrypt.hash(body.newPassword, 10);
    user.password = hashedPassword;
    user.password_changed_at = new Date();
    await user.save();
    await workhubIdentity.setPassword(user.email, body.newPassword);
    return "Password changed successfully";
  }
  async updateProfile(
    userId: string,
    body: {
      name?: string;
      isTwoFactorEnabled?: boolean;
      newDob?: Date;
      gender?: string;
      avatar_url?: string;
      status?: string;
      selectedModel?: string; // ✅ MỚI: Model LLM được user chọn
    },
    asAdmin = false
  ): Promise<UserResponse> {
    const user = await User.findOne({ _id: userId });
    if (!user) {
      throw new Error("User not found");
    }
    if (body.name) {
      user.name = body.name;
    }
    if (body.newDob) {
      user.dob = body.newDob;
    }
    if (body.gender) {
      user.gender = body.gender;
    }
    if (body.avatar_url) {
      user.avatar_url = body.avatar_url;
    }
    // chỉ quản trị viên được khoá/mở tài khoản; người dùng không tự đổi trạng thái của mình qua hồ sơ
    let statusChange: "lock" | "unlock" | null = null;
    if (asAdmin && (body.status === "ACTIVE" || body.status === "INACTIVE") && body.status !== user.status) {
      user.status = body.status;
      statusChange = body.status === "INACTIVE" ? "lock" : "unlock";
    }
    // ✅ MỚI: Cập nhật selectedModel trong setting
    if (body.selectedModel !== undefined) {
      if (!user.setting) {
        user.setting = { language: "vi", theme: "light", selectedModel: null };
      }
      (user.setting as any).selectedModel = body.selectedModel || null;
      logger.info(`✅ [updateProfile] Updated selectedModel for user ${userId}: ${body.selectedModel || 'null'}`);
    }

    await user.save();
    if (statusChange) await revokeEverywhere(String(user._id), statusChange);

    return {
      id: user.id,
      email: user.email,
      avatar_url: user.avatar_url,
      name: user.name,
      dob: user.dob,
      system_role: user.system_role,
      status: user.status,
      gender: user.gender,
      isTwoFactorEnabled: user.isTwoFactorEnabled,
    };
  }
  /**
   * Admin đặt lại mật khẩu: sinh mật khẩu tạm, bắt đổi ở lần đăng nhập tới, đăng xuất mọi phiên của người đó, gửi email
   * (khi bật mail). Mật khẩu tạm trả về cho Admin đúng một lần, để chuyển tay khi không có email.
   */
  async resetPasswordById(id: string): Promise<{ message: string; temporaryPassword: string; emailed: boolean }> {
    const user = await User.findOne({ _id: id, system_role: { $ne: "ADMIN" } });
    if (!user) {
      throw new Error("User not found");
    }
    const newPassword = temporaryPassword();
    user.password = await bcrypt.hash(newPassword, 10);
    user.password_changed_at = new Date();
    user.must_change_password = true;
    await user.save();
    await revokeEverywhere(String(user._id), "sessions"); // Web, VS Code và module Công việc đăng xuất ngay
    await workhubIdentity.setPassword(user.email, newPassword).catch(() => undefined);
    const emailed = await this.sendCredentials(user.email, user.name ?? "", newPassword, "reset");
    return { message: "Đã đặt lại mật khẩu; người dùng phải đổi ở lần đăng nhập tới.", temporaryPassword: newPassword, emailed };
  }

  /**
   * Admin cấp tài khoản (không cần xác thực email: Admin bảo đảm địa chỉ). Không gửi mật khẩu thì server sinh mật khẩu tạm.
   * Mặc định bắt đổi mật khẩu ở lần đăng nhập đầu (`requirePasswordChange`), gửi email thông tin đăng nhập (`sendWelcomeEmail`).
   */
  async createUserByAdmin(input: { email: string; password?: string; name?: string; system_role?: string; requirePasswordChange?: boolean; sendWelcomeEmail?: boolean }): Promise<UserResponse & { temporaryPassword?: string; emailed: boolean }> {
    const email = String(input.email ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Invalid email address");
    const generated = !input.password;
    const password = generated ? temporaryPassword() : String(input.password);
    assertPasswordPolicy(password);
    if (await User.findOne({ email })) throw new Error("Email is already in use");
    const user = await new User({
      email, password: await bcrypt.hash(password, 10), name: input.name?.trim() || email.split("@")[0],
      system_role: "PARTICIPANT", // hệ thống chỉ có một quản trị viên: tài khoản cấp mới luôn là người dùng
      email_verified: true, password_changed_at: new Date(),
      must_change_password: input.requirePasswordChange !== false,
    }).save();
    // Email này có thể từng có tài khoản (bị xoá → module Công việc đã khoá bản WorkHub): mở khoá và đặt mật khẩu mới ở
    // WorkHub để lần đăng nhập đầu liên kết được ngay (best effort, không làm hỏng việc cấp tài khoản).
    await revokeEverywhere(String(user._id), "unlock").catch(() => undefined);
    await workhubIdentity.setPassword(email, password).catch(() => undefined);
    const emailed = input.sendWelcomeEmail === false ? false : await this.sendCredentials(email, user.name ?? "", password, "welcome");
    return {
      id: user.id, email: user.email, avatar_url: user.avatar_url, name: user.name, dob: user.dob, system_role: user.system_role, status: user.status, gender: user.gender, isTwoFactorEnabled: user.isTwoFactorEnabled,
      ...(generated ? { temporaryPassword: password } : {}), emailed,
    } as UserResponse & { temporaryPassword?: string; emailed: boolean };
  }

  /** Email thông tin đăng nhập (best effort: lỗi mail không làm hỏng việc cấp tài khoản). */
  private async sendCredentials(email: string, name: string, password: string, kind: "welcome" | "reset"): Promise<boolean> {
    const link = `${env.CLIENT_URL}/login`;
    const subject = kind === "welcome" ? "Tài khoản ForgeAI của bạn" : "Mật khẩu ForgeAI đã được đặt lại";
    const intro = kind === "welcome" ? "Quản trị viên đã tạo tài khoản ForgeAI cho bạn." : "Quản trị viên đã đặt lại mật khẩu ForgeAI của bạn.";
    const html = `<p>Xin chào ${escapeHtml(name)},</p><p>${intro}</p><p>Email: <b>${escapeHtml(email)}</b><br>Mật khẩu tạm: <b>${escapeHtml(password)}</b></p>`
      + `<p>Đăng nhập tại <a href="${link}">${link}</a>; bạn sẽ được yêu cầu đổi mật khẩu ngay.</p>`;
    try {
      return !!(await mailService.sendEmail({ emailFrom: mailService.from(), emailTo: email, emailSubject: subject, emailText: html }));
    } catch (e) {
      logger.warn(`Could not send credentials to ${email}: ${(e as Error).message}`);
      return false;
    }
  }

  async setUserStatus(actorId: string, id: string, active: boolean): Promise<string> {
    if (!active && actorId === id) throw { status: 409, message: "Không thể tự khoá tài khoản của mình" };
    const user = await User.findOne({ _id: id });
    if (!user) throw { status: 404, message: "Không tìm thấy người dùng" };
    if (user.system_role === "ADMIN") throw { status: 403, message: ADMIN_LOCKED };
    user.status = active ? "ACTIVE" : "INACTIVE";
    await user.save();
    // khoá: xoá mọi phiên, ngắt socket, module Công việc thu hồi token/tích hợp; mở khoá: module Công việc mở lại
    await revokeEverywhere(String(user._id), active ? "unlock" : "lock");
    return active ? "User activated" : "User deactivated";
  }

  async bulkAction(actorId: string, ids: string[], action: "activate" | "deactivate" | "delete"): Promise<{ done: number; skipped: number }> {
    let done = 0, skipped = 0;
    for (const id of ids) {
      if (id === actorId && action !== "activate") { skipped++; continue; } // never lock out or delete yourself
      try {
        if (action === "delete") await this.deleteUserById(id, actorId);
        else await this.setUserStatus(actorId, id, action === "activate");
        done++;
      } catch { skipped++; }
    }
    return { done, skipped };
  }

  /** Admin đổi vai trò hệ thống. Không tự hạ quyền mình, không bỏ quản trị viên cuối cùng; người đó đăng nhập lại để nhận vai trò mới. */
  async setUserRole(_actorId: string, id: string, role: string): Promise<string> {
    if (role !== "ADMIN" && role !== "PARTICIPANT") throw { status: 400, message: "Vai trò không hợp lệ" };
    // Chỉ có một quản trị viên: không cấp thêm quyền quản trị, không hạ quyền tài khoản quản trị
    if (role === "ADMIN") throw { status: 403, message: "Hệ thống chỉ có một tài khoản quản trị, không cấp thêm quyền quản trị được" };
    const user = await User.findOne({ _id: id });
    if (!user) throw { status: 404, message: "Không tìm thấy người dùng" };
    if (user.system_role === "ADMIN") throw { status: 403, message: ADMIN_LOCKED };
    if (user.system_role === role) return "Không đổi";
    user.system_role = role as any;
    await user.save();
    await revokeEverywhere(String(user._id), "sessions");
    return role === "ADMIN" ? "Đã cấp quyền quản trị" : "Đã bỏ quyền quản trị";
  }

  async deleteUserById(id: string, actorId?: string): Promise<string> {
    const user = await User.findOne({ _id: id });
    if (!user) {
      throw { status: 404, message: "Không tìm thấy người dùng" };
    }
    if (actorId && actorId === id) throw { status: 409, message: "Không thể tự xoá tài khoản của mình ở trang quản trị" };
    if (user.system_role === "ADMIN") throw { status: 403, message: ADMIN_LOCKED };
    const Project = (await import("../../../../../internal/model/project")).default;
    const owned = await Project.countDocuments({ owner_id: user._id, "status.is_trashed": { $ne: true } });
    if (owned > 0) throw { status: 409, message: `Người này còn là chủ ${owned} dự án. Hãy xoá hoặc chuyển quyền sở hữu dự án trước.` };

    await revokeEverywhere(id, "lock"); // trước khi xoá: cần email để module Công việc khoá tài khoản tương ứng
    await Project.updateMany({ "members.user_id": user._id }, { $pull: { members: { user_id: user._id } } });
    await User.deleteOne({ _id: id });
    await (await import("../../ai_gateway/domain/userPolicy")).deletePolicy(id);
    await (await import("../../support/domain/service")).deleteSupportData(id);
    await (await import("../../comment/domain/service")).deleteCommentsByUser(id);

    return "User deleted successfully";
  }

  /**
   * The person deletes their own account (needs the password). Refused while they still own a project (transfer or
   * delete it first, like WorkHub's workspaces). Memberships, sessions, tokens and the WorkHub link go; the row is deleted.
   */
  async deleteOwnAccount(userId: string, password: string): Promise<{ ok: boolean; code?: string; message?: string }> {
    const user = await User.findById(userId);
    if (!user) return { ok: false, code: "NOT_FOUND", message: "Không tìm thấy tài khoản" };
    if (user.system_role === "ADMIN") return { ok: false, code: "ADMIN_ACCOUNT", message: "Tài khoản quản trị là duy nhất của hệ thống và không xoá được" };
    if (!user.password || !(await bcrypt.compare(String(password ?? ""), user.password))) {
      return { ok: false, code: "WRONG_PASSWORD", message: "Mật khẩu không đúng" };
    }
    const Project = (await import("../../../../../internal/model/project")).default;
    const AccessToken = (await import("../../../../../internal/model/access_token")).default;
    const owned = await Project.countDocuments({ owner_id: user._id, "status.is_trashed": { $ne: true } });
    if (owned > 0) {
      return { ok: false, code: "OWNS_PROJECTS", message: `Bạn còn là chủ ${owned} dự án. Hãy xoá dự án hoặc chuyển quyền sở hữu trước.` };
    }
    await Project.updateMany({ "members.user_id": user._id }, { $pull: { members: { user_id: user._id } } });
    await revokeEverywhere(String(user._id), "lock");
    await AccessToken.deleteMany({ user_id: user._id });
    await workhubSyncService.unlinkUser(String(user._id)).catch(() => undefined);
    await User.deleteOne({ _id: user._id });
    await (await import("../../ai_gateway/domain/userPolicy")).deletePolicy(String(user._id));
    await (await import("../../support/domain/service")).deleteSupportData(String(user._id));
    await (await import("../../comment/domain/service")).deleteCommentsByUser(String(user._id));
    return { ok: true };
  }

  async searchUsersByNameOrEmail(content: string): Promise<UserResponse[]> {
    const regex = new RegExp(String(content ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"); // tìm theo chữ, không phải biểu thức chính quy
    const users = await User.find({
      system_role: { $ne: "ADMIN" },
      $or: [{ name: { $regex: regex } }, { email: { $regex: regex } }],
    });

    return users.map((user) => ({
      id: user.id,
      email: user.email,
      avatar_url: user.avatar_url,
      name: user.name,
      dob: user.dob,
      system_role: user.system_role,
      status: user.status,
      gender: user.gender,
      isTwoFactorEnabled: user.isTwoFactorEnabled,
    }));
  }
  async changeEmail(userId: string, newEmail: string): Promise<string> {
    const user = await User.findOne({ _id: userId });
    if (!user) {
      throw new Error("User not found");
    }
    const normalized = String(newEmail ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      throw new Error("Invalid email address");
    }
    if (user.email === normalized) {
      throw new Error("New email must be different from current email");
    }

    const emailExists = await User.findOne({ email: normalized });
    if (emailExists) {
      throw new Error("Email is already in use");
    }

    user.email = normalized;
    user.email_verified = false; // the new address has to be confirmed
    await user.save();
    // The WorkHub account is tied to the old address: drop that link (nothing is deleted there) so the next sign-in
    // links the account for the new address.
    await workhubSyncService.unlinkUser(String(user._id)).catch(() => undefined);
    return "Email changed successfully. Please verify the new address.";
  }

  async filterUsers(
    system_role?: string,
    status?: string,
    gender?: string
  ): Promise<UserResponse[]> {
    const filter: Record<string, any> = { system_role: { $ne: "ADMIN" } };

    if (system_role && system_role.toLowerCase() !== "all") {
      if (system_role.toUpperCase() === "ADMIN") return [];
      filter.system_role = new RegExp(`^${system_role}$`, "i");
    }
    if (status && status.toLowerCase() !== "all") {
      filter.status = new RegExp(`^${status}$`, "i");
    }
    if (gender && gender.toLowerCase() !== "all") {
      filter.gender = new RegExp(`^${gender}$`, "i");
    }

    const users = await User.find(filter);

    return users.map((user) => ({
      id: user.id,
      email: user.email,
      avatar_url: user.avatar_url,
      name: user.name,
      dob: user.dob,
      system_role: user.system_role,
      status: user.status,
      gender: user.gender,
      isTwoFactorEnabled: user.isTwoFactorEnabled,
    }));
  }
  async uploadAvatar(userId: string, avatarFile: any): Promise<string> {
    const user = await User.findOne({ _id: userId });
    if (!user) {
      throw new Error("User not found");
    }

    // Kiểm tra file
    if (!avatarFile) {
      throw new Error("Avatar file is required");
    }

    // Kiểm tra định dạng file
    const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
    if (!allowedMimeTypes.includes(avatarFile.mimetype)) {
      throw new Error("Only JPEG, PNG, GIF, and WebP images are allowed");
    }

    // Kiểm tra kích thước file (max 5MB)
    const maxSize = 5 * 1024 * 1024;
    if (avatarFile.size > maxSize) {
      throw new Error("File size must be less than 5MB");
    }

    // Tạo thư mục uploads nếu chưa tồn tại
    const uploadDir = path.join(process.cwd(), 'uploads', 'avatars');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    // Xóa avatar cũ nếu tồn tại
    if (user.avatar_url && user.avatar_url.includes('/uploads/avatars/')) {
      const oldAvatarPath = path.join(process.cwd(), user.avatar_url);
      if (fs.existsSync(oldAvatarPath)) {
        fs.unlinkSync(oldAvatarPath);
      }
    }

    // Tạo tên file mới
    const fileExtension = path.extname(avatarFile.name);
    const fileName = `avatar_${userId}_${Date.now()}${fileExtension}`;
    const filePath = path.join(uploadDir, fileName);

    // Lưu file
    fs.writeFileSync(filePath, avatarFile.data);

    // Cập nhật avatar_url trong database
    const avatarUrl = `/uploads/avatars/${fileName}`;
    user.avatar_url = avatarUrl;
    await user.save();
    void syncAvatarToWork(String(userId), { force: true }); // cùng ảnh ở phần Công việc

    return avatarUrl;
  }
}
