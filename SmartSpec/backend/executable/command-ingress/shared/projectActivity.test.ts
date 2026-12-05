jest.mock("../../../internal/model/ai_run", () => ({
  __esModule: true,
  default: { findOne: jest.fn(() => ({ select: () => ({ lean: async () => mockRun }) })) },
}));
let mockRun: any = null;

import { CLAUDE_WINDOW_MS, clearClaudeActivity, markClaudeActivity, projectBusyReason, useRedisForActivity } from "./projectActivity";

describe("projectBusyReason: chặn xoá dự án khi AI đang làm", () => {
  const P = "6b126e0fcff10d4e3c44e174";
  beforeEach(() => { mockRun = null; clearClaudeActivity(P); });

  it("không có hoạt động → được xoá", async () => {
    expect(await projectBusyReason(P)).toBeNull();
  });
  it("Claude vừa ghi → không được xoá", async () => {
    const now = Date.now();
    markClaudeActivity(P, now);
    expect(await projectBusyReason(P, now + 30_000)).toMatch(/Claude đang ghi/);
  });
  it("hết cửa sổ hoạt động → được xoá lại", async () => {
    const now = Date.now();
    markClaudeActivity(P, now);
    expect(await projectBusyReason(P, now + CLAUDE_WINDOW_MS + 1)).toBeNull();
  });
  it("có lượt AI chạy task đang chạy → không được xoá", async () => {
    mockRun = { status: "RUNNING" };
    expect(await projectBusyReason(P)).toMatch(/lượt AI chạy task/);
  });
  it("bản Lõi khác ghi (qua Redis) → bản này cũng chặn xoá", async () => {
    const kv = new Map<string, string>();
    useRedisForActivity({ set: async (k, v) => kv.set(k, v), get: async (k) => kv.get(k) ?? null, del: async (k) => kv.delete(k) });
    const now = Date.now();
    kv.set(`forge:claude-activity:${P}`, String(now)); // do tiến trình khác ghi
    expect(await projectBusyReason(P, now + 10_000)).toMatch(/Claude đang ghi/);
    clearClaudeActivity(P);
    await new Promise((r) => setImmediate(r));
    expect(kv.size).toBe(0);
    useRedisForActivity(null);
  });
  it("Redis lỗi → dùng bộ nhớ tiến trình, không làm hỏng", async () => {
    useRedisForActivity({ set: async () => { throw new Error("down"); }, get: async () => { throw new Error("down"); }, del: async () => { throw new Error("down"); } });
    expect(await projectBusyReason(P)).toBeNull();
    markClaudeActivity(P);
    expect(await projectBusyReason(P)).toMatch(/Claude đang ghi/);
    useRedisForActivity(null);
  });
});
