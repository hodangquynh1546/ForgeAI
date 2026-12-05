import { Types } from "mongoose";
import logger from "../../../../../lib/logger";
import Testcase from "../../../../../internal/model/testcase";

/**
 * Test case "cần xem lại": khi use case nguồn đổi phần ảnh hưởng tới kiểm thử (luồng, điều kiện, quy tắc…) hoặc bị xoá,
 * các test case trỏ tới nó (`source_requirement_ids` = `_id` hoặc `lineage_id`) được đánh dấu `review.needed`.
 * Người dùng bấm "Đã xem lại" (hoặc sửa test case) để gỡ. Ghi thẳng bằng driver (không chạy hook đồng bộ thiết kế:
 * cờ này không thuộc tài liệu gửi sang Công việc).
 */

/** Trường use case mà đổi thì test case có thể sai (nhãn tiếng Việt để hiện lý do). */
export const TEST_RELEVANT_FIELDS: Record<string, string> = {
  name: "tên",
  goal: "mục tiêu",
  actor: "tác nhân",
  preconditions: "tiền điều kiện",
  main_flow: "luồng chính",
  alternative_flows: "luồng thay thế",
  exceptions: "ngoại lệ",
  postconditions: "hậu điều kiện",
  rules: "quy tắc nghiệp vụ",
  inputs: "đầu vào",
  outputs: "đầu ra",
  non_functional_constraints: "ràng buộc phi chức năng",
};

/** Bỏ trường kỹ thuật (_id, id sinh tự động) để so nội dung. */
function canon(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === "object") {
    if (typeof (v as any).toHexString === "function") return String(v);
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as object).sort()) {
      if (k === "_id" || k === "id" || k === "__v") continue;
      const x = canon((v as any)[k]);
      if (x === undefined || x === "" || (Array.isArray(x) && !x.length)) continue;
      out[k] = x;
    }
    return out;
  }
  return typeof v === "string" ? v.trim() : v;
}

/** Thiếu, chuỗi rỗng, mảng/đối tượng rỗng đều coi là "không có". */
const empty = (v: unknown) =>
  v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length) || (typeof v === "object" && v && !Array.isArray(v) && !Object.keys(v).length) ? null : v;

/** Các trường liên quan kiểm thử đã đổi giữa hai bản use case (nhãn tiếng Việt), rỗng nếu không có. */
export function testRelevantChanges(before: any, after: any): string[] {
  const changed: string[] = [];
  for (const [field, label] of Object.entries(TEST_RELEVANT_FIELDS)) {
    const a = field === "actor" ? before?.actor?.name : before?.[field];
    const b = field === "actor" ? after?.actor?.name : after?.[field];
    if (JSON.stringify(empty(canon(a))) !== JSON.stringify(empty(canon(b)))) changed.push(label);
  }
  return changed;
}

const keysOf = (uc: any) => [uc?._id, uc?.lineage_id].filter(Boolean).map(String);

/** Đánh dấu test case của phiên bản trỏ tới use case này. Không bao giờ làm hỏng việc sửa use case. Trả số test case. */
export async function flagTestcasesForReview(
  versionId: string,
  usecase: any,
  reason: { kind: "changed" | "deleted"; fields?: string[] },
): Promise<number> {
  try {
    const keys = keysOf(usecase);
    if (!keys.length) return 0;
    const message =
      reason.kind === "deleted"
        ? `Use case "${usecase.name}" đã bị xoá`
        : `Use case "${usecase.name}" đổi ${(reason.fields ?? []).join(", ")}`;
    const r = await Testcase.collection.updateMany(
      { version_id: new Types.ObjectId(String(versionId)), source_requirement_ids: { $in: keys } },
      { $set: { review: { needed: true, reason: message, usecase_name: usecase.name, kind: reason.kind, fields: reason.fields ?? [], flagged_at: new Date() } } },
    );
    return r.modifiedCount ?? 0;
  } catch (e: any) {
    logger.warn(`flag testcases for review failed: ${e?.message ?? e}`);
    return 0;
  }
}

/** Gỡ cờ (người dùng xác nhận đã xem lại). */
export async function clearReview(testcaseIds: string[], userId: string): Promise<number> {
  const ids = testcaseIds.filter((x) => /^[a-f0-9]{24}$/i.test(String(x))).map((x) => new Types.ObjectId(String(x)));
  if (!ids.length) return 0;
  const r = await Testcase.collection.updateMany(
    { _id: { $in: ids }, "review.needed": true },
    { $set: { "review.needed": false, "review.cleared_at": new Date(), "review.cleared_by": new Types.ObjectId(String(userId)) } },
  );
  return r.modifiedCount ?? 0;
}
