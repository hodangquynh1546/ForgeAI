/**
 * Mã test case dùng để nối test tự động với test case trong đặc tả (sprint 13). Mã suy từ `lineage_id` (ổn định qua
 * mọi phiên bản, không cần lưu thêm): `TC-` + 6 ký tự hex cuối, viết hoa. Lập trình viên/agent đặt mã vào tên test,
 * ví dụ `it("TC-3F2A9C đăng nhập sai mật khẩu bị từ chối")` hoặc `@DisplayName("TC-3F2A9C ...")`.
 */
export const lineageOfTestcase = (tc: any) => String(tc.lineage_id || tc._id);

export function testcaseCode(tc: any): string {
  const hex = lineageOfTestcase(tc).replace(/[^0-9a-f]/gi, "");
  return `TC-${(hex.slice(-6) || "000000").toUpperCase()}`;
}

/** Các mã xuất hiện trong tên test (chấp nhận TC-ABC123, TC_abc123, tc abc123). */
export function extractCodes(text: string): string[] {
  const out = new Set<string>();
  for (const m of Array.from(String(text ?? "").matchAll(/\bTC[-_ ]?([0-9A-F]{6})\b/gi))) out.add(`TC-${m[1].toUpperCase()}`);
  return Array.from(out);
}
