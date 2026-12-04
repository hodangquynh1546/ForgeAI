import { Types } from "mongoose";

// Bộ lọc mà LogModel.find nhận được ở lần gọi gần nhất.
let lastFilter: any = null;
const chain = { populate: () => chain, sort: () => chain, skip: () => chain, limit: () => chain, lean: async () => [] };

jest.mock("../../../../../internal/model/log", () => ({
  __esModule: true,
  default: { find: (f: any) => { lastFilter = f; return chain; }, countDocuments: async () => 0 },
}));
const OWNER = new Types.ObjectId();
const PROJECT = new Types.ObjectId();
jest.mock("../../../../../internal/model/project", () => ({
  __esModule: true,
  default: { findById: async () => ({ _id: PROJECT, members: [{ user_id: OWNER, status: "accepted", role: "owner" }] }) },
}));
jest.mock("../../../../../internal/model/user", () => ({
  __esModule: true,
  default: { findById: () => ({ lean: async () => ({ system_role: "PARTICIPANT" }), then: (r: any) => r({ system_role: "PARTICIPANT" }) }), find: () => ({ select: () => ({ limit: () => ({ lean: async () => [] }) }) }) },
}));
jest.mock("./log.socket.service", () => ({ logSocketService: { emit: () => undefined } }));

import { LogService } from "./service";

describe("LogService: bộ lọc không bị rơi mất", () => {
  const svc = new LogService();
  beforeEach(() => { lastFilter = null; });

  it("nhật ký dự án chỉ lấy log của dự án đó", async () => {
    const r = await svc.getProjectLogs(String(OWNER), String(PROJECT));
    expect(r.code).toBe(200);
    expect(String(lastFilter.project_id)).toBe(String(PROJECT));
  });

  it("hoạt động cá nhân chỉ lấy log của chính người dùng", async () => {
    await svc.getUserActivityLogs(String(OWNER));
    expect(String(lastFilter.user_id)).toBe(String(OWNER));
  });

  it("log sinh dữ liệu không kèm dự án: người thường bị từ chối", async () => {
    const r = await svc.getOutputLogs(String(OWNER), "databases");
    expect(r.code).toBe(400);
    expect(lastFilter).toBeNull();
  });

  it("giá trị lọc mã không hiểu được thì báo lỗi, không bỏ qua", async () => {
    const r = await svc.queryLogs({ user_id: { $ne: null } });
    expect(r.code).toBe(400);
    expect(lastFilter).toBeNull();
  });
});
