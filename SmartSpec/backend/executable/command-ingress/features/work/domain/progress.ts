import Project from "../../../../../internal/model/project";
import Usecase from "../../../../../internal/model/usecase";
import { callWork, callWorkAs } from "../../core/workClient";
import type { BridgeProgress } from "../../workhub/domain/service";
import { toImplementation } from "../../workhub/domain/service";
import { workhubSocketService } from "../../workhub/domain/workhub.socket.service";

/**
 * Tiến độ use case khi KHÔNG còn ForgeBridge: Lõi đọc thẳng các task có `usecase_id` của dự án từ module Công việc
 * (`GET /api/integrations/core/projects/:id/usecase-issues`) và trả cùng dạng Bridge từng trả (`linked`, `workhub`,
 * `items[lineage].progress`), nên huy hiệu use case, tab Tasks và WorkLayout không phải đổi. Đổi trạng thái đi qua
 * module Công việc bằng chính token của người dùng (quyền kiểm tra ở đó).
 */
export function progressOf(issue: any): BridgeProgress {
  return {
    issueKey: issue.key,
    issueId: issue.id,
    url: `/issues/${issue.id}`, // openWorkhub() mở trang công việc trong ứng dụng
    status: issue.status,
    priority: issue.priority ?? null,
    assignee: issue.assignee ? { id: issue.assignee.id, name: issue.assignee.fullName, avatar: issue.assignee.avatarUrl ?? null } : null,
    sprint: issue.sprint ? { name: issue.sprint.name, status: issue.sprint.status } : null,
    startDate: issue.startDate ?? null,
    dueDate: issue.dueDate ?? null,
    storyPoints: issue.storyPoints ?? null,
    blocked: !!issue.blocked,
    blockedReason: issue.blockedReason ?? null,
    startedAt: issue.startedAt ?? null,
    doneAt: issue.doneAt ?? null,
    childCount: issue.childCount ?? 0,
    childDoneCount: issue.childDoneCount ?? 0,
    deleted: false,
  };
}

/** Một use case có thể có nhiều task (sau khi AI chia task): đại diện là User Story, nếu không thì task đầu tiên. */
export function itemsFrom(issues: any[]): Record<string, { removed: boolean; progress: BridgeProgress }> {
  const items: Record<string, { removed: boolean; progress: BridgeProgress }> = {};
  const isStory: Record<string, boolean> = {};
  for (const issue of issues) {
    const key = issue.spec?.usecaseId;
    if (!key) continue;
    const story = issue.type === "USER_STORY";
    if (!items[key] || (story && !isStory[key])) {
      items[key] = { removed: false, progress: progressOf(issue) };
      isStory[key] = story;
    }
  }
  return items;
}

export async function usecaseIssues(projectId: string): Promise<any[] | null> {
  const r = await callWork("GET", `/api/integrations/core/projects/${encodeURIComponent(projectId)}/usecase-issues`);
  return r.ok && Array.isArray(r.body) ? r.body : null;
}

/**
 * Trạng thái liên kết + tiến độ như ForgeBridge từng trả, dựng từ `work_link` của Lõi và module Công việc. Tiến độ
 * cũng được ghi vào `usecase.implementation` (huy hiệu, tab Tasks) và phát realtime như trước.
 */
export async function coreLinkStatus(projectId: string): Promise<any> {
  const project: any = await Project.findById(projectId).select("work_link status").lean();
  const link = project?.work_link;
  if (!link?.project_id) return { linked: false };
  const issues = await usecaseIssues(projectId);
  const items = issues ? itemsFrom(issues) : {};
  if (issues) await applyProgress(projectId, items);
  return {
    linked: true,
    workhub: { projectId: link.project_id, key: link.project_key ?? null, workspaceId: link.workspace_id ?? null, teamId: link.team_id ?? null },
    lastSyncedAt: new Date().toISOString(),
    paused: false,
    archived: !!project.status?.is_trashed,
    items,
    source: "core",
  };
}

async function applyProgress(projectId: string, items: Record<string, { progress: BridgeProgress }>): Promise<void> {
  for (const [key, it] of Object.entries(items)) {
    const impl = toImplementation(it.progress);
    const or: any[] = [{ lineage_id: key }];
    if (/^[a-f\d]{24}$/i.test(key)) or.push({ _id: key });
    const r: any = await Usecase.updateMany(
      { project_id: projectId, $or: or, "implementation.status": { $ne: impl.status } },
      { $set: { implementation: { ...impl, updated_at: new Date() } } },
    );
    if (r?.modifiedCount) workhubSocketService.emitProgress(projectId, key, impl);
  }
}

/** Đổi trạng thái task của một use case qua module Công việc, bằng token của người gọi. */
export async function changeUsecaseStatus(projectId: string, key: string, status: string, bearer: string): Promise<any> {
  const issues = await usecaseIssues(projectId);
  const item = issues ? itemsFrom(issues)[key] : undefined;
  if (!item) throw Object.assign(new Error("Use case chưa có task ở module Công việc"), { status: 404, code: "TASK_NOT_FOUND" });
  const r = await callWorkAs(bearer, "PUT", `/api/issues/${item.progress.issueId}/status`, { status });
  if (!r.ok) throw Object.assign(new Error(r.body?.detail ?? `Công việc trả ${r.status}`), { status: r.status || 502, code: r.body?.code ?? "WORK_ERROR" });
  await coreLinkStatus(projectId);
  return progressOf(r.body);
}
