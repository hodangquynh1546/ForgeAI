import { checkSpecQuality } from "./quality";

const good = { _id: "u1", name: "Đăng nhập", actor: { name: "Người dùng" }, main_flow: [{ action: "Nhập" }], preconditions: ["Có tài khoản"], postconditions: ["Vào trang chủ"] };

describe("kiểm tra chất lượng đặc tả", () => {
  it("đặc tả đầy đủ không có lỗi, điểm 100", () => {
    const r = checkSpecQuality({
      usecases: [good],
      testcases: [{ _id: "t1", title: "OK", source_requirement_ids: ["u1"], steps: [{ action: "a", expected_result: "b" }], database_tables: ["users"] }],
      tables: ["users"],
    });
    expect(r.issues).toEqual([]);
    expect(r.score).toBe(100);
  });

  it("bắt use case thiếu phần, trùng tên, chưa test", () => {
    const r = checkSpecQuality({ usecases: [good, { _id: "u2", name: "đăng nhập ", main_flow: [] }], testcases: [], tables: [] });
    const codes = r.issues.map((i) => `${i.target.id}:${i.code}`);
    expect(codes).toEqual(expect.arrayContaining(["u2:uc_no_actor", "u2:uc_no_main_flow", "u1:uc_duplicate_name", "u2:uc_duplicate_name", "u1:uc_untested"]));
    expect(r.issues[0].severity).toBe("error");
    expect(r.score).toBeLessThan(100);
  });

  it("test case khớp use case qua lineage_id; bắt nguồn mất, bảng lạ, bảng không dùng", () => {
    const r = checkSpecQuality({
      usecases: [{ ...good, _id: "u9", lineage_id: "u1" }],
      testcases: [
        { _id: "t1", title: "A", source_requirement_ids: ["u1"], steps: [{ action: "a" }], expected_results: "ok", database_tables: ["Users"] },
        { _id: "t2", title: "B", source_requirement_ids: ["gone"], steps: [], database_tables: ["ghost"] },
      ],
      tables: ["users", "orders"],
    });
    const codes = r.issues.map((i) => `${i.target.id ?? i.target.name}:${i.code}`);
    expect(codes).not.toContain("u9:uc_untested");
    expect(codes).toEqual(expect.arrayContaining(["t2:tc_missing_source", "t2:tc_no_steps", "t2:tc_unknown_table", "orders:table_unused"]));
    expect(codes).not.toContain("users:table_unused");
  });
});
