/**
 * Đề xuất thao tác của Trợ lý AI (hàm thuần, có test ở actions.test.ts).
 *
 * AI đặt mỗi đề xuất trong một khối ```forgeai-action (hoặc ```json cũ) chứa
 * `{ "type": "create|update|delete", "target": "usecase|testcase", "targetId"?, "summary"?, "data"? }`.
 * Người dùng xem và bấm Áp dụng; máy chủ kiểm tra lại toàn bộ trước khi ghi.
 */
export type ActionType = "create" | "update" | "delete";
export type ActionTarget = "usecase" | "testcase";

export interface AIAction {
  type: ActionType;
  target: ActionTarget;
  targetId?: string;
  summary?: string;
  data?: Record<string, any>;
}

const TYPES: ActionType[] = ["create", "update", "delete"];
const TARGETS: ActionTarget[] = ["usecase", "testcase"];
export const TEST_TYPES = ["unit", "integration", "api", "ui", "performance", "security"];
export const PRIORITIES = ["low", "medium", "high", "critical"];
const UC_PRIORITIES = ["low", "medium", "high"];
const OBJECT_ID = /^[a-f0-9]{24}$/i;
const BLOCK = /```(?:forgeai-action|json)\s*\n?([\s\S]*?)```/g;

/** Các đề xuất hợp lệ về hình thức trong câu trả lời của AI (một khối có thể chứa một đề xuất hoặc một mảng). */
export function parseActions(text: string): AIAction[] {
  const out: AIAction[] = [];
  for (const m of Array.from(String(text ?? "").matchAll(BLOCK))) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(m[1]);
    } catch {
      continue;
    }
    for (const a of Array.isArray(parsed) ? parsed : [parsed]) {
      const n = normalizeAction(a);
      if (n) out.push(n);
    }
  }
  return out;
}

/** Bỏ các khối đề xuất khỏi phần chữ hiển thị (đề xuất được hiện thành thẻ riêng). */
export function stripActionBlocks(text: string): string {
  return String(text ?? "")
    .replace(/```forgeai-action\s*\n?[\s\S]*?```/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function normalizeAction(a: any): AIAction | null {
  if (!a || typeof a !== "object") return null;
  const type = String(a.type ?? "").toLowerCase() as ActionType;
  const target = String(a.target ?? "").toLowerCase().replace(/[\s_-]/g, "") as ActionTarget;
  if (!TYPES.includes(type) || !TARGETS.includes(target)) return null;
  const out: AIAction = { type, target };
  if (a.targetId != null) out.targetId = String(a.targetId);
  if (typeof a.summary === "string") out.summary = a.summary.slice(0, 300);
  if (a.data && typeof a.data === "object" && !Array.isArray(a.data)) out.data = a.data;
  return out;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);

/** Lỗi nghiệp vụ của một đề xuất (rỗng = hợp lệ). Thông điệp tiếng Việt để trả nguyên cho người dùng. */
export function validateAction(a: AIAction): string[] {
  const e: string[] = [];
  if ((a.type === "update" || a.type === "delete") && !OBJECT_ID.test(a.targetId ?? "")) {
    e.push("Thiếu mã của mục cần sửa/xoá (targetId)");
  }
  if (a.type === "delete") return e;
  const d = a.data ?? {};
  if (a.type === "create" && !Object.keys(d).length) e.push("Đề xuất không có nội dung (data)");

  if (a.target === "usecase") {
    if (a.type === "create" && !str(d.name)) e.push("Use case mới cần có tên");
    if ("name" in d && !str(d.name)) e.push("Tên use case không được để trống");
    if (a.type === "create" && !arr(d.main_flow).length) e.push("Use case mới cần ít nhất một bước trong luồng chính");
    arr(d.main_flow).forEach((s: any, i: number) => {
      if (!str(s?.action)) e.push(`Bước ${i + 1} của luồng chính thiếu nội dung (action)`);
    });
    if (d.priority != null && !UC_PRIORITIES.includes(d.priority)) e.push("Độ ưu tiên use case phải là low, medium hoặc high");
  } else {
    if (a.type === "create" && !str(d.title)) e.push("Test case mới cần có tiêu đề");
    if ("title" in d && !str(d.title)) e.push("Tiêu đề test case không được để trống");
    if (a.type === "create" && !arr(d.steps).length) e.push("Test case mới cần ít nhất một bước");
    arr(d.steps).forEach((s: any, i: number) => {
      if (!str(s?.action)) e.push(`Bước ${i + 1} của test case thiếu nội dung (action)`);
    });
    if (d.test_type != null && !TEST_TYPES.includes(d.test_type)) e.push(`Loại test phải là một trong: ${TEST_TYPES.join(", ")}`);
    if (d.priority != null && !PRIORITIES.includes(d.priority)) e.push(`Độ ưu tiên test case phải là một trong: ${PRIORITIES.join(", ")}`);
  }
  return e;
}

/** Trường người dùng/AI được ghi; các trường hệ thống (mã, phiên bản, tiến độ WorkHub, kết quả chạy…) bị bỏ. */
const UC_FIELDS = [
  "name", "type", "level", "status", "priority", "frequency", "description", "goal", "business_reason", "actor", "context", "trigger",
  "preconditions", "main_flow", "alternative_flows", "exceptions", "postconditions", "rules", "non_functional_constraints", "inputs", "outputs",
  "stakeholders",
];
const TC_FIELDS = [
  "title", "description", "objectives", "test_type", "priority", "preconditions", "postconditions", "steps", "expected_results",
  "source_requirement_ids", "database_tables", "database_operations",
];

export function pickFields(target: ActionTarget, data: Record<string, any> = {}): Record<string, any> {
  const allow = target === "usecase" ? UC_FIELDS : TC_FIELDS;
  const out: Record<string, any> = {};
  for (const k of allow) if (data[k] !== undefined) out[k] = data[k];
  if (target === "usecase" && typeof out.actor === "string") out.actor = { name: out.actor };
  if (target === "testcase" && Array.isArray(out.steps)) {
    out.steps = out.steps.map((s: any, i: number) => ({ ...s, step_number: Number(s?.step_number) || i + 1 }));
  }
  return out;
}

const VERB: Record<ActionType, string> = { create: "tạo", update: "sửa", delete: "xoá" };
const NOUN: Record<ActionTarget, string> = { usecase: "use case", testcase: "test case" };
export const describeAction = (a: AIAction, name?: string) => `${VERB[a.type]} ${NOUN[a.target]}${name ? ` "${name}"` : ""}`;
