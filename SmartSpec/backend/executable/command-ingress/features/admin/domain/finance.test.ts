import { describe, expect, it, jest } from "@jest/globals";

for (const m of ["user", "project", "usecase", "testcase", "api_usage", "ai_run", "billing_setting", "revenue_month"]) {
  jest.mock(`../../../../../internal/model/${m}`, () => ({ __esModule: true, default: {} }));
}

import { lastDays, lastMonths, monthKey, monthStart, nextMonth, normalizeBilling, revenueOf } from "./finance";

describe("finance helpers (giờ Việt Nam)", () => {
  it("month keys follow UTC+7", () => {
    expect(monthKey(new Date("2026-11-30T17:30:00Z"))).toBe("2026-12"); // 00:30 ngày 1/12 giờ VN
    expect(monthStart("2026-12").toISOString()).toBe("2026-11-30T17:00:00.000Z");
    expect(nextMonth("2026-12")).toBe("2027-01");
    expect(lastMonths(3, new Date("2027-01-15T00:00:00Z"))).toEqual(["2026-11", "2026-12", "2027-01"]);
    expect(lastDays(2, new Date("2026-12-04T18:00:00Z"))).toEqual(["2026-12-04", "2026-12-05"]);
  });

  it("revenue = per-user price or default, only accounts created before month end", () => {
    const end = monthStart("2027-01");
    const users = [
      { created_at: new Date("2026-10-01"), monthly_price: null },
      { created_at: new Date("2026-12-20"), monthly_price: 500000 },
      { created_at: new Date("2027-01-02"), monthly_price: 900000 },
      { created_at: new Date("2026-11-01"), monthly_price: 0 },
    ];
    expect(revenueOf(users, end, 200000)).toEqual({ revenue: 700000, payingUsers: 2 });
  });

  it("validates billing settings", () => {
    expect(normalizeBilling({ currency: "vnd", defaultPrice: 100000, usdRate: 25000 }).value).toEqual({ currency: "VND", defaultPrice: 100000, usdRate: 25000 });
    expect(normalizeBilling({ currency: "USD", defaultPrice: 10 }).value?.usdRate).toBe(1);
    expect(normalizeBilling({ currency: "EUR" }).error).toBeTruthy();
    expect(normalizeBilling({ currency: "VND", defaultPrice: -1, usdRate: 1 }).error).toBeTruthy();
  });
});
