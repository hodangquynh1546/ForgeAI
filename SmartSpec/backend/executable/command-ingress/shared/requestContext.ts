import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Ngữ cảnh của request đang xử lý (người gọi). Middleware xác thực chạy phần còn lại của request trong ngữ cảnh này, nên
 * mọi việc bất đồng bộ bắt nguồn từ request (kể cả việc chạy nền sau khi đã trả lời) đều biết ai gây ra nó. Cổng AI dùng
 * để ghi mức dùng và ép giới hạn theo tài khoản khi nơi gọi quên truyền `userId`.
 */
interface RequestContext { userId: string | null }

const storage = new AsyncLocalStorage<RequestContext>();

export const runWithUser = (userId: string | null, fn: () => void) => storage.run({ userId }, fn);
export const currentUserId = (): string | null => storage.getStore()?.userId ?? null;
