/**
 * Khoá lạc quan dùng chung (nhiều người cùng sửa một dự án): client gửi lại mốc cập nhật của bản nó đã mở
 * (`base_updated_at`, hoặc `updatedAt`/`updated_at` khi gửi cả object); bản trên máy chủ đã đổi sau mốc đó thì
 * từ chối bằng 409 thay vì ghi đè âm thầm sửa đổi của người khác.
 */
export class ConflictError extends Error {
  readonly status = 409;
  constructor(message: string, readonly code: string, readonly data?: unknown) {
    super(message);
  }
}

/**
 * Mốc client gửi rõ (`base_updated_at`, form sửa gửi kèm), rồi xoá các trường mốc khỏi dữ liệu cập nhật.
 * Không suy từ `updatedAt` trong object gửi kèm: thao tác nhanh trên danh sách chưa tải lại sẽ bị báo xung đột sai.
 */
export function takeBaseStamp(body: any): unknown {
  if (!body || typeof body !== "object") return undefined;
  const stamp = body.base_updated_at;
  for (const k of ["base_updated_at", "updatedAt", "updated_at", "createdAt", "created_at", "__v"]) delete body[k];
  return stamp;
}

/** true khi có mốc client và mốc hiện tại khác nhau (đã có người lưu sau khi client mở). */
export function isStale(baseStamp: unknown, current: unknown): boolean {
  if (!baseStamp || !current) return false;
  const a = new Date(baseStamp as any).getTime();
  const b = new Date(current as any).getTime();
  return Number.isFinite(a) && Number.isFinite(b) && a !== b;
}

/** Lỗi bump "đã có phiên bản mới hơn" (VersionService) cũng là xung đột, không phải lỗi máy chủ. */
export function isNewerVersionError(e: any): boolean {
  return /đã có phiên bản mới hơn/.test(String(e?.message ?? ""));
}

/**
 * Lỗi xung đột do sửa đồng thời → { message, code } để trả 409, hoặc null. Gồm: ConflictError, VersionError của Mongoose
 * (schema bật optimisticConcurrency: hai người lưu cùng một sơ đồ cùng lúc), bump "đã có phiên bản mới hơn".
 */
export function conflictOf(e: any): { message: string; code: string } | null {
  if (!e) return null;
  if (e instanceof ConflictError || e?.status === 409) return { message: String(e.message), code: e.code ?? "CONFLICT" };
  if (e?.name === "VersionError") {
    return { message: "Nội dung này vừa được người khác lưu cùng lúc. Hãy tải lại để xem bản mới rồi sửa lại.", code: "STALE" };
  }
  if (isNewerVersionError(e)) return { message: String(e.message), code: "NEWER_VERSION" };
  return null;
}
