import { Types } from "mongoose";
import Version from "../../../../../internal/model/version";
import Usecase from "../../../../../internal/model/usecase";
import Testcase from "../../../../../internal/model/testcase";

/**
 * So sánh hai phiên bản của một dự án: use case và test case thêm / bớt / đổi (theo từng trường).
 * Mỗi lần nâng phiên bản các mục được sao sang `_id` mới nhưng giữ `lineage_id` (bản gốc: lineage trống → dùng `_id`),
 * nên khớp theo `lineage_id || _id`; mục không khớp được thì thử khớp theo tên.
 */

export const UC_COMPARE_FIELDS: Record<string, string> = {
  name: "Tên", description: "Mô tả", goal: "Mục tiêu", actor: "Tác nhân", priority: "Độ ưu tiên", status: "Trạng thái",
  preconditions: "Tiền điều kiện", main_flow: "Luồng chính", alternative_flows: "Luồng thay thế", exceptions: "Ngoại lệ",
  postconditions: "Hậu điều kiện", rules: "Quy tắc nghiệp vụ", inputs: "Đầu vào", outputs: "Đầu ra",
  non_functional_constraints: "Ràng buộc phi chức năng",
};
export const TC_COMPARE_FIELDS: Record<string, string> = {
  title: "Tiêu đề", description: "Mô tả", test_type: "Loại test", priority: "Độ ưu tiên", preconditions: "Tiền điều kiện",
  steps: "Các bước", expected_results: "Kết quả mong đợi", postconditions: "Hậu điều kiện", database_tables: "Bảng CSDL",
};

/** Giá trị → chữ để hiển thị và so sánh (bỏ _id, bước thành "1. hành động → kết quả"). */
export function display(v: any): string {
  if (v === undefined || v === null || v === "") return "";
  if (Array.isArray(v)) {
    return v
      .map((x, i) => {
        if (x && typeof x === "object") {
          const main = x.action ?? x.name ?? x.description ?? x.title ?? x.condition ?? x.text;
          if (main !== undefined) {
            const extra = x.expected_result ?? x.expected ?? x.result;
            return `${x.step ?? x.step_number ?? i + 1}. ${String(main).trim()}${extra ? ` → ${String(extra).trim()}` : ""}`;
          }
          const { _id, id, __v, ...rest } = x;
          return JSON.stringify(rest);
        }
        return String(x).trim();
      })
      .filter(Boolean)
      .join("\n");
  }
  if (typeof v === "object") return String(v.name ?? JSON.stringify(v));
  return String(v).trim();
}

export interface FieldDiff { field: string; label: string; before: string; after: string }
export interface ItemDiff { id: string; name: string; fields?: FieldDiff[] }

const keyOf = (x: any) => String(x.lineage_id || x._id);

export function diffCollections(a: any[], b: any[], fields: Record<string, string>, nameField: string) {
  const byKey = new Map(a.map((x) => [keyOf(x), x]));
  const byName = new Map(a.map((x) => [String(x[nameField] ?? "").trim().toLowerCase(), x]));
  const matched = new Set<any>();
  const added: ItemDiff[] = [];
  const changed: ItemDiff[] = [];
  let unchanged = 0;
  for (const nb of b) {
    let old = byKey.get(keyOf(nb));
    if (!old || matched.has(old)) {
      const cand = byName.get(String(nb[nameField] ?? "").trim().toLowerCase());
      old = cand && !matched.has(cand) ? cand : undefined;
    }
    if (!old) {
      added.push({ id: String(nb._id), name: nb[nameField] });
      continue;
    }
    matched.add(old);
    const diffs: FieldDiff[] = [];
    for (const [field, label] of Object.entries(fields)) {
      const before = display(old[field]);
      const after = display(nb[field]);
      if (before !== after) diffs.push({ field, label, before, after });
    }
    if (diffs.length) changed.push({ id: String(nb._id), name: nb[nameField], fields: diffs });
    else unchanged++;
  }
  const removed = a.filter((x) => !matched.has(x)).map((x) => ({ id: String(x._id), name: x[nameField] }));
  return { added, removed, changed, unchanged };
}

/** null nếu một trong hai phiên bản không thuộc cùng dự án. `fromId` là bản cũ, `toId` bản mới. */
export async function compareVersions(fromId: string, toId: string) {
  if (!Types.ObjectId.isValid(fromId) || !Types.ObjectId.isValid(toId)) return null;
  const [from, to]: any[] = await Promise.all([
    Version.findById(fromId).select("project_id version_number version_temporary createdAt").lean(),
    Version.findById(toId).select("project_id version_number version_temporary createdAt").lean(),
  ]);
  if (!from || !to || String(from.project_id) !== String(to.project_id)) return null;
  const ucSel = ["name", "lineage_id", ...Object.keys(UC_COMPARE_FIELDS)].join(" ");
  const tcSel = ["title", "lineage_id", ...Object.keys(TC_COMPARE_FIELDS)].join(" ");
  const [ucA, ucB, tcA, tcB] = await Promise.all([
    Usecase.find({ version_id: from._id }).select(ucSel).lean(),
    Usecase.find({ version_id: to._id }).select(ucSel).lean(),
    Testcase.find({ version_id: from._id }).select(tcSel).lean(),
    Testcase.find({ version_id: to._id }).select(tcSel).lean(),
  ]);
  const meta = (v: any) => ({ id: String(v._id), number: v.version_number, draft: !!v.version_temporary, createdAt: v.createdAt });
  return {
    from: meta(from),
    to: meta(to),
    usecases: diffCollections(ucA, ucB, UC_COMPARE_FIELDS, "name"),
    testcases: diffCollections(tcA, tcB, TC_COMPARE_FIELDS, "title"),
  };
}
