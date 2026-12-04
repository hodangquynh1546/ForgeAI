import { firstExceeded, normalizePolicy, periodStart } from "./userPolicy";

const used = (o: Partial<{ calls: number; tokens: number; costUsd: number; runs: number }> = {}) => ({ calls: 0, failed: 0, tokens: 0, costUsd: 0, runs: 0, tasks: 0, ...o });

describe("periodStart (giờ Việt Nam)", () => {
  // 2026-12-03 01:30 giờ VN = 2026-12-02 18:30 UTC, thứ Năm
  const now = new Date("2026-12-02T18:30:00Z");
  it("ngày bắt đầu 00:00 giờ VN", () => expect(periodStart("day", now).toISOString()).toBe("2026-12-02T17:00:00.000Z"));
  it("tuần bắt đầu thứ Hai", () => expect(periodStart("week", now).toISOString()).toBe("2026-11-29T17:00:00.000Z"));
  it("tháng bắt đầu ngày 1", () => expect(periodStart("month", now).toISOString()).toBe("2026-11-30T17:00:00.000Z"));
  it("chủ nhật thuộc tuần bắt đầu thứ Hai trước đó", () => expect(periodStart("week", new Date("2026-12-06T10:00:00Z")).toISOString()).toBe("2026-11-29T17:00:00.000Z"));
});

describe("normalizePolicy", () => {
  it("chuẩn hoá giới hạn, bỏ ô trống", () => {
    const { value } = normalizePolicy({ limits: { day: { runs: "3", tokens: "" }, month: { cost_usd: "12.345" } } });
    expect(value!.limits).toEqual({ day: { runs: 3 }, week: {}, month: { cost_usd: 12.35 } });
    expect(value!.projectScope).toBe("all");
  });
  it("từ chối số âm, phạm vi rỗng, mã dự án sai", () => {
    expect(normalizePolicy({ limits: { day: { calls: -1 } } }).error).toBeTruthy();
    expect(normalizePolicy({ projectScope: "list", projectIds: [] }).error).toBeTruthy();
    expect(normalizePolicy({ projectScope: "list", projectIds: ["x"] }).error).toBeTruthy();
  });
});

describe("firstExceeded", () => {
  const limits = { day: { runs: 2 }, week: { tokens: 1000 }, month: {} };
  it("chưa chạm", () => expect(firstExceeded(limits, { day: used({ runs: 1 }), week: used({ tokens: 10 }), month: used() })).toBeNull());
  it("tạo thêm lượt chạy vượt trần ngày", () => expect(firstExceeded(limits, { day: used({ runs: 2 }), week: used(), month: used() }, { runs: 1 })).toMatchObject({ period: "day", metric: "runs" }));
  it("lệnh gọi bị chặn khi token tuần đã chạm trần", () => expect(firstExceeded(limits, { day: used(), week: used({ tokens: 1000 }), month: used() })).toMatchObject({ period: "week", metric: "tokens" }));
});
