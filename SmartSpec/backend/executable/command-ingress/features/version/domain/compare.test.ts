import { diffCollections, display } from "./compare";

describe("so sánh phiên bản", () => {
  const F = { name: "Tên", main_flow: "Luồng chính", priority: "Độ ưu tiên" };

  it("khớp theo lineage_id, tìm thêm / bớt / đổi", () => {
    const a = [
      { _id: "a1", name: "Đăng nhập", main_flow: [{ step: 1, action: "Nhập" }], priority: "high" },
      { _id: "a2", name: "Đăng xuất", priority: "low" },
      { _id: "a3", name: "Xoá", priority: "low" },
    ];
    const b = [
      { _id: "b1", lineage_id: "a1", name: "Đăng nhập", main_flow: [{ _id: "x", step: 1, action: "Nhập" }], priority: "medium" },
      { _id: "b2", lineage_id: "a2", name: "Đăng xuất", priority: "low" },
      { _id: "b4", name: "Mới", priority: "low" },
    ];
    const r = diffCollections(a, b, F, "name");
    expect(r.added.map((x) => x.name)).toEqual(["Mới"]);
    expect(r.removed.map((x) => x.name)).toEqual(["Xoá"]);
    expect(r.unchanged).toBe(1);
    expect(r.changed).toHaveLength(1);
    expect(r.changed[0].fields).toEqual([{ field: "priority", label: "Độ ưu tiên", before: "high", after: "medium" }]);
  });

  it("không khớp được theo lineage thì khớp theo tên (không phân biệt hoa thường)", () => {
    const r = diffCollections([{ _id: "a1", name: "Tìm kiếm" }], [{ _id: "z", name: "tìm kiếm " }], { name: "Tên" }, "name");
    expect(r.added).toHaveLength(0);
    expect(r.removed).toHaveLength(0);
  });

  it("hiển thị bước và tác nhân dễ đọc", () => {
    expect(display([{ step: 1, action: "Bấm", expected_result: "Mở" }, { action: "Lưu" }])).toBe("1. Bấm → Mở\n2. Lưu");
    expect(display({ name: "Khách" })).toBe("Khách");
    expect(display(undefined)).toBe("");
  });
});
