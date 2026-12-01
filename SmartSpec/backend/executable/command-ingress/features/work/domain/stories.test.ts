import { describe, expect, it, jest } from "@jest/globals";

const calls: any[] = [];
jest.mock("../../../../../internal/model/usecase", () => ({ __esModule: true, default: { find: () => ({ lean: async () => [
  { _id: "u1", lineage_id: "L-login", name: "Đăng nhập", goal: "Vào hệ thống", priority: "high", main_flow: [{ step: 1, actor: "Khách", action: "Nhập email", expected_result: "Vào trang chủ" }] },
  { _id: "u2", lineage_id: "L-pay", name: "Thanh toán", goal: "Trả tiền", priority: "low" },
] }) } }));
jest.mock("../../../../../internal/model/project", () => ({ __esModule: true, default: {} }));
jest.mock("../../../../../internal/model/version", () => ({ __esModule: true, default: { findOne: () => ({ sort: () => ({ select: () => ({ lean: async () => ({ _id: "v3", version_number: "1.3" }) }) }) }) } }));
jest.mock("./progress", () => ({ usecaseIssues: async () => [{ id: "i9", spec: { usecaseId: "L-pay" } }] }));
jest.mock("./service", () => ({ workProjectsOf: async () => [{ projectId: "p1", workProjectId: "w1" }] }));
jest.mock("../../core/workClient", () => ({
  callWork: async () => ({ ok: true, status: 200 }),
  callWorkAs: async (_b: string, method: string, path: string, body: any) => { calls.push({ method, path, body }); return { ok: true, status: 201, body: { id: "new1", key: "SHOP-1" } }; },
}));
jest.mock("../../core/events", () => ({ eventsEnabled: () => false }));

import { createMissingStories, storyFromUsecase } from "./stories";

describe("story từ use case", () => {
  it("gắn use case + phiên bản, tiêu chí từ luồng chính, độ ưu tiên theo use case", () => {
    const s = storyFromUsecase({ lineage_id: "L-login", name: " Đăng nhập ", goal: "Vào", priority: "high", main_flow: [{ step: 1, actor: "Khách", action: "Nhập email", expected_result: "OK" }] }, "1.3");
    expect(s).toMatchObject({ type: "USER_STORY", title: "Đăng nhập", usecaseId: "L-login", specVersion: "1.3", priority: "HIGH" });
    expect(s.description).toContain("đặc tả phiên bản 1.3");
    expect(s.acceptanceCriteria).toContain("1. Khách: Nhập email → OK");
  });
  it("chỉ tạo cho use case chưa có task", async () => {
    const r = await createMissingStories("u", "Bearer x", "p1");
    expect(r.specVersion).toBe("1.3");
    expect(r.created).toEqual([{ usecaseId: "L-login", key: "SHOP-1", id: "new1" }]);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: "POST", path: "/api/projects/w1/issues", body: { usecaseId: "L-login", specVersion: "1.3" } });
  });
});
