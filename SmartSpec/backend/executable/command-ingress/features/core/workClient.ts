import logger from "../../../../lib/logger";
import env from "../../utils/env";

/**
 * Lõi gọi thẳng module Công việc (backend WorkHub) cho những việc Lõi sở hữu: tài khoản (khoá, thu hồi phiên) và — từ
 * sprint 4 — sự kiện người dùng/dự án/thành viên. Xác thực bằng `X-Integration-Key` (INTEGRATION_KEY ở đây =
 * INTEGRATION_WEBHOOK_SECRET bên WorkHub). Không cấu hình khoá thì mọi lời gọi là no-op (dev chưa nối).
 */
export interface WorkCallResult {
  ok: boolean;
  status: number;
  body?: any;
  skipped?: boolean;
}

export async function callWork(method: string, path: string, body?: unknown, timeoutMs = 5000): Promise<WorkCallResult> {
  if (!env.INTEGRATION_KEY) return { ok: false, status: 0, skipped: true };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(env.WORK_API_URL.replace(/\/$/, "") + path, {
      method,
      headers: { "Content-Type": "application/json", "X-Integration-Key": env.INTEGRATION_KEY },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed: any = undefined;
    try { parsed = text ? JSON.parse(text) : undefined; } catch { parsed = text; }
    if (!res.ok) logger.warn(`[work] ${method} ${path} → ${res.status}`);
    return { ok: res.ok, status: res.status, body: parsed };
  } catch (e) {
    logger.warn(`[work] ${method} ${path} failed: ${(e as Error).message}`);
    return { ok: false, status: 0 };
  } finally {
    clearTimeout(timer);
  }
}

/** Gọi module Công việc THAY MẶT người dùng (token Lõi của họ): quyền do module Công việc kiểm tra như mọi request. */
/**
 * `integration`: kèm khoá nội bộ — module Công việc cho phép sửa tài liệu "do SmartSpec quản lý" (chỉ đọc với người dùng).
 */
export async function callWorkAs(bearer: string, method: string, path: string, body?: unknown, timeoutMs = 15_000, integration = false): Promise<WorkCallResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(env.WORK_API_URL.replace(/\/$/, "") + path, {
      method,
      headers: { "Content-Type": "application/json", Authorization: bearer, ...(integration && env.INTEGRATION_KEY ? { "X-Integration-Key": env.INTEGRATION_KEY } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed: any = undefined;
    try { parsed = text ? JSON.parse(text) : undefined; } catch { parsed = text; }
    return { ok: res.ok, status: res.status, body: parsed };
  } catch (e) {
    logger.warn(`[work] ${method} ${path} (as user) failed: ${(e as Error).message}`);
    return { ok: false, status: 0 };
  } finally {
    clearTimeout(timer);
  }
}

export const workAccounts = {
  /** Khoá/mở khoá ở module Công việc: khoá thì mọi token cũ bị từ chối, refresh/token tích hợp bị thu hồi, socket bị đóng. */
  setLocked(coreId: string, email: string, locked: boolean) {
    return callWork("POST", `/api/integrations/core/users/${encodeURIComponent(coreId)}/lock`, { email, locked });
  },
  /** Đăng xuất mọi nơi ở module Công việc (đổi/đặt lại mật khẩu). */
  revokeSessions(coreId: string, email: string) {
    return callWork("POST", `/api/integrations/core/users/${encodeURIComponent(coreId)}/revoke-sessions`, { email });
  },
};
