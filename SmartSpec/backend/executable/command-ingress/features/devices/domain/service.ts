import crypto from "crypto";
import { Device, DeviceAuthorization } from "../../../../../internal/model/device";
import User from "../../../../../internal/model/user";

/**
 * Đăng nhập thiết bị (sprint 10), theo kiểu OAuth device authorization (RFC 8628):
 *   1. extension `POST /api/devices/code` → device_code (bí mật, chỉ extension giữ) + user_code (hiện cho người dùng);
 *   2. người dùng mở `/devices?code=ABCD-EFGH` trên web đã đăng nhập → duyệt;
 *   3. extension thăm dò `POST /api/devices/token` → cặp token khi đã duyệt.
 * Access token `fda_` ngắn hạn (DEVICE_ACCESS_TTL_MIN, mặc định 60 phút), refresh `fdr_` 30 ngày, đổi mới mỗi lần
 * dùng; dùng lại refresh đã bị thay = bị lộ → thu hồi thiết bị.
 */
export const ACCESS_PREFIX = "fda_";
export const REFRESH_PREFIX = "fdr_";
const CODE_TTL_MS = 10 * 60 * 1000;
const POLL_INTERVAL_S = 5;
const REFRESH_TTL_MS = 30 * 86_400_000;
const accessTtlMs = () => Math.max(5, Number(process.env.DEVICE_ACCESS_TTL_MIN) || 60) * 60_000;

export class DeviceError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    Object.setPrototypeOf(this, DeviceError.prototype);
  }
}

export const sha256 = (v: string) => crypto.createHash("sha256").update(v).digest("hex");
const randomToken = (prefix: string) => prefix + crypto.randomBytes(32).toString("base64url");

/** Mã người dùng: 8 chữ không dễ nhầm (không 0/O/1/I), dạng ABCD-EFGH. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function userCode(): string {
  const bytes = crypto.randomBytes(8);
  const chars = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
  return `${chars.slice(0, 4)}-${chars.slice(4)}`;
}
export const normalizeUserCode = (v: string) => {
  const s = String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return s.length === 8 ? `${s.slice(0, 4)}-${s.slice(4)}` : "";
};

export async function startAuthorization(deviceName: string, platform: string | null, webBase: string) {
  const deviceCode = crypto.randomBytes(32).toString("base64url");
  let code = userCode();
  for (let i = 0; i < 5 && (await DeviceAuthorization.exists({ user_code: code })); i++) code = userCode();
  await DeviceAuthorization.create({
    device_code_hash: sha256(deviceCode), user_code: code,
    device_name: String(deviceName || "VS Code").slice(0, 100), platform: platform ? String(platform).slice(0, 100) : null,
    expires_at: new Date(Date.now() + CODE_TTL_MS),
  });
  const base = webBase.replace(/\/$/, "");
  return {
    deviceCode, userCode: code, interval: POLL_INTERVAL_S, expiresIn: CODE_TTL_MS / 1000,
    verificationUri: `${base}/devices`, verificationUriComplete: `${base}/devices?code=${code}`,
  };
}

/** Thông tin hiển thị trên trang duyệt. */
export async function describeCode(code: string) {
  const a: any = await DeviceAuthorization.findOne({ user_code: normalizeUserCode(code) }).lean();
  if (!a || a.expires_at < new Date() || a.status !== "pending") return null;
  return { userCode: a.user_code, deviceName: a.device_name, platform: a.platform, expiresAt: a.expires_at };
}

export async function decide(userId: string, code: string, approve: boolean): Promise<void> {
  const r = await DeviceAuthorization.updateOne(
    { user_code: normalizeUserCode(code), status: "pending", expires_at: { $gt: new Date() } },
    { $set: { status: approve ? "approved" : "denied", user_id: userId } },
  );
  if (!r.modifiedCount) throw new DeviceError(404, "CODE_NOT_FOUND", "Mã không tồn tại, đã dùng hoặc đã hết hạn");
}

export interface TokenPair { accessToken: string; refreshToken: string; expiresIn: number; tokenType: "Bearer"; deviceId: string }

async function issue(deviceId: string): Promise<TokenPair> {
  const accessToken = randomToken(ACCESS_PREFIX);
  const refreshToken = randomToken(REFRESH_PREFIX);
  const device: any = await Device.findById(deviceId).select("refresh_hash").lean();
  await Device.updateOne({ _id: deviceId }, { $set: {
    access_hash: sha256(accessToken), access_expires_at: new Date(Date.now() + accessTtlMs()),
    refresh_hash: sha256(refreshToken), refresh_expires_at: new Date(Date.now() + REFRESH_TTL_MS),
    previous_refresh_hash: device?.refresh_hash ?? null,
  } });
  return { accessToken, refreshToken, expiresIn: Math.round(accessTtlMs() / 1000), tokenType: "Bearer", deviceId: String(deviceId) };
}

