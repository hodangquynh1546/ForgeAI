/**
 * Vòng nhớ các lỗi 500 gần nhất của bản Lõi này (recoverMiddleware ghi), cho trang Tình trạng hệ thống của admin.
 * Chỉ trong bộ nhớ: khởi động lại thì mất; nhiều bản Lõi thì mỗi bản một vòng.
 */
export interface ServerErrorEntry { at: string; method: string; path: string; message: string }
const MAX = 200;
const ring: ServerErrorEntry[] = [];

export function recordServerError(method: string, path: string, error: unknown) {
  const message = error instanceof Error ? error.message : typeof (error as any)?.message === "string" ? (error as any).message : String(error);
  // bỏ id trong đường dẫn để gộp được (/api/projects/6a12… → /api/projects/:id)
  const clean = path.split("?")[0].replace(/[a-f\d]{24}/gi, ":id").replace(/\/\d+(?=\/|$)/g, "/:n").slice(0, 200);
  ring.push({ at: new Date().toISOString(), method, path: clean, message: message.slice(0, 300) });
  if (ring.length > MAX) ring.splice(0, ring.length - MAX);
}

export function serverErrors(sinceMs = 24 * 3600 * 1000) {
  const since = Date.now() - sinceMs;
  return ring.filter((e) => Date.parse(e.at) >= since).reverse();
}
export const resetServerErrors = () => void ring.splice(0); // test
