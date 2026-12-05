import { randomUUID } from "crypto";

/**
 * Chạy lần lượt các việc cùng khoá (tạo/dùng lại bản nháp, ghi preview của một phiên bản…).
 * - Trong một tiến trình: xếp hàng bằng chuỗi promise (như `bumpQueue` cũ).
 * - Nhiều bản Lõi chạy song song: thêm khoá Redis `SET key token NX PX` (gọi `useRedisForLocks` trong main.ts), nhả bằng
 *   so-khớp-rồi-xoá để không xoá nhầm khoá của tiến trình khác khi khoá của mình đã hết hạn.
 * Redis lỗi hoặc chờ quá `waitMs` thì vẫn chạy (chỉ còn hàng đợi trong tiến trình): khoá là để tránh ghi đè, không được
 * làm treo thao tác của người dùng.
 */
export interface LockStore {
  set(key: string, value: string, opts: { NX: true; PX: number }): Promise<unknown>;
  eval(script: string, opts: { keys: string[]; arguments: string[] }): Promise<unknown>;
}

const RELEASE = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end`;
const local = new Map<string, Promise<unknown>>();
let store: LockStore | null = null;

export function useRedisForLocks(s: LockStore | null): void {
  store = s;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function acquire(key: string, token: string, ttlMs: number, waitMs: number): Promise<boolean> {
  if (!store) return false;
  const end = Date.now() + waitMs;
  for (let delay = 25; ; delay = Math.min(delay * 2, 250)) {
    try {
      if ((await store.set(`forge:lock:${key}`, token, { NX: true, PX: ttlMs })) === "OK") return true;
    } catch {
      return false; // Redis lỗi: chỉ còn hàng đợi trong tiến trình
    }
    if (Date.now() + delay > end) return false;
    await sleep(delay);
  }
}

export async function withKeyedLock<T>(key: string, fn: () => Promise<T>, opts: { ttlMs?: number; waitMs?: number } = {}): Promise<T> {
  const prev = local.get(key) ?? Promise.resolve();
  const run = prev.catch(() => undefined).then(async () => {
    const token = randomUUID();
    const held = await acquire(key, token, opts.ttlMs ?? 60_000, opts.waitMs ?? 30_000);
    try {
      return await fn();
    } finally {
      if (held) await store?.eval(RELEASE, { keys: [`forge:lock:${key}`], arguments: [token] }).catch(() => undefined);
    }
  });
  local.set(key, run);
  try {
    return await run;
  } finally {
    if (local.get(key) === run) local.delete(key);
  }
}
