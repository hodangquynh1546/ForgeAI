import Session from "../../../../internal/model/session";
import User from "../../../../internal/model/user";
import { workAccounts } from "./workClient";
import { revokeAllDevices } from "../devices/domain/service";

/**
 * Phiên đăng nhập của Lõi (bảng `sessions`, khoá `sid` trong token). Access token chỉ có hiệu lực khi phiên của nó còn,
 * nên khoá tài khoản / đổi mật khẩu / đăng xuất mọi nơi = xoá phiên, có hiệu lực ngay trên Web, VS Code và module Công việc.
 *
 * Mỗi request kiểm tra phiên qua cache trong bộ nhớ (30 giây cho phiên còn sống); thu hồi trong cùng tiến trình xoá cache
 * ngay. Chạy nhiều tiến trình thì độ trễ tối đa là CACHE_MS.
 */
const CACHE_MS = 30_000;
const alive = new Map<string, { userId: string; until: number }>();

export async function isSessionAlive(sid: string, userId: string): Promise<boolean> {
  const hit = alive.get(sid);
  const now = Date.now();
  if (hit && hit.until > now && hit.userId === userId) return true;
  const exists = await Session.exists({ sessionID: sid, userID: userId });
  if (!exists) {
    alive.delete(sid);
    return false;
  }
  alive.set(sid, { userId, until: now + CACHE_MS });
  if (alive.size > 50_000) {
    alive.forEach((v, k) => { if (v.until <= now) alive.delete(k); });
  }
  return true;
}

/** Quên mọi phiên đã cache của người dùng (sau khi xoá phiên trong DB). */
export function forgetUserSessions(userId: string): void {
  alive.forEach((v, sid) => { if (v.userId === userId) alive.delete(sid); });
}

export function forgetSession(sid: string): void {
  alive.delete(sid);
}

let disconnectSockets: (userId: string) => void = () => undefined;

/** socket.ts đăng ký cách ngắt mọi socket của một người (tránh import vòng). */
export function onRevoke(fn: (userId: string) => void): void {
  disconnectSockets = fn;
}

/**
 * Đăng xuất mọi nơi: xoá mọi phiên, ngắt socket realtime, báo module Công việc từ chối token cũ.
 * `lock` = khoá tài khoản (Công việc cũng thu hồi token tích hợp và chặn đăng nhập), `unlock` = mở lại.
 */
export async function revokeEverywhere(userId: string, mode: "sessions" | "lock" | "unlock" = "sessions"): Promise<void> {
  const user: any = await User.findById(userId).select("email").lean();
  if (mode !== "unlock") {
    await Session.deleteMany({ userID: userId });
    forgetUserSessions(userId);
    disconnectSockets(userId);
    await revokeAllDevices(userId, mode).catch(() => undefined); // token thiết bị (VS Code agent) cũng mất hiệu lực
  }
  if (!user?.email) return;
  if (mode === "sessions") await workAccounts.revokeSessions(userId, user.email);
  else await workAccounts.setLocked(userId, user.email, mode === "lock");
}
