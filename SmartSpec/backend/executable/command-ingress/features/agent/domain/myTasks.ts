import User from "../../../../../internal/model/user";
import env from "../../../utils/env";
import { signCoreAccessToken } from "../../auth/domain/coreToken";
import { callWorkAs } from "../../core/workClient";
import { workProjectsOf } from "../../work/domain/service";
import { createRun, RunError } from "../../ai_runs/domain/service";

/**
 * "Việc của tôi" cho VS Code (ForgeAI Agent), gọi bằng token thiết bị. Module Công việc không biết token thiết bị nên Lõi
 * ký một access token Lõi rất ngắn (60 giây) cho CHÍNH người dùng của thiết bị (`sid = device:<id>`) và gọi module Công
 * việc thay mặt họ: quyền vẫn do module Công việc kiểm tra như khi họ mở web. Không lưu token này ở đâu.
 */
export interface MyTask {
  id: string; key: string; title: string; type: string; status: string; priority: string;
  dueDate: string | null; storyPoints: number | null; blocked: boolean;
  sprint: string | null; requirementChanged: boolean; webUrl: string;
}
export interface MyProjectTasks { projectId: string; projectName: string; projectKey: string | null; tasks: MyTask[] }

const STATUS_ORDER: Record<string, number> = { IN_PROGRESS: 0, CODE_REVIEW: 1, TESTING: 2, TO_DO: 3 };
const PRIORITY_ORDER: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

/** Việc chưa xong (không tính Epic), đang làm trước, rồi theo độ ưu tiên và hạn. Hàm thuần (có test). */
export function toMyTasks(issues: any[], webBase: string, projectId: string): MyTask[] {
  return (issues ?? [])
    .filter((i) => i && i.status !== "DONE" && i.type !== "EPIC")
    .map((i) => ({
      id: String(i.id), key: String(i.key), title: String(i.title ?? ""), type: String(i.type), status: String(i.status),
      priority: String(i.priority ?? "MEDIUM"), dueDate: i.dueDate ?? null, storyPoints: i.storyPoints ?? null, blocked: !!i.blocked,
      sprint: i.sprint && i.sprint.status !== "COMPLETED" ? String(i.sprint.name) : null,
      requirementChanged: !!i.spec?.change,
      webUrl: `${webBase}/project/${projectId}/work/issues/${i.id}`,
    }))
    .sort((a, b) =>
      (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9)
      || (PRIORITY_ORDER[a.priority] ?? 9) - (PRIORITY_ORDER[b.priority] ?? 9)
      || String(a.dueDate ?? "9999").localeCompare(String(b.dueDate ?? "9999"))
      || a.key.localeCompare(b.key, undefined, { numeric: true }));
}

export class MyTasksError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    Object.setPrototypeOf(this, MyTasksError.prototype);
  }
}

/** Access token Lõi 60 giây cho người dùng của thiết bị, dạng "Bearer …". */
export async function bearerFor(userId: string, deviceId: string): Promise<string> {
  const user: any = await User.findById(userId).select("email name system_role status").lean();
  if (!user || user.status === "INACTIVE") throw new MyTasksError(403, "ACCOUNT_LOCKED", "Tài khoản đã bị khoá");
  const token = signCoreAccessToken(user, `device:${deviceId}`, env.JWT_SECRET);
  return `Bearer ${token}`;
}

const webBase = () => env.CLIENT_URL.replace(/\/$/, "");

export async function myTasks(userId: string, deviceId: string): Promise<MyProjectTasks[]> {
  const bearer = await bearerFor(userId, deviceId);
  const me = await callWorkAs(bearer, "GET", "/api/me");
  if (!me.ok) throw new MyTasksError(me.status === 403 ? 403 : 502, "WORK_UNAVAILABLE", `Không đọc được module Công việc (${me.status || "không kết nối được"})`);
  const workUserId = String(me.body?.id ?? "");
  const projects = (await workProjectsOf(userId)).filter((p) => p.workProjectId);
  const rows = await Promise.all(projects.map(async (p) => {
    const r = await callWorkAs(bearer, "GET", `/api/projects/${p.workProjectId}/issues?assigneeId=${encodeURIComponent(workUserId)}&size=200&sort=rank`);
    if (!r.ok) return null; // dự án không còn quyền xem: bỏ qua, không làm hỏng cả danh sách
    return { projectId: p.projectId, projectName: p.name, projectKey: p.workProjectKey, tasks: toMyTasks(r.body?.items ?? [], webBase(), p.projectId) };
  }));
  return rows.filter((r): r is MyProjectTasks => !!r && r.tasks.length > 0).sort((a, b) => a.projectName.localeCompare(b.projectName));
}

const STATUSES = ["TO_DO", "IN_PROGRESS", "CODE_REVIEW", "TESTING", "DONE"];

export async function setMyTaskStatus(userId: string, deviceId: string, issueId: string, status: string): Promise<void> {
  if (!STATUSES.includes(status)) throw new MyTasksError(400, "BAD_STATUS", "Trạng thái không hợp lệ");
  const bearer = await bearerFor(userId, deviceId);
  const r = await callWorkAs(bearer, "PUT", `/api/issues/${encodeURIComponent(issueId)}/status`, { status });
  if (!r.ok) throw new MyTasksError(r.status || 502, r.body?.code ?? "WORK_ERROR", r.body?.detail ?? `Công việc trả ${r.status}`);
}

/** Giao task cho AI từ VS Code: tạo lượt chạy như nút "Giao cho AI" trên web (dự án phải đã liên kết kho GitHub). */
export async function runMyTask(userId: string, deviceId: string, projectId: string, issueId: string, instructions?: string) {
  const projects = await workProjectsOf(userId);
  if (!projects.some((p) => p.projectId === projectId)) throw new MyTasksError(404, "PROJECT_NOT_FOUND", "Không tìm thấy dự án");
  const bearer = await bearerFor(userId, deviceId);
  try {
    return await createRun({ userId, bearer, projectId, issueId, instructions });
  } catch (e) {
    if (e instanceof RunError) throw new MyTasksError(e.status, e.code, e.message);
    throw e;
  }
}
