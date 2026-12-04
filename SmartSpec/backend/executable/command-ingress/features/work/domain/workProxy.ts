import User from "../../../../../internal/model/user";
import env from "../../../utils/env";
import { signCoreAccessToken } from "../../auth/domain/coreToken";
import { callWorkAs, WorkCallResult } from "../../core/workClient";
import { workProjectsOf } from "./service";

/**
 * Cửa gọi module Công việc (sprint, công việc, epic, thành viên) cho người không có token Lõi dạng JWT, chủ yếu là Claude
 * qua MCP (token `ssp_`): module Công việc chỉ nhận JWT nên Lõi ký access token 60 giây cho CHÍNH người gọi (`sid = mcp`)
 * và gọi thay họ, quyền vẫn do module Công việc kiểm tra. Chỉ cho một danh sách đường dẫn, và đường dẫn theo công việc/sprint
 * phải thuộc đúng dự án trên URL (để luật phạm vi AI theo dự án của Admin có hiệu lực).
 */
export class WorkProxyError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    Object.setPrototypeOf(this, WorkProxyError.prototype);
  }
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
type Rule = { method: string; re: RegExp; owner: "project" | "issue" | "sprint" };

/** Đường dẫn được phép. `owner` cho biết cách xác nhận đường dẫn thuộc dự án trên URL. Hàm thuần dùng bảng này (có test). */
export const RULES: Rule[] = [
  { method: "GET", re: new RegExp(`^/api/projects/(${UUID})(/members|/sprints|/issues|/stats|/issue-labels|/requirement-changes)?$`, "i"), owner: "project" },
  { method: "POST", re: new RegExp(`^/api/projects/(${UUID})/(issues|sprints)$`, "i"), owner: "project" },
  { method: "GET", re: new RegExp(`^/api/issues/(${UUID})(/comments|/activity)?$`, "i"), owner: "issue" },
  { method: "PUT", re: new RegExp(`^/api/issues/(${UUID})(/status|/assignee|/blocked|/rank|/usecase)?$`, "i"), owner: "issue" },
  { method: "POST", re: new RegExp(`^/api/issues/(${UUID})/(comments|checklist|requirement-change/ack)$`, "i"), owner: "issue" },
  { method: "DELETE", re: new RegExp(`^/api/issues/(${UUID})$`, "i"), owner: "issue" },
  { method: "GET", re: new RegExp(`^/api/sprints/(${UUID})(/report)?$`, "i"), owner: "sprint" },
  { method: "PUT", re: new RegExp(`^/api/sprints/(${UUID})$`, "i"), owner: "sprint" },
  { method: "POST", re: new RegExp(`^/api/sprints/(${UUID})/(issues|start|complete|cancel)$`, "i"), owner: "sprint" },
  { method: "DELETE", re: new RegExp(`^/api/sprints/(${UUID})/issues/(${UUID})$`, "i"), owner: "sprint" },
];

export function matchRule(method: string, path: string): { rule: Rule; id: string } | null {
  const p = path.split("?")[0];
  for (const rule of RULES) {
    if (rule.method !== method) continue;
    const m = rule.re.exec(p);
    if (m) return { rule, id: m[1].toLowerCase() };
  }
  return null;
}

/** "Bearer <JWT Lõi 60 giây>" cho người dùng; tài khoản bị khoá thì từ chối. */
export async function bearerForUser(userId: string, sid = "mcp"): Promise<string> {
  const user: any = await User.findById(userId).select("email name system_role status").lean();
  if (!user || user.status === "INACTIVE") throw new WorkProxyError(403, "ACCOUNT_LOCKED", "Tài khoản đã bị khoá");
  return `Bearer ${signCoreAccessToken(user, sid, env.JWT_SECRET)}`;
}

export async function workProjectIdOf(userId: string, projectId: string): Promise<string> {
  const row = (await workProjectsOf(userId)).find((p) => p.projectId === projectId);
  if (!row) throw new WorkProxyError(404, "PROJECT_NOT_FOUND", "Không tìm thấy dự án hoặc bạn không phải thành viên");
  if (!row.workProjectId) throw new WorkProxyError(409, "WORK_NOT_LINKED", "Dự án chưa có phần Công việc (chưa đồng bộ sang module Công việc)");
  return row.workProjectId;
}

const fail = (r: WorkCallResult) =>
  new WorkProxyError(r.status || 502, r.body?.code ?? "WORK_ERROR", r.body?.detail ?? r.body?.message ?? (r.status ? `Công việc trả ${r.status}` : "Không kết nối được module Công việc"));

export async function callWorkForProject(userId: string, projectId: string, method: string, path: string, body?: unknown): Promise<WorkCallResult> {
  const m = String(method).toUpperCase();
  if (!path.startsWith("/api/")) throw new WorkProxyError(400, "BAD_PATH", "Đường dẫn phải bắt đầu bằng /api/");
  const hit = matchRule(m, path);
  if (!hit) throw new WorkProxyError(403, "PATH_NOT_ALLOWED", `Không hỗ trợ ${m} ${path.split("?")[0]}`);
  const workProjectId = (await workProjectIdOf(userId, projectId)).toLowerCase();
  const bearer = await bearerForUser(userId);
  let owner: string | undefined;
  if (hit.rule.owner === "project") owner = hit.id;
  else {
    const r = await callWorkAs(bearer, "GET", hit.rule.owner === "issue" ? `/api/issues/${hit.id}` : `/api/sprints/${hit.id}`);
    if (!r.ok) throw fail(r);
    owner = String((hit.rule.owner === "issue" ? r.body?.issue?.projectId : r.body?.sprint?.projectId) ?? "");
  }
  if (String(owner).toLowerCase() !== workProjectId) throw new WorkProxyError(403, "OTHER_PROJECT", "Công việc/sprint này không thuộc dự án đã chọn");
  const r = await callWorkAs(bearer, m, path, body);
  if (!r.ok) throw fail(r);
  return r;
}
