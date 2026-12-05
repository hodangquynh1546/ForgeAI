import { describe, expect, it, jest } from "@jest/globals";
jest.mock("../../../../../internal/model/testcase", () => ({ __esModule: true, default: {} }));
import { testRelevantChanges } from "./review";

const base = {
  name: "Đăng nhập", goal: "Vào hệ thống", actor: { id: "a1", name: "Khách" }, description: "mô tả",
  main_flow: [{ _id: "x", step: 1, actor: "Khách", action: "Nhập email", expected_result: "OK" }],
  rules: [{ id: "R1", description: "Khoá sau 5 lần" }], priority: "high",
};

describe("testRelevantChanges", () => {
  it("không đổi gì (kể cả _id/id sinh lại, khoảng trắng, mảng rỗng ↔ thiếu) → rỗng", () => {
    const after = { ...base, main_flow: [{ _id: "y", step: 1, actor: "Khách", action: "Nhập email ", expected_result: "OK" }], postconditions: [] };
    expect(testRelevantChanges(base, after)).toEqual([]);
  });
  it("đổi mô tả hay độ ưu tiên không cần xem lại test", () => {
    expect(testRelevantChanges(base, { ...base, description: "khác", priority: "low" })).toEqual([]);
  });
  it("đổi luồng chính, quy tắc, tác nhân → liệt kê nhãn tiếng Việt", () => {
    const after = { ...base, actor: { id: "a2", name: "Thành viên" }, main_flow: [...base.main_flow, { step: 2, action: "Bấm Đăng nhập" }], rules: [] };
    expect(testRelevantChanges(base, after)).toEqual(["tác nhân", "luồng chính", "quy tắc nghiệp vụ"]);
  });
  it("đổi id của tác nhân nhưng giữ tên → không tính", () => {
    expect(testRelevantChanges(base, { ...base, actor: { id: "khac", name: "Khách" } })).toEqual([]);
  });
});
