import fs from "fs";
import path from "path";
import User from "../../../../internal/model/user";
import env from "../../utils/env";
import logger from "../../../../lib/logger";
import { signCoreAccessToken } from "../auth/domain/coreToken";

/**
 * Ảnh đại diện đặt ở hồ sơ ForgeAI (Lõi) được đẩy sang module Công việc (`PUT /api/me/avatar` của WorkHub, gọi thay
 * người dùng bằng token Lõi ngắn hạn). Trước đây hai bên giữ ảnh riêng nên phần Công việc (người phụ trách, Board,
 * thành viên, trao đổi) chỉ hiện chữ cái đầu dù người dùng đã có ảnh.
 *
 * Best-effort: không bao giờ làm hỏng việc đổi ảnh/đăng nhập. Bỏ qua khi không có khoá tích hợp (backend thử),
 * ảnh > 512 KB hoặc GIF (module Công việc chỉ nhận JPEG/PNG/WebP ≤ 512 KB). Đánh dấu `work_avatar_synced` = đường dẫn
 * ảnh đã đẩy để lần đăng nhập sau không gửi lại.
 */
const MAX_BYTES = 512 * 1024;
const TYPES: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };

export async function syncAvatarToWork(userId: string, opts: { force?: boolean } = {}): Promise<boolean> {
  try {
    if (!env.INTEGRATION_KEY) return false;
    const user: any = await User.findById(userId).select("email name system_role status avatar_url work_avatar_synced").lean();
    const url: string | undefined = user?.avatar_url;
    if (!user || user.status === "INACTIVE" || !url || !url.startsWith("/uploads/avatars/")) return false;
    if (!opts.force && user.work_avatar_synced === url) return false;

    const type = TYPES[path.extname(url).toLowerCase()];
    const file = path.join(path.resolve(env.UPLOADS_PATH), "avatars", path.basename(url));
    if (!type || !fs.existsSync(file)) return false;
    const data = fs.readFileSync(file);
    if (data.length === 0 || data.length > MAX_BYTES) {
      logger.info(`[avatar] ảnh của ${user.email} lớn hơn 512 KB, không đẩy sang Công việc`);
      return false;
    }

    const form = new FormData();
    form.append("file", new Blob([data], { type }), path.basename(url));
    const res = await fetch(env.WORK_API_URL.replace(/\/$/, "") + "/api/me/avatar", {
      method: "PUT",
      headers: { Authorization: `Bearer ${signCoreAccessToken(user, "system:avatar", env.JWT_SECRET)}` },
      body: form,
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      logger.warn(`[avatar] Công việc từ chối ảnh của ${user.email}: HTTP ${res.status}`);
      return false;
    }
    await User.updateOne({ _id: userId }, { $set: { work_avatar_synced: url } }, { strict: false });
    return true;
  } catch (e) {
    logger.warn(`[avatar] không đẩy được ảnh sang Công việc: ${(e as Error).message}`);
    return false;
  }
}
