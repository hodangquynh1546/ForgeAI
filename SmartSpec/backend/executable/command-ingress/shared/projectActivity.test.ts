jest.mock("../../../internal/model/ai_run", () => ({
  __esModule: true,
  default: { findOne: jest.fn(() => ({ select: () => ({ lean: async () => mockRun }) })) },
}));
let mockRun: any = null;

import { CLAUDE_WINDOW_MS, clearClaudeActivity, markClaudeActivity, projectBusyReason } from "./projectActivity";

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
});
