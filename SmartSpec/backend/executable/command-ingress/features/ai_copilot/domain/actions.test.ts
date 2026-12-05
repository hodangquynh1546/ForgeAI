import { describe, expect, it } from "@jest/globals";
import { describeAction, parseActions, pickFields, stripActionBlocks, validateAction } from "./actions";

const ID = "6b136efb36dbf273e73d88a5";

describe("Trợ lý AI: đề xuất thao tác", () => {
  it("tách khối forgeai-action (một đề xuất hoặc mảng), bỏ khối sai và mục tiêu không hỗ trợ", () => {
    const text = [
      "Tôi đề xuất:",
      '```forgeai-action\n{"type":"create","target":"usecase","summary":"Thêm đăng xuất","data":{"name":"Đăng xuất","main_flow":[{"action":"Bấm Đăng xuất"}]}}\n```',
      '```forgeai-action\n[{"type":"DELETE","target":"test_case","targetId":"' + ID + '"},{"type":"create","target":"table","data":{}}]\n```',
      "```forgeai-action\n{không phải json}\n```",
      '```json\n{"type":"update","target":"testcase","targetId":"' + ID + '","data":{"priority":"high"}}\n```',
    ].join("\n");
    const a = parseActions(text);
    expect(a.map((x) => `${x.type}:${x.target}`)).toEqual(["create:usecase", "delete:testcase", "update:testcase"]);
    expect(a[0].summary).toBe("Thêm đăng xuất");
    expect(stripActionBlocks(text)).toContain("Tôi đề xuất:");
    expect(stripActionBlocks(text)).not.toContain("forgeai-action");
  });

  it("kiểm tra use case: tên + luồng chính khi tạo, mã khi sửa/xoá, độ ưu tiên hợp lệ", () => {
    expect(validateAction({ type: "create", target: "usecase", data: { name: "A" } })).toContain("Use case mới cần ít nhất một bước trong luồng chính");
    expect(validateAction({ type: "create", target: "usecase", data: { name: "A", main_flow: [{ action: "" }] } })).toContain("Bước 1 của luồng chính thiếu nội dung (action)");
    expect(validateAction({ type: "update", target: "usecase", targetId: "abc", data: { goal: "x" } })).toContain("Thiếu mã của mục cần sửa/xoá (targetId)");
    expect(validateAction({ type: "update", target: "usecase", targetId: ID, data: { priority: "urgent" } })).toHaveLength(1);
    expect(validateAction({ type: "update", target: "usecase", targetId: ID, data: { name: "  " } })).toContain("Tên use case không được để trống");
    expect(validateAction({ type: "delete", target: "usecase", targetId: ID })).toEqual([]);
    expect(validateAction({ type: "create", target: "usecase", data: { name: "A", main_flow: [{ action: "Mở" }] } })).toEqual([]);
  });

  it("kiểm tra test case: tiêu đề + bước khi tạo, loại test và độ ưu tiên theo schema", () => {
    expect(validateAction({ type: "create", target: "testcase", data: { title: "T" } })).toContain("Test case mới cần ít nhất một bước");
    expect(validateAction({ type: "create", target: "testcase", data: { title: "T", steps: [{ action: "a" }], test_type: "e2e" } })).toHaveLength(1);
    expect(validateAction({ type: "update", target: "testcase", targetId: ID, data: { priority: "critical" } })).toEqual([]);
  });

  it("chỉ giữ trường được phép ghi, đánh số bước, actor chuỗi thành object", () => {
    const uc = pickFields("usecase", { name: "A", actor: "Khách", implementation: { status: "DONE" }, version_id: "x", _id: "y" });
    expect(uc).toEqual({ name: "A", actor: { name: "Khách" } });
    const tc = pickFields("testcase", { title: "T", status: "passed", bug: {}, steps: [{ action: "a" }, { action: "b", step_number: 7 }] });
    expect(tc).toEqual({ title: "T", steps: [{ action: "a", step_number: 1 }, { action: "b", step_number: 7 }] });
  });

  it("mô tả tiếng Việt cho nhật ký", () => {
    expect(describeAction({ type: "delete", target: "testcase" }, "Đăng nhập sai")).toBe('xoá test case "Đăng nhập sai"');
  });
});
