import { describe, expect, it, jest } from "@jest/globals";

const byVersion: Record<string, any[]> = {
  v1: [
    { _id: "a1", lineage_id: "L-order", name: "Đặt hàng", goal: "Mua", main_flow: [{ step: 1, actor: "Khách", action: "Nhập địa chỉ" }] },
    { _id: "a2", lineage_id: "L-report", name: "Báo cáo", goal: "Xem" },
    { _id: "a3", lineage_id: "L-same", name: "Đăng nhập" },
  ],
};
jest.mock("../../../../../internal/model/usecase", () => ({
  __esModule: true,
  default: { find: (q: any) => ({ lean: async () => byVersion[q.version_id] ?? [] }) },
}));
jest.mock("../../../../../internal/model/project", () => ({ __esModule: true, default: {} }));
jest.mock("../../../../../internal/model/version", () => ({ __esModule: true, default: {} }));
jest.mock("../../core/workClient", () => ({ callWork: async () => ({ ok: true, status: 200 }) }));
jest.mock("../../core/events", () => ({ eventsEnabled: () => false }));

import { changesSince, diffLines, fingerprint, usecaseLines } from "./requirements";

describe("requirement changes", () => {
  it("reads a use case as stable lines", () => {
    expect(usecaseLines({ name: " Đặt hàng ", goal: "Mua", main_flow: [{ step: 2, actor: "Khách", action: "Chọn", expected_result: "OK" }], rules: [{ id: "R1", description: "Tối đa 10" }], _id: "x", updatedAt: new Date() }))
      .toEqual(["Tên: Đặt hàng", "Mục tiêu: Mua", "Bước 2: Khách: Chọn", "Bước 2 kết quả: OK", "Quy tắc R1: Tối đa 10"]);
    // technical fields (ids, timestamps) never change the fingerprint
    expect(fingerprint({ name: "A", _id: "1", updatedAt: 1 })).toBe(fingerprint({ name: "A", _id: "2", updatedAt: 2 }));
  });

  it("diffs line by line", () => {
    expect(diffLines(["a", "b", "c"], ["a", "x", "c", "d"])).toBe("- b\n+ x\n+ d");
    expect(diffLines([], ["n"])).toBe("+ n");
    expect(diffLines(["same"], ["same"])).toBe("");
  });

  it("reports changed and removed use cases since the baseline, not new ones", async () => {
    const baseline = {
      version_id: "v1",
      hashes: Object.fromEntries(byVersion.v1.map((u) => [u.lineage_id, fingerprint(u)])),
    };
    const current = new Map<string, any>([
      ["L-order", { lineage_id: "L-order", name: "Đặt hàng", goal: "Mua", main_flow: [{ step: 1, actor: "Khách", action: "Chọn địa chỉ đã lưu" }] }],
      ["L-same", { lineage_id: "L-same", name: "Đăng nhập", _id: "new-id" }],
      ["L-new", { lineage_id: "L-new", name: "Mới" }],
    ]);
    const changes = await changesSince(baseline, current);
    expect(changes).toEqual([
      { usecaseId: "L-order", name: "Đặt hàng", removed: false, diff: "- Bước 1: Khách: Nhập địa chỉ\n+ Bước 1: Khách: Chọn địa chỉ đã lưu" },
      { usecaseId: "L-report", name: "Báo cáo", removed: true, diff: "- Tên: Báo cáo\n- Mục tiêu: Xem" },
    ]);
  });
});
