import { Types } from "mongoose";
import Usecase from "../../../../../internal/model/usecase";
import Testcase from "../../../../../internal/model/testcase";
import Database from "../../../../../internal/model/database";

/**
 * Kiểm tra chất lượng đặc tả của một phiên bản, không dùng AI (hàm thuần `checkSpecQuality`, có test ở quality.test.ts):
 * use case thiếu tác nhân / luồng chính / tiền điều kiện, trùng tên, chưa có test case; test case không gắn use case,
 * trỏ tới use case không còn, thiếu bước; bảng CSDL không test case nào dùng, test case dùng bảng không có trong thiết kế.
 */
export type Severity = "error" | "warning" | "info";
export interface QualityIssue {
  severity: Severity;
  code: string;
  message: string;
  target: { kind: "usecase" | "testcase" | "table"; id?: string; name: string };
}

/** Có nội dung: chuỗi khác rỗng, mảng có phần tử có nội dung, object có ít nhất một giá trị có nội dung. */
const has = (v: any): boolean =>
  Array.isArray(v) ? v.some(has) : typeof v === "string" ? v.trim() !== "" : v && typeof v === "object" ? Object.values(v).some(has) : v != null;
const norm = (s: any) => String(s ?? "").trim().toLowerCase();
const WEIGHT: Record<Severity, number> = { error: 5, warning: 2, info: 0.5 };

export function checkSpecQuality(input: { usecases: any[]; testcases: any[]; tables: string[] }) {
  const { usecases, testcases, tables } = input;
  const issues: QualityIssue[] = [];
  const uc = (u: any) => ({ kind: "usecase" as const, id: String(u._id), name: u.name || "(chưa đặt tên)" });
  const tc = (t: any) => ({ kind: "testcase" as const, id: String(t._id), name: t.title || "(chưa đặt tiêu đề)" });

  // use case → các khoá mà test case có thể trỏ tới
  const keyToUc = new Map<string, any>();
  for (const u of usecases) for (const k of [u._id, u.lineage_id].filter(Boolean)) keyToUc.set(String(k), u);
  const tested = new Set<any>();
  for (const t of testcases) for (const id of t.source_requirement_ids ?? []) if (keyToUc.has(String(id))) tested.add(keyToUc.get(String(id)));

  const byName = new Map<string, any[]>();
  for (const u of usecases) {
    const n = norm(u.name);
    if (n) byName.set(n, [...(byName.get(n) ?? []), u]);
    if (!has(u.actor?.name ?? u.actor)) issues.push({ severity: "warning", code: "uc_no_actor", message: "Use case chưa có tác nhân", target: uc(u) });
    if (!has(u.main_flow)) issues.push({ severity: "error", code: "uc_no_main_flow", message: "Use case chưa có luồng chính", target: uc(u) });
    else if ((u.main_flow as any[]).some((s) => !has(s?.action))) issues.push({ severity: "warning", code: "uc_empty_step", message: "Có bước trong luồng chính chưa ghi hành động", target: uc(u) });
    if (!has(u.preconditions)) issues.push({ severity: "info", code: "uc_no_preconditions", message: "Use case chưa có tiền điều kiện", target: uc(u) });
    if (!has(u.postconditions)) issues.push({ severity: "info", code: "uc_no_postconditions", message: "Use case chưa có hậu điều kiện", target: uc(u) });
    if (!tested.has(u)) issues.push({ severity: "warning", code: "uc_untested", message: "Use case chưa có test case nào", target: uc(u) });
  }
  for (const list of Array.from(byName.values())) {
    if (list.length > 1) for (const u of list) issues.push({ severity: "error", code: "uc_duplicate_name", message: `Trùng tên với ${list.length - 1} use case khác`, target: uc(u) });
  }

  const tableSet = new Set(tables.map(norm));
  const usedTables = new Set<string>();
  for (const t of testcases) {
    const src: string[] = (t.source_requirement_ids ?? []).map(String);
    if (!src.length) issues.push({ severity: "warning", code: "tc_no_source", message: "Test case chưa gắn với use case nào", target: tc(t) });
    else if (!src.some((id) => keyToUc.has(id))) issues.push({ severity: "error", code: "tc_missing_source", message: "Use case nguồn của test case không còn trong phiên bản", target: tc(t) });
    if (!has(t.steps)) issues.push({ severity: "error", code: "tc_no_steps", message: "Test case chưa có bước nào", target: tc(t) });
    if (!has(t.expected_results) && !(t.steps ?? []).some((s: any) => has(s?.expected_result) || has(s?.expected_immediate_result) || has(s?.verification_points))) {
      issues.push({ severity: "warning", code: "tc_no_expected", message: "Test case chưa ghi kết quả mong đợi", target: tc(t) });
    }
    for (const name of t.database_tables ?? []) {
      usedTables.add(norm(name));
      if (tableSet.size && !tableSet.has(norm(name))) issues.push({ severity: "warning", code: "tc_unknown_table", message: `Dùng bảng "${name}" không có trong thiết kế CSDL`, target: tc(t) });
    }
  }
  if (testcases.length) {
    for (const name of tables) {
      if (!usedTables.has(norm(name))) issues.push({ severity: "info", code: "table_unused", message: "Bảng chưa được test case nào kiểm tra", target: { kind: "table", name } });
    }
  }

  const counts = { error: 0, warning: 0, info: 0 } as Record<Severity, number>;
  for (const i of issues) counts[i.severity]++;
  const items = Math.max(1, usecases.length + testcases.length + tables.length);
  const penalty = issues.reduce((s, i) => s + WEIGHT[i.severity], 0);
  const score = Math.max(0, Math.round(100 - (penalty / items) * 10));
  const order: Record<Severity, number> = { error: 0, warning: 1, info: 2 };
  issues.sort((a, b) => order[a.severity] - order[b.severity]);
  return { score, counts, totals: { usecases: usecases.length, testcases: testcases.length, tables: tables.length }, issues };
}

export async function specQuality(versionId: string) {
  if (!Types.ObjectId.isValid(versionId)) return null;
  const vid = new Types.ObjectId(versionId);
  const [usecases, testcases, dbs] = await Promise.all([
    Usecase.find({ version_id: vid }).select("name lineage_id actor main_flow preconditions postconditions").lean(),
    Testcase.find({ version_id: vid }).select("title source_requirement_ids steps expected_results database_tables").lean(),
    Database.find({ version_id: vid }).select("tables.name").lean(),
  ]);
  const tables = Array.from(new Set((dbs as any[]).flatMap((d) => (d.tables ?? []).map((t: any) => t.name)).filter(Boolean)));
  return checkSpecQuality({ usecases, testcases, tables });
}
