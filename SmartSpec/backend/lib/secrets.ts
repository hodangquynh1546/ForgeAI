import crypto from "crypto";

/**
 * Bí mật lưu trong CSDL của Lõi (API key Claude, token GitHub App…) được mã hoá AES-256-GCM bằng SECRETS_KEY (khoá suy
 * từ SHA-256 của biến môi trường). Định dạng: `enc:v1:<iv b64>:<tag b64>:<bản mã b64>`. Giá trị cũ chưa mã hoá vẫn đọc
 * được (không có tiền tố) để chuyển dần; chưa đặt SECRETS_KEY thì lưu nguyên (chỉ chấp nhận ở dev).
 */
const PREFIX = "enc:v1:";

function key(): Buffer | null {
  const raw = process.env.SECRETS_KEY;
  return raw ? crypto.createHash("sha256").update(raw).digest() : null;
}

export function isEncrypted(value: unknown): boolean {
  return typeof value === "string" && value.startsWith(PREFIX);
}

export function encryptSecret(plain: string): string {
  const k = key();
  if (!k || isEncrypted(plain)) return plain;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", k, iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `${PREFIX}${iv.toString("base64")}:${cipher.getAuthTag().toString("base64")}:${data.toString("base64")}`;
}

export function decryptSecret(value: string | null | undefined): string {
  if (!value || !isEncrypted(value)) return value ?? "";
  const k = key();
  if (!k) throw new Error("SECRETS_KEY chưa đặt: không giải mã được bí mật đã lưu");
  const [iv, tag, data] = value.slice(PREFIX.length).split(":");
  const decipher = crypto.createDecipheriv("aes-256-gcm", k, Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}

/** Băm để tra trùng mà không cần giải mã (bản mã mỗi lần một khác). */
export function hashSecret(plain: string): string {
  return crypto.createHash("sha256").update(plain).digest("hex");
}

/** Chỉ để hiển thị: `sk-ant-a…wxyz`. Bí mật đầy đủ không bao giờ rời máy chủ. */
export function maskSecret(value: string | null | undefined): string {
  let plain = "";
  try { plain = decryptSecret(value); } catch { return "••••"; }
  if (plain.length <= 12) return "••••";
  return `${plain.slice(0, 8)}…${plain.slice(-4)}`;
}
