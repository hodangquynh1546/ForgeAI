import crypto from "crypto";
import jwt, { SignOptions } from "jsonwebtoken";

/**
 * Token của Lõi ForgeAI: một access token dùng cho mọi phân hệ (Đặc tả ở đây, Công việc ở backend WorkHub, VS Code).
 * Ký HS256 bằng JWT_SECRET với `iss = forgeai-core`; module Công việc kiểm tra bằng cùng khoá (CORE_JWT_SECRET bên đó),
 * rồi ánh xạ `sub` (id người dùng ở Lõi) + `email` sang người dùng của nó.
 *
 * - `typ: "access"` phân biệt với refresh token (`typ: "offline"`, khoá khác).
 * - `pwd_change: true` khi người dùng còn giữ mật khẩu tạm do Admin cấp: token chỉ dùng được để đổi mật khẩu.
 * - `sid` là phiên (bảng sessions): khoá tài khoản/đăng xuất xoá phiên nên token của phiên đó hết hiệu lực.
 */
export const CORE_ISSUER = "forgeai-core";

export interface CoreUser {
  _id: unknown;
  email?: string | null;
  name?: string | null;
  system_role?: string | null;
  must_change_password?: boolean | null;
}

export interface CoreAccessClaims {
  sub: string;
  _id: string;
  sid: string;
  email?: string;
  name?: string;
  system_role?: string;
  typ: "access";
  pwd_change?: boolean;
  iss?: string;
}

/** Thời hạn access token: JWT_EXPIRES_IN (mặc định 15 phút; client tự làm mới bằng refresh token). */
export function accessTokenTtl(): string {
  return process.env.JWT_EXPIRES_IN || "15m";
}

export function accessClaims(user: CoreUser, sid: string): Omit<CoreAccessClaims, "iss"> {
  const id = String(user._id);
  const claims: Omit<CoreAccessClaims, "iss"> = {
    sub: id,
    _id: id,
    sid,
    email: user.email ?? undefined,
    name: user.name ?? undefined,
    system_role: user.system_role ?? "PARTICIPANT",
    typ: "access",
  };
  if (user.must_change_password) claims.pwd_change = true;
  return claims;
}

export function signCoreAccessToken(user: CoreUser, sid: string, secret: string): string {
  return jwt.sign(accessClaims(user, sid), secret, { expiresIn: accessTokenTtl(), issuer: CORE_ISSUER } as SignOptions);
}

export function signCoreRefreshToken(user: CoreUser, sid: string, secret: string): string {
  const id = String(user._id);
  return jwt.sign({ _id: id, sub: id, sid, system_role: user.system_role ?? "PARTICIPANT", typ: "offline" }, secret, {
    expiresIn: "30d",
    issuer: CORE_ISSUER,
  } as SignOptions);
}

/** Các đường dẫn token "phải đổi mật khẩu" vẫn được gọi (xem middleware requireAuthorizedUser). */
export const PASSWORD_CHANGE_ALLOWED = [/^\/api\/auth\/me\/?$/, /^\/api\/auth\/change-password\/?$/, /^\/api\/auth\/logout\/?$/, /^\/api\/auth\/config\/?$/];

export function allowedWhilePasswordChangeRequired(path: string): boolean {
  const p = path.split("?")[0];
  return PASSWORD_CHANGE_ALLOWED.some((re) => re.test(p));
}

/** Mật khẩu tạm 14 ký tự, có chữ hoa, chữ thường, số (đủ luật 8–72 byte), không ký tự dễ nhầm (0/O, 1/l/I). */
export function temporaryPassword(random: (n: number) => number = defaultRandom): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const all = upper + lower + digits;
  const chars = [upper[random(upper.length)], lower[random(lower.length)], digits[random(digits.length)]];
  while (chars.length < 14) chars.push(all[random(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

function defaultRandom(n: number): number {
  return crypto.randomInt(n);
}
