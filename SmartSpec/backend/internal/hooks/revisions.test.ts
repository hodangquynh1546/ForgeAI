import { contentHash, stripMeta, touchesContent } from "./revisions";

describe("lịch sử nội dung use case / test case", () => {
  it("bỏ mã, mốc thời gian và trạng thái chạy khỏi bản chụp", () => {
    const tc = stripMeta("testcase", { _id: "a", project_id: "p", version_id: "v", lineage_id: "l", title: "Đăng nhập", steps: [{ n: 1 }], status: "passed", executed_at: new Date(), updatedAt: new Date() });
    expect(tc).toEqual({ title: "Đăng nhập", steps: [{ n: 1 }] });
    const uc = stripMeta("usecase", { _id: "a", name: "UC", implementation: { status: "DONE" }, audit: { updated_at: 1 } });
    expect(uc).toEqual({ name: "UC" });
  });

  it("mã băm không phụ thuộc thứ tự khoá", () => {
    expect(contentHash({ a: 1, b: { c: 2, d: 3 } })).toBe(contentHash({ b: { d: 3, c: 2 }, a: 1 }));
    expect(contentHash({ a: 1 })).not.toBe(contentHash({ a: 2 }));
  });

  it("bỏ qua lần ghi chỉ chạm trường không phải nội dung", () => {
    expect(touchesContent("usecase", { $set: { implementation: {} } })).toBe(false);
    expect(touchesContent("usecase", { $set: { "implementation.status": "DONE", "audit.updated_at": 1 } })).toBe(false);
    expect(touchesContent("testcase", { $set: { status: "failed", actual_result: "x", review: null } })).toBe(false);
    expect(touchesContent("usecase", { $set: { name: "Mới" } })).toBe(true);
    expect(touchesContent("testcase", { title: "Mới" })).toBe(true);
    expect(touchesContent("usecase", undefined)).toBe(true);
  });
});
