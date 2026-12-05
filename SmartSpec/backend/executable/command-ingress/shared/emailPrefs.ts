/**
 * Người dùng tắt được từng loại email không bắt buộc (thông báo trong ứng dụng vẫn luôn gửi).
 * Lưu ở `user.setting.email_off` (danh sách loại đã tắt); mặc định bật hết.
 * Email bảo mật (xác thực, đặt lại mật khẩu, OTP) không nằm trong danh sách này nên không tắt được.
 */
export const EMAIL_KINDS = ["invites", "support", "mentions"] as const;
export type EmailKind = (typeof EMAIL_KINDS)[number];

export function emailOffOf(user: any): EmailKind[] {
  const raw = user?.setting?.email_off;
  return Array.isArray(raw) ? (raw.filter((k: any) => (EMAIL_KINDS as readonly string[]).includes(k)) as EmailKind[]) : [];
}

export function wantsEmail(user: any, kind: EmailKind): boolean {
  return !emailOffOf(user).includes(kind);
}

/** Kiểm tra danh sách gửi lên từ giao diện; trả null nếu sai. */
export function parseEmailOff(input: unknown): EmailKind[] | null {
  if (!Array.isArray(input) || input.length > EMAIL_KINDS.length) return null;
  if (!input.every((k) => (EMAIL_KINDS as readonly string[]).includes(k))) return null;
  return Array.from(new Set(input)) as EmailKind[];
}
