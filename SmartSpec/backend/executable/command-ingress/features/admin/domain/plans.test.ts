import { DEFAULT_PLANS, normalizePlan, quotePrice } from "./plans";

const pr = { currency: "VND", usdRate: 25000, baseFee: 49000, pricePerProject: 20000, unlimitedProjectsPrice: 400000, aiMarkup: 1.5, aiUnlimitedPrice: 500000 };

describe("gói tài khoản", () => {
  it("tính giá: phí nền + dự án + trần AI × tỷ giá × hệ số, làm tròn nghìn đồng", () => {
    const q = quotePrice({ maxProjects: 5, aiEnabled: true, limits: { day: {}, week: {}, month: { cost_usd: 10 } } }, pr);
    expect(q.lines.map((l) => l.amount)).toEqual([49000, 100000, 375000]);
    expect(q.total).toBe(524000);
  });
  it("không giới hạn dự án / AI không trần / tắt AI", () => {
    expect(quotePrice({ maxProjects: null, aiEnabled: true, limits: { day: {}, week: {}, month: {} } }, pr).total).toBe(49000 + 400000 + 500000);
    expect(quotePrice({ maxProjects: 1, aiEnabled: false }, pr).total).toBe(49000 + 20000);
  });
  it("kiểm tra dữ liệu gói", () => {
    expect(normalizePlan({ name: "" }).error).toBeTruthy();
    expect(normalizePlan({ name: "X", monthlyPrice: -1 }).error).toBeTruthy();
    expect(normalizePlan({ name: "X", maxProjects: 2.5 }).error).toBeTruthy();
    const ok = normalizePlan({ name: " Gói A ", monthlyPrice: "150000", maxProjects: "", limits: { month: { cost_usd: "7.456", calls: "12.9" } } });
    expect(ok.value).toMatchObject({ name: "Gói A", monthlyPrice: 150000, maxProjects: null, aiEnabled: true, limits: { month: { cost_usd: 7.46, calls: 12 } } });
  });
  it("có sẵn Basic, Premium, Pro với giá tăng dần", () => {
    expect(DEFAULT_PLANS.map((p) => p.name)).toEqual(["Basic", "Premium", "Pro"]);
    expect(DEFAULT_PLANS[0].monthlyPrice).toBeLessThan(DEFAULT_PLANS[1].monthlyPrice);
  });
});
