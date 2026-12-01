import express, { NextFunction, Request, Response } from "express";
import { requireAuthorizedUser, requireInteractiveSession } from "../../../middlewares/auth";
import { HttpRequest } from "../../../types";
import env from "../../../utils/env";
import { authenticate, decide, describeCode, DeviceError, listDevices, pollToken, refresh, revokeDevice, startAuthorization } from "../domain/service";

const wrap = (fn: (req: HttpRequest, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
  fn(req as HttpRequest, res).catch((e) => {
    if (e instanceof DeviceError) return void res.status(e.status).json({ success: false, error: e.code, code: e.code, message: e.message });
    next(e);
  });

/** Chỉ nhận access token thiết bị (`fda_`): Cổng AI proxy và API agent. Gắn `req.getSubject()` và `req.deviceId`. */
export async function requireDevice(req: Request, res: Response, next: NextFunction): Promise<void> {
  const raw = String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "") || String(req.headers["x-api-key"] ?? "");
  const who = await authenticate(raw, req.ip).catch(() => null);
  if (!who) {
    res.status(401).json({ type: "error", error: { type: "authentication_error", message: "Token thiết bị không hợp lệ hoặc đã hết hạn" } });
    return;
  }
  (req as any).getSubject = () => who.userId;
  (req as any).deviceId = who.deviceId;
  next();
}

const webBase = () => env.PUBLIC_URL || env.CLIENT_URL;

/**
 * `/api/devices`:
 * - `POST /code {name, platform}` (không cần đăng nhập) → mã cho extension.
 * - `POST /token {grantType: "device_code", deviceCode}` hoặc `{grantType: "refresh_token", refreshToken}` → cặp token.
 * - `GET /code/:userCode`, `POST /approve {userCode}`, `POST /deny {userCode}` — trang duyệt trên web (phiên thật).
 * - `GET /` thiết bị của tôi, `DELETE /:id` thu hồi.
 */
export default function initDevicesRoute(): express.Router {
  const router = express.Router();

  router.post("/code", wrap(async (req, res) => {
    const b = req.body ?? {};
    res.status(201).json({ success: true, data: await startAuthorization(String(b.name ?? "VS Code"), b.platform ? String(b.platform) : null, webBase()) });
  }));

  router.post("/token", wrap(async (req, res) => {
    const b = req.body ?? {};
    const grant = String(b.grantType ?? b.grant_type ?? "");
    if (grant === "device_code") return void res.json({ success: true, data: await pollToken(String(b.deviceCode ?? b.device_code ?? "")) });
    if (grant === "refresh_token") return void res.json({ success: true, data: await refresh(String(b.refreshToken ?? b.refresh_token ?? "")) });
    res.status(400).json({ success: false, error: "unsupported_grant_type", message: "grantType phải là device_code hoặc refresh_token" });
  }));

  router.get("/code/:userCode", requireInteractiveSession, wrap(async (req, res) => {
    const info = await describeCode(String(req.params.userCode));
    if (!info) return void res.status(404).json({ success: false, code: "CODE_NOT_FOUND", message: "Mã không tồn tại, đã dùng hoặc đã hết hạn" });
    res.json({ success: true, data: info });
  }));
  router.post("/approve", requireInteractiveSession, wrap(async (req, res) => {
    await decide(req.getSubject(), String(req.body?.userCode ?? ""), true);
    res.json({ success: true });
  }));
  router.post("/deny", requireInteractiveSession, wrap(async (req, res) => {
    await decide(req.getSubject(), String(req.body?.userCode ?? ""), false);
    res.json({ success: true });
  }));

  router.get("/", requireAuthorizedUser, wrap(async (req, res) => res.json({ success: true, data: await listDevices(req.getSubject()) })));
  router.delete("/:id", requireInteractiveSession, wrap(async (req, res) => {
    if (!(await revokeDevice(req.getSubject(), String(req.params.id)))) return void res.status(404).json({ success: false, code: "DEVICE_NOT_FOUND" });
    res.status(204).end();
  }));

  return router;
}
