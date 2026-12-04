import env from "../../../utils/env";
import { callWorkAs } from "../../core/workClient";
import { latestSpecVersion, lineageOf, usecaseLines, usecasesOf } from "./requirements";
import { usecaseIssues } from "./progress";
import { workProjectsOf } from "./service";

/**
 * "Tạo story cho use case chưa có task" (thay việc ForgeBridge tự tạo story cho mỗi use case mới, không cần AI): mỗi
 * use case của phiên bản đặc tả mới nhất chưa có task nào gắn với nó → một USER_STORY gắn use case + phiên bản, nội dung
 * là văn bản chuẩn hoá của use case. Gọi bằng token của người bấm (module Công việc kiểm quyền tạo việc).
 */
export function storyFromUsecase(uc: any, version: string): { type: "USER_STORY"; title: string; description: string; acceptanceCriteria: string; usecaseId: string; specVersion: string; priority: string } {
  const lines = usecaseLines(uc);
  const flow = (Array.isArray(uc.main_flow) ? uc.main_flow : []).map((s: any, i: number) => `${s.step ?? i + 1}. ${[s.actor, s.action].filter(Boolean).join(": ")}${s.expected_result ? ` → ${s.expected_result}` : ""}`);
  const pr = String(uc.priority ?? "").toLowerCase();
  return {
    type: "USER_STORY",
    title: String(uc.name ?? "Use case").trim().slice(0, 255),
    description: [`Use case **${String(uc.name ?? "").trim()}** (đặc tả phiên bản ${version}).`, "", ...lines.map((l) => `- ${l}`)].join("\n").slice(0, 10_000),
    acceptanceCriteria: (flow.length ? ["Luồng chính hoạt động đúng:", ...flow] : [`Đáp ứng mục tiêu: ${uc.goal ?? ""}`]).join("\n").slice(0, 10_000),
    usecaseId: lineageOf(uc),
    specVersion: version,
    priority: pr === "high" || pr === "critical" ? "HIGH" : pr === "low" ? "LOW" : "MEDIUM",
  };
}

export class StoryError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    Object.setPrototypeOf(this, StoryError.prototype); // giữ instanceof (nếu không route trả 500 thay vì mã lỗi)
  }
}

export async function createMissingStories(userId: string, bearer: string, projectId: string, only?: string[]) {
  const row = (await workProjectsOf(userId)).find((p) => p.projectId === projectId);
  if (!row?.workProjectId) throw new StoryError(409, "WORK_NOT_LINKED", "Dự án chưa có dự án ở mục Công việc");
  const spec = await latestSpecVersion(projectId);
  if (!spec) throw new StoryError(409, "NO_SPEC", "Chưa có phiên bản đặc tả hoàn tất");
  const issues = await usecaseIssues(projectId);
  if (!issues) {
    // Chế độ Bridge: ForgeBridge tự tạo story cho mỗi use case (vài giây sau khi ghi), API này của Công việc chỉ có ở chế độ Lõi.
    if (env.WORKHUB_ENABLED) throw new StoryError(409, "BRIDGE_MODE", "Hệ thống đang chạy chế độ Bridge: mỗi use case tự có story ở mục Công việc vài giây sau khi ghi, không cần tạo thêm. Xem bằng danh sách task.");
    throw new StoryError(502, "WORK_UNAVAILABLE", "Không đọc được task của use case ở mục Công việc");
  }
  const covered = new Set(issues.map((i: any) => i.spec?.usecaseId).filter(Boolean));
  const created: Array<{ usecaseId: string; key: string; id: string }> = [];
  const failed: Array<{ usecaseId: string; error: string }> = [];
  for (const [lineage, uc] of Array.from((await usecasesOf(spec.id)).entries())) {
    if (covered.has(lineage) || (only?.length && !only.includes(lineage))) continue;
    const r = await callWorkAs(bearer, "POST", `/api/projects/${row.workProjectId}/issues`, storyFromUsecase(uc, spec.number));
    if (r.ok) created.push({ usecaseId: lineage, key: r.body.key, id: String(r.body.id) });
    else failed.push({ usecaseId: lineage, error: r.body?.detail ?? `HTTP ${r.status}` });
    if (r.status === 403) break; // không có quyền tạo việc: dừng luôn
  }
  return { specVersion: spec.number, created, failed };
}