/** Bước 3 (thăm dò). Lỗi theo RFC 8628: authorization_pending, slow_down, access_denied, expired_token. */
export async function pollToken(deviceCode: string): Promise<TokenPair> {
  const a: any = await DeviceAuthorization.findOne({ device_code_hash: sha256(String(deviceCode ?? "")) });
  if (!a || a.expires_at < new Date()) throw new DeviceError(400, "expired_token", "Mã đăng nhập đã hết hạn, hãy bắt đầu lại");
  if (a.status === "denied") throw new DeviceError(400, "access_denied", "Người dùng đã từ chối thiết bị này");
  if (a.status === "consumed") throw new DeviceError(400, "expired_token", "Mã đã được dùng");
  if (a.status === "pending") {
    const tooFast = a.last_polled_at && Date.now() - a.last_polled_at.getTime() < (POLL_INTERVAL_S - 1) * 1000;
    a.last_polled_at = new Date();
    await a.save();
    throw new DeviceError(400, tooFast ? "slow_down" : "authorization_pending", "Đang chờ người dùng duyệt");
  }
  // approved → dùng một lần
  const claimed = await DeviceAuthorization.updateOne({ _id: a._id, status: "approved" }, { $set: { status: "consumed" } });
  if (!claimed.modifiedCount) throw new DeviceError(400, "expired_token", "Mã đã được dùng");
  const device = await Device.create({ user_id: a.user_id, name: a.device_name, platform: a.platform });
  return issue(String(device._id));
}

export async function refresh(refreshToken: string): Promise<TokenPair> {
  const hash = sha256(String(refreshToken ?? ""));
  const device: any = await Device.findOne({ refresh_hash: hash, revoked_at: null }).lean();
  if (!device) {
    // refresh cũ bị dùng lại: có thể đã bị lộ → thu hồi thiết bị đó
    const reused: any = await Device.findOne({ previous_refresh_hash: hash, revoked_at: null }).select("_id").lean();
    if (reused) await Device.updateOne({ _id: reused._id }, { $set: { revoked_at: new Date(), revoked_reason: "refresh_reuse", access_hash: null, refresh_hash: null } });
    throw new DeviceError(401, "invalid_grant", "Phiên thiết bị không còn hiệu lực, hãy đăng nhập lại");
  }
  if (device.refresh_expires_at < new Date()) throw new DeviceError(401, "invalid_grant", "Phiên thiết bị đã hết hạn, hãy đăng nhập lại");
  if (!(await activeUser(String(device.user_id)))) throw new DeviceError(401, "invalid_grant", "Tài khoản đã bị khoá");
  return issue(String(device._id));
}

async function activeUser(userId: string): Promise<boolean> {
  const u: any = await User.findById(userId).select("status").lean();
  return !!u && u.status !== "INACTIVE";
}

const touched = new Map<string, number>();

/** Xác thực access token thiết bị → người dùng + thiết bị, hoặc null. */
export async function authenticate(accessToken: string, ip?: string): Promise<{ userId: string; deviceId: string } | null> {
  if (!accessToken?.startsWith(ACCESS_PREFIX)) return null;
  const device: any = await Device.findOne({ access_hash: sha256(accessToken), revoked_at: null }).select("user_id access_expires_at").lean();
  if (!device || !device.access_expires_at || device.access_expires_at < new Date()) return null;
  if (!(await activeUser(String(device.user_id)))) return null;
  const id = String(device._id);
  if (Date.now() - (touched.get(id) ?? 0) > 60_000) {
    touched.set(id, Date.now());
    Device.updateOne({ _id: id }, { $set: { last_used_at: new Date(), last_ip: ip ?? null } }).catch(() => undefined);
  }
  return { userId: String(device.user_id), deviceId: id };
}

export async function listDevices(userId: string) {
  const rows: any[] = await Device.find({ user_id: userId, revoked_at: null }).sort({ created_at: -1 }).lean();
  return rows.map((d) => ({ id: String(d._id), name: d.name, platform: d.platform, createdAt: d.created_at, lastUsedAt: d.last_used_at, lastIp: d.last_ip, refreshExpiresAt: d.refresh_expires_at }));
}

export async function revokeDevice(userId: string, deviceId: string): Promise<boolean> {
  const r = await Device.updateOne({ _id: deviceId, user_id: userId, revoked_at: null }, { $set: { revoked_at: new Date(), revoked_reason: "user", access_hash: null, refresh_hash: null } });
  return r.modifiedCount > 0;
}

/** Khoá tài khoản / thu hồi mọi phiên → mọi thiết bị của người đó cũng mất hiệu lực. */
export async function revokeAllDevices(userId: string, reason = "sessions"): Promise<void> {
  await Device.updateMany({ user_id: userId, revoked_at: null }, { $set: { revoked_at: new Date(), revoked_reason: reason, access_hash: null, refresh_hash: null } });
}
