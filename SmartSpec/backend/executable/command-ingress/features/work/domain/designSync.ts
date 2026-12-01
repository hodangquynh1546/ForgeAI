import crypto from "crypto";
import Project from "../../../../../internal/model/project";
import User from "../../../../../internal/model/user";
import Usecase from "../../../../../internal/model/usecase";
import WorkDesignDoc from "../../../../../internal/model/work_design_doc";
import logger from "../../../../../lib/logger";
import env from "../../../utils/env";
import { signCoreAccessToken } from "../../auth/domain/coreToken";
import { callWorkAs } from "../../core/workClient";
import { DesignDoc } from "../../workhub/domain/design.export";
import { workhubSyncService } from "../../workhub/domain/service";
import { usecaseIssues } from "./progress";

/**
 * Giai đoạn 2 (ForgeBridge tắt): Lõi tự đẩy tài liệu thiết kế (SRS, sơ đồ, ERD + DDL, kế hoạch kiểm thử) sang tab Tài
 * liệu của module Công việc, như ForgeBridge từng làm: thư mục "SmartSpec/…", tài liệu nhận ra qua `externalRef`
 * `smartspec:design/<dự án>/<khoá>` (chỉ đọc với người dùng), gắn vào task của use case liên quan, tài liệu không còn
 * thì lưu trữ (không xoá). Gọi thay mặt chủ dự án (token Lõi ngắn hạn) kèm khoá nội bộ.
 */
const DEBOUNCE_MS = 15_000;
const timers = new Map<string, NodeJS.Timeout>();

export function scheduleDesignSync(projectId: string, delayMs = DEBOUNCE_MS): void {
  if (env.WORKHUB_ENABLED || !env.INTEGRATION_KEY || !projectId) return;
  clearTimeout(timers.get(projectId));
  const t = setTimeout(() => {
    timers.delete(projectId);
    syncDesignDocs(projectId).catch((e) => logger.warn(`[design] ${projectId}: ${(e as Error).message}`));
  }, delayMs);
  t.unref?.();
  timers.set(projectId, t);
}

/** Băm tất định của nội dung gửi đi (đổi gì thì gửi lại, không đổi thì thôi). */
export const designHash = (d: DesignDoc) => crypto.createHash("sha256").update(["core-v1", d.title, d.type, d.folder.join("/"), d.markdown].join("\u0000")).digest("hex");

class WorkFail extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function syncDesignDocs(projectId: string): Promise<{ created: number; updated: number; archived: number } | null> {
  const project: any = await Project.findById(projectId).lean();
  if (!project || project.status?.is_trashed || !project.work_link?.project_id) return null;
  const owner: any = await User.findById(project.owner_id).select("email name system_role status").lean();
  if (!owner || owner.status === "INACTIVE") return null;
  const bearer = `Bearer ${signCoreAccessToken(owner, "system:design", env.JWT_SECRET)}`;
  const wp = project.work_link.project_id;
  const call = async (method: string, path: string, body?: unknown) => {
    const r = await callWorkAs(bearer, method, path, body, 20_000, true);
    if (!r.ok) throw new WorkFail(r.status, `${method} ${path} → ${r.status} ${r.body?.detail ?? ""}`.trim());
    return r.body;
  };

  const version: any = await workhubSyncService.specVersion(projectId);
  if (!version) return null;
  const usecases: any[] = await Usecase.find({ version_id: version._id, status: { $ne: "deprecated" } }).lean();
  const docs = await workhubSyncService.buildDesignDocs(project, version, usecases);
  const vnum = version.version_number ?? `${version.version_major}.${version.version_minor}`;

  // task của từng use case (lineage) để gắn tài liệu
  const issuesByUc = new Map<string, string[]>();
  for (const i of (await usecaseIssues(projectId)) ?? []) {
    const k = i.spec?.usecaseId;
    if (k) issuesByUc.set(k, [...(issuesByUc.get(k) ?? []), String(i.id)]);
  }

  const folders: Array<{ id: string; parentId: string | null; name: string }> = ((await call("GET", `/api/projects/${wp}/document-folders`)) ?? [])
    .map((f: any) => ({ id: f.id, parentId: f.parentId ?? null, name: f.name }));
  const ensureFolder = async (path: string[]): Promise<string | null> => {
    let parent: string | null = null;
    for (const name of path) {
      let hit = folders.find((f) => f.name === name && (f.parentId ?? null) === parent);
      if (!hit) {
        const created = await call("POST", `/api/projects/${wp}/document-folders`, { name: name.slice(0, 100), parentId: parent });
        hit = { id: created.id, parentId: parent, name };
        folders.push(hit);
      }
      parent = hit.id;
    }
    return parent;
  };

  const ref = (key: string) => `smartspec:design/${projectId}/${key}`;
  const stat = { created: 0, updated: 0, archived: 0 };
  const seen = new Set<string>();
  const rows = new Map((await WorkDesignDoc.find({ project_id: project._id }).lean()).map((r: any) => [r.key, r]));

  for (const d of docs) {
    seen.add(d.key);
    const folderId = await ensureFolder(d.folder);
    const hash = designHash(d);
    const row: any = rows.get(d.key);
    let docId: string | undefined = row?.doc_id;
    const body = { title: d.title, type: d.type, folderId, content: d.markdown, externalRef: ref(d.key) };
    const create = async () => { const c = await call("POST", `/api/projects/${wp}/documents`, body); stat.created++; return String(c.id); };
    if (row?.archived && docId) await call("POST", `/api/documents/${docId}/unarchive`).catch(() => { docId = undefined; });
    if (!docId) docId = await create();
    else if (row.hash !== hash || row.archived) {
      try {
        const cur = await call("GET", `/api/documents/${docId}`);
        await call("PUT", `/api/documents/${docId}`, { ...body, baseVersion: cur.version, note: `Đồng bộ từ đặc tả (phiên bản ${vnum})` });
        stat.updated++;
      } catch (e) {
        if (!(e instanceof WorkFail && e.status === 404)) throw e;
        docId = await create(); // tài liệu đã bị xoá ở Công việc: tạo lại
      }
    }
    const linked = new Set<string>(row?.doc_id === docId ? row.linked_issues ?? [] : []);
    for (const k of d.useCaseKeys) {
      for (const issueId of issuesByUc.get(k) ?? []) {
        if (linked.has(issueId)) continue;
        await call("POST", `/api/documents/${docId}/links`, { targetType: "ISSUE", targetId: issueId }).then(() => linked.add(issueId)).catch(() => undefined);
      }
    }
    await WorkDesignDoc.updateOne(
      { project_id: project._id, key: d.key },
      { $set: { doc_id: docId, hash, archived: false, linked_issues: Array.from(linked), updated_at: new Date() } },
      { upsert: true },
    );
  }

  // thành phần thiết kế không còn: lưu trữ (giữ lại, chỉ đọc), không xoá
  for (const [key, r] of Array.from(rows.entries())) {
    if (seen.has(key) || (r as any).archived) continue;
    await call("POST", `/api/documents/${(r as any).doc_id}/archive`).catch(() => undefined);
    await WorkDesignDoc.updateOne({ _id: (r as any)._id }, { $set: { archived: true, updated_at: new Date() } });
    stat.archived++;
  }
  if (stat.created || stat.updated || stat.archived) logger.info(`[design] ${projectId}: +${stat.created} tạo, ${stat.updated} cập nhật, ${stat.archived} lưu trữ`);
  return stat;
}
