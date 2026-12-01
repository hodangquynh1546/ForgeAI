import Project from "../../../../../internal/model/project";
import logger from "../../../../../lib/logger";
import { bridgeClient } from "../../workhub/domain/bridge.client";

/**
 * Liên kết dự án Lõi ↔ dự án ở module Công việc (backend WorkHub). Lõi lưu liên kết ngay trên dự án (`work_link`);
 * khi còn thiếu thì lấy một lần từ ForgeBridge (nơi trước đây giữ bản đồ duy nhất) rồi ghi lại, nên các màn hình
 * Công việc tra cứu bằng một lời gọi thay vì hỏi Bridge từng dự án.
 */
export interface WorkLink {
  project_id: string;
  project_key?: string | null;
  workspace_id?: string | null;
  team_id?: string | null;
}

export interface WorkProjectRow {
  projectId: string;
  name: string;
  workProjectId: string | null;
  workProjectKey: string | null;
}

const LINKS_TTL_MS = 60_000;
let linksCache: { at: number; byProject: Map<string, WorkLink> } | null = null;

/** Mọi liên kết Bridge đang giữ (cache 60 giây); Bridge tắt thì trả bản đồ rỗng. */
async function bridgeLinks(force = false): Promise<Map<string, WorkLink>> {
  if (!force && linksCache && Date.now() - linksCache.at < LINKS_TTL_MS) return linksCache.byProject;
  const byProject = new Map<string, WorkLink>();
  try {
    for (const l of await bridgeClient.projectLinks()) {
      byProject.set(l.ssProjectId, { project_id: l.whProjectId, project_key: l.whProjectKey, workspace_id: l.whWorkspaceId, team_id: l.whTeamId });
    }
    linksCache = { at: Date.now(), byProject };
  } catch (e) {
    logger.warn(`[work] cannot read project links from ForgeBridge: ${(e as Error).message}`);
    return linksCache?.byProject ?? byProject;
  }
  return byProject;
}

/** Ghi liên kết lên dự án (không kích hoạt đồng bộ: hook dự án chỉ theo dõi tên/mô tả/thành viên). */
export async function rememberWorkLink(projectId: string, link: WorkLink): Promise<void> {
  await Project.updateOne({ _id: projectId }, { $set: { work_link: { ...link, linked_at: new Date() } } });
}

function accessFilter(userId: string) {
  return {
    "status.is_trashed": { $ne: true },
    $or: [{ owner_id: userId }, { members: { $elemMatch: { user_id: userId, status: "accepted" } } }],
  };
}

export async function canSeeProject(userId: string, projectId: string): Promise<boolean> {
  if (!/^[a-f\d]{24}$/i.test(projectId)) return false;
  return !!(await Project.exists({ _id: projectId, ...accessFilter(userId) }));
}

/** Dự án người dùng thấy được kèm dự án Công việc tương ứng (bổ sung từ Bridge cho dự án chưa lưu liên kết). */
export async function workProjectsOf(userId: string): Promise<WorkProjectRow[]> {
  const projects: any[] = await Project.find(accessFilter(userId)).select("name work_link").lean();
  const missing = projects.filter((p) => !p.work_link?.project_id);
  if (missing.length) {
    const links = await bridgeLinks();
    await Promise.all(missing.map(async (p) => {
      const link = links.get(String(p._id));
      if (!link) return;
      p.work_link = link;
      await rememberWorkLink(String(p._id), link).catch(() => undefined);
    }));
  }
  return projects.map((p) => ({
    projectId: String(p._id),
    name: p.name,
    workProjectId: p.work_link?.project_id ?? null,
    workProjectKey: p.work_link?.project_key ?? null,
  }));
}

/** Dự án Lõi của một dự án Công việc, nếu người dùng thấy được; null nếu không. */
export async function projectOfWorkProject(userId: string, workProjectId: string): Promise<WorkProjectRow | null> {
  const find = () => Project.findOne({ "work_link.project_id": workProjectId, ...accessFilter(userId) }).select("name work_link").lean() as Promise<any>;
  let p = await find();
  if (!p) {
    // liên kết có thể chưa được lưu: hỏi Bridge (bỏ cache) rồi thử lại một lần
    const links = await bridgeLinks(true);
    const matches: Promise<void>[] = [];
    links.forEach((link, projectId) => {
      if (link.project_id === workProjectId) matches.push(rememberWorkLink(projectId, link).catch(() => undefined));
    });
    await Promise.all(matches);
    p = await find();
  }
  return p ? { projectId: String(p._id), name: p.name, workProjectId: p.work_link.project_id, workProjectKey: p.work_link.project_key ?? null } : null;
}
