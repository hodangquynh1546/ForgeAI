import { useRedisForLocks, withKeyedLock, type LockStore } from "./keyedLock";

/** Redis giả trong bộ nhớ: đủ SET NX PX và script nhả khoá so-khớp-rồi-xoá. */
function fakeRedis(): LockStore & { keys: Map<string, string> } {
  const keys = new Map<string, string>();
  return {
    keys,
    async set(k, v, o) {
      if (o.NX && keys.has(k)) return null;
      keys.set(k, v);
      return "OK";
    },
    async eval(_s, o) {
      if (keys.get(o.keys[0]) === o.arguments[0]) keys.delete(o.keys[0]);
      return 1;
    },
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("withKeyedLock", () => {
  afterEach(() => useRedisForLocks(null));

  it("cùng khoá chạy lần lượt, khác khoá chạy song song", async () => {
    const log: string[] = [];
    const job = (k: string, n: string) => withKeyedLock(k, async () => { log.push(`${n}+`); await sleep(20); log.push(`${n}-`); });
    await Promise.all([job("a", "1"), job("a", "2"), job("b", "3")]);
    expect(log.indexOf("1-")).toBeLessThan(log.indexOf("2+"));
    expect(log.indexOf("3+")).toBeLessThan(log.indexOf("1-"));
  });

  it("có Redis: tiến trình khác đang giữ khoá thì chờ, xong thì nhả khoá", async () => {
    const redis = fakeRedis();
    useRedisForLocks(redis);
    redis.keys.set("forge:lock:x", "other-process");
    setTimeout(() => redis.keys.delete("forge:lock:x"), 80);
    const t0 = Date.now();
    await withKeyedLock("x", async () => expect(redis.keys.has("forge:lock:x")).toBe(true));
    expect(Date.now() - t0).toBeGreaterThanOrEqual(60);
    expect(redis.keys.has("forge:lock:x")).toBe(false);
  });

  it("chờ quá lâu hoặc lỗi trong việc vẫn không treo, lỗi được ném ra", async () => {
    const redis = fakeRedis();
    useRedisForLocks(redis);
    redis.keys.set("forge:lock:y", "stuck");
    await expect(withKeyedLock("y", async () => "ran", { waitMs: 50 })).resolves.toBe("ran");
    await expect(withKeyedLock("z", async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    expect(redis.keys.has("forge:lock:z")).toBe(false);
  });
});
