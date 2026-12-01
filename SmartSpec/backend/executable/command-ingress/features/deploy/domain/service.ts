import crypto from "crypto";
import mongoose from "mongoose";
import DeployError from "../../../../../internal/model/deploy_error";
import DeploySetting from "../../../../../internal/model/deploy_setting";
import Deployment from "../../../../../internal/model/deployment";
import Project from "../../../../../internal/model/project";
import Release from "../../../../../internal/model/release";
import User from "../../../../../internal/model/user";
import logger from "../../../../../lib/logger";
import env from "../../../utils/env";
import { signCoreAccessToken } from "../../auth/domain/coreToken";
import { callWorkAs } from "../../core/workClient";
import { gh, GithubError, installationToken } from "../../github/domain/app";
import { latestSpecVersion, lineageOf, usecasesOf } from "../../work/domain/requirements";
import { workProjectsOf } from "../../work/domain/service";
import {
  CleanError, cleanError, deploymentIdFromRun, errorBugDescription, fingerprint, nextVersion, NoteIssue, parseSemver, releaseNotes,
  statusFromRun,
} from "./logic";

/**
 * Cổng 5 – phát hành, deploy thử mỗi sprint, lỗi từ bản deploy → Bug.
 * - Phát hành lấy việc đã xong của một sprint ở module Công việc (bằng token của người thao tác: quyền do Công việc kiểm).
 * - Deploy chạy workflow `forgeai-deploy.yml` của kho đã liên kết (GitHub App cần quyền Actions: write); trạng thái đọc
 *   từ webhook `workflow_run` (tiêu đề lần chạy mang id lượt deploy). CI khác báo trạng thái bằng khoá dự án.
 * - Bản đã deploy gửi lỗi bằng khoá dự án (`ingest_key`, như DSN); lỗi gom theo dấu vân tay, tạo Bug tay hoặc tự động.
 */
export class DeployFailure extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    Object.setPrototypeOf(this, DeployFailure.prototype);
  }
}

const oid = (id: string) => {
  if (!mongoose.isValidObjectId(id)) throw new DeployFailure(404, "NOT_FOUND", "Không tìm thấy");
  return new mongoose.Types.ObjectId(id);
};
const newKey = () => `fik_${crypto.randomBytes(18).toString("base64url")}`;
export const publicUrl = () => (env.PUBLIC_URL || env.CLIENT_URL).replace(/\/$/, "");
const webBase = () => env.CLIENT_URL.replace(/\/$/, "");

// ---------------- cấu hình ----------------

export async function settingsOf(projectId: string) {
  const id = oid(projectId);
  const s = await DeploySetting.findOneAndUpdate(
    { project_id: id },
    { $setOnInsert: { project_id: id, ingest_key: newKey() } },
    { upsert: true, new: true },
  ).lean();
  return s!;
}

export async function updateSettings(projectId: string, patch: { workflow?: unknown; environments?: unknown; app_url?: unknown; auto_bug?: unknown }) {
  await settingsOf(projectId);
  const $set: any = { updated_at: new Date() };
  if (typeof patch.workflow === "string") {
    const w = patch.workflow.trim();
    if (!/^[\w.-]+\.ya?ml$/.test(w)) throw new DeployFailure(400, "BAD_WORKFLOW", "Tên file workflow không hợp lệ (ví dụ forgeai-deploy.yml)");
    $set.workflow = w;
  }
  if (Array.isArray(patch.environments)) {
    const envs = Array.from(new Set(patch.environments.map((e) => String(e).trim()).filter((e) => /^[\w-]{1,30}$/.test(e))));
    if (!envs.length) throw new DeployFailure(400, "BAD_ENVIRONMENTS", "Cần ít nhất một môi trường (chữ, số, - _)");
    $set.environments = envs.slice(0, 10);
  }
  if (patch.app_url !== undefined) {
    const u = String(patch.app_url ?? "").trim();
    if (u && !/^https?:\/\/\S+$/.test(u)) throw new DeployFailure(400, "BAD_URL", "Địa chỉ ứng dụng không hợp lệ");
    $set.app_url = u || null;
  }
  if (typeof patch.auto_bug === "boolean") $set.auto_bug = patch.auto_bug;
  return DeploySetting.findOneAndUpdate({ project_id: oid(projectId) }, { $set }, { new: true }).lean();
}

export async function rotateKey(projectId: string) {
  await settingsOf(projectId);
  return DeploySetting.findOneAndUpdate({ project_id: oid(projectId) }, { $set: { ingest_key: newKey(), updated_at: new Date() } }, { new: true }).lean();
}

/** Khoá dự án → id dự án; sai khoá → lỗi 401 chung. */
export async function projectByKey(key: unknown): Promise<string> {
  const k = String(key ?? "").trim();
  const s: any = k.startsWith("fik_") ? await DeploySetting.findOne({ ingest_key: k }).select("project_id").lean() : null;
  if (!s) throw new DeployFailure(401, "BAD_KEY", "Khoá dự án không hợp lệ");
  return String(s.project_id);
}

// ---------------- liên kết Công việc ----------------

async function workProjectFor(userId: string, projectId: string): Promise<string> {
  const row = (await workProjectsOf(userId)).find((p) => p.projectId === projectId);
  if (!row?.workProjectId) throw new DeployFailure(409, "WORK_NOT_LINKED", "Dự án chưa có dự án ở mục Công việc");
  return row.workProjectId;
}

/** Token Lõi ngắn hạn của chủ dự án, cho việc hệ thống tự làm (tự tạo Bug từ lỗi). */
async function ownerBearer(projectId: string): Promise<{ bearer: string; workProjectId: string } | null> {
  const p: any = await Project.findById(projectId).select("owner_id work_link").lean();
  if (!p?.work_link?.project_id) return null;
  const owner: any = await User.findById(p.owner_id).select("email name system_role status").lean();
  if (!owner || owner.status === "INACTIVE") return null;
  return { bearer: `Bearer ${signCoreAccessToken(owner, "system:deploy", env.JWT_SECRET)}`, workProjectId: p.work_link.project_id };
}

// ---------------- phát hành ----------------

export async function listSprints(userId: string, bearer: string, projectId: string) {
  const wp = await workProjectFor(userId, projectId);
  const r = await callWorkAs(bearer, "GET", `/api/projects/${wp}/sprints`);
  if (!r.ok) throw new DeployFailure(r.status === 403 ? 403 : 502, "WORK_ERROR", "Không đọc được sprint ở mục Công việc");
  const rows: any[] = Array.isArray(r.body) ? r.body : r.body?.items ?? [];
  return rows.filter((s) => s.status !== "CANCELLED").map((s) => ({
    id: s.id, name: s.name, status: s.status, startDate: s.startDate, endDate: s.endDate, doneIssueCount: s.doneIssueCount ?? 0, issueCount: s.issueCount ?? 0,
  }));
}

/** Việc đã xong của sprint (bỏ việc con) + tên use case theo phiên bản đặc tả mới nhất. */
async function sprintContent(bearer: string, wp: string, projectId: string, sprintId: string) {
  const s = await callWorkAs(bearer, "GET", `/api/sprints/${encodeURIComponent(sprintId)}`);
  if (!s.ok) throw new DeployFailure(s.status === 404 ? 404 : 502, "SPRINT_NOT_FOUND", "Không tìm thấy sprint");
  const sprint = s.body?.sprint ?? s.body;
  if (sprint.projectId && sprint.projectId !== wp) throw new DeployFailure(400, "SPRINT_OTHER_PROJECT", "Sprint không thuộc dự án này");
  const issues: any[] = [];
  for (let page = 0; page < 10; page++) {
    const r = await callWorkAs(bearer, "GET", `/api/projects/${wp}/issues?sprintId=${encodeURIComponent(sprintId)}&status=DONE&size=200&page=${page}`);
    if (!r.ok) throw new DeployFailure(502, "WORK_ERROR", "Không đọc được việc của sprint");
    issues.push(...(r.body?.items ?? []));
    if (page + 1 >= (r.body?.totalPages ?? 1)) break;
  }
  const items: NoteIssue[] = issues.filter((i) => i.type !== "SUBTASK")
    .map((i) => ({ id: String(i.id), key: i.key ?? null, title: String(i.title ?? ""), type: i.type ?? null, usecaseId: i.spec?.usecaseId ?? null }));
  const spec = await latestSpecVersion(projectId);
  const usecaseNames: Record<string, string> = {};
  if (spec) (await usecasesOf(spec.id)).forEach((uc, lineage) => { usecaseNames[lineage] = String(uc.name ?? lineageOf(uc)); });
  return { sprint, items, spec, usecaseNames };
}

export async function listReleases(projectId: string) {
  return Release.find({ project_id: oid(projectId) }).sort({ created_at: -1 }).limit(100).lean();
}

export async function createRelease(userId: string, bearer: string, projectId: string, body: { sprintId?: unknown; version?: unknown; name?: unknown; bump?: unknown }) {
  const sprintId = String(body.sprintId ?? "").trim();
  if (!sprintId) throw new DeployFailure(400, "SPRINT_REQUIRED", "Chọn sprint để tạo bản phát hành");
  const wp = await workProjectFor(userId, projectId);
  const { sprint, items, spec, usecaseNames } = await sprintContent(bearer, wp, projectId, sprintId);
  const existing = (await Release.find({ project_id: oid(projectId) }).select("version").lean()).map((r: any) => r.version);
  let version = String(body.version ?? "").trim().replace(/^v/, "");
  if (version && !parseSemver(version)) throw new DeployFailure(400, "BAD_VERSION", "Phiên bản dạng 1.2.0");
  if (!version) version = nextVersion(existing, body.bump === "major" || body.bump === "patch" ? body.bump : "minor");
  if (existing.includes(version)) throw new DeployFailure(409, "VERSION_EXISTS", `Đã có bản ${version}`);
  const notes = releaseNotes({ version, sprintName: sprint.name, specVersion: spec?.number ?? null, issues: items, usecaseNames });
  return Release.create({
    project_id: oid(projectId), version, name: String(body.name ?? "").trim().slice(0, 100) || `${sprint.name ?? "Sprint"}`,
    sprint: { id: sprint.id ?? sprintId, name: sprint.name, start_date: sprint.startDate ?? null, end_date: sprint.endDate ?? null, status: sprint.status ?? null },
    spec_version: spec?.number ?? null, notes,
    items: items.map((i) => ({ issue_id: i.id, key: i.key, title: i.title, type: i.type, usecase_id: i.usecaseId })),
    created_by: oid(userId),
  });
}

async function draft(projectId: string, releaseId: string): Promise<any> {
  const r: any = await Release.findOne({ _id: oid(releaseId), project_id: oid(projectId) });
  if (!r) throw new DeployFailure(404, "RELEASE_NOT_FOUND", "Không tìm thấy bản phát hành");
  return r;
}

/** Lấy lại việc đã xong của sprint và sinh lại ghi chú (chỉ bản nháp; ghi đè ghi chú đã sửa). */
export async function refreshRelease(userId: string, bearer: string, projectId: string, releaseId: string) {
  const r = await draft(projectId, releaseId);
  if (r.status !== "DRAFT") throw new DeployFailure(409, "RELEASED", "Bản đã phát hành, không đổi nội dung được");
  const wp = await workProjectFor(userId, projectId);
  const { sprint, items, spec, usecaseNames } = await sprintContent(bearer, wp, projectId, r.sprint.id);
  r.items = items.map((i) => ({ issue_id: i.id, key: i.key, title: i.title, type: i.type, usecase_id: i.usecaseId }));
  r.spec_version = spec?.number ?? null;
  r.notes = releaseNotes({ version: r.version, sprintName: sprint.name, specVersion: r.spec_version, issues: items, usecaseNames });
  await r.save();
  return r.toObject();
}

export async function updateRelease(projectId: string, releaseId: string, body: { notes?: unknown; name?: unknown; version?: unknown }) {
  const r = await draft(projectId, releaseId);
  if (r.status !== "DRAFT") throw new DeployFailure(409, "RELEASED", "Bản đã phát hành, không sửa được");
  if (typeof body.notes === "string") r.notes = body.notes.slice(0, 50_000);
  if (typeof body.name === "string") r.name = body.name.trim().slice(0, 100);
  if (typeof body.version === "string" && body.version.trim()) {
    const v = body.version.trim().replace(/^v/, "");
    if (!parseSemver(v)) throw new DeployFailure(400, "BAD_VERSION", "Phiên bản dạng 1.2.0");
    if (v !== r.version && (await Release.exists({ project_id: r.project_id, version: v }))) throw new DeployFailure(409, "VERSION_EXISTS", `Đã có bản ${v}`);
    r.version = v;
  }
  await r.save();
  return r.toObject();
}

export async function deleteRelease(projectId: string, releaseId: string) {
  const r = await draft(projectId, releaseId);
  if (r.status !== "DRAFT") throw new DeployFailure(409, "RELEASED", "Không xoá bản đã phát hành");
  await r.deleteOne();
}

/** Phát hành: chốt nội dung; kho đã liên kết → tạo tag `v<version>` ở đầu nhánh mặc định (bỏ qua nếu thiếu quyền). */
export async function publishRelease(userId: string, projectId: string, releaseId: string) {
  const r = await draft(projectId, releaseId);
  if (r.status !== "DRAFT") throw new DeployFailure(409, "RELEASED", "Bản đã phát hành");
  let warning: string | null = null;
  const p: any = await Project.findById(projectId).select("repo").lean();
  if (p?.repo?.full_name) {
    try {
      const { token } = await installationToken(p.repo.installation_id);
      const head = await gh(`/repos/${p.repo.full_name}/git/ref/heads/${encodeURIComponent(p.repo.default_branch || "main")}`, { token });
      const name = `v${r.version}`;
      await gh(`/repos/${p.repo.full_name}/git/refs`, { token, method: "POST", body: { ref: `refs/tags/${name}`, sha: head.object.sha } });
      r.tag = { name, sha: head.object.sha, url: `https://github.com/${p.repo.full_name}/releases/tag/${name}` };
    } catch (e) {
      warning = e instanceof GithubError && e.status === 422 ? `Tag v${r.version} đã có trong kho` : `Không tạo được tag git: ${(e as Error).message}`;
      logger.warn(`[deploy] tag ${p.repo.full_name} v${r.version}: ${(e as Error).message}`);
    }
  }
  r.status = "RELEASED";
  r.released_by = oid(userId);
  r.released_at = new Date();
  await r.save();
  return { release: r.toObject(), warning };
}

// ---------------- deploy ----------------

export async function listDeployments(projectId: string) {
  return Deployment.find({ project_id: oid(projectId) }).sort({ created_at: -1 }).limit(100).lean();
}

/** Deploy thử qua GitHub Actions (workflow_dispatch). */
export async function requestDeployment(userId: string, projectId: string, body: { environment?: unknown; ref?: unknown; releaseId?: unknown }) {
  const p: any = await Project.findById(projectId).select("repo").lean();
  if (!p?.repo?.full_name) throw new DeployFailure(409, "REPO_NOT_LINKED", "Dự án chưa liên kết kho GitHub (Cài đặt → Kho GitHub)");
  const s: any = await settingsOf(projectId);
  const environment = String(body.environment ?? s.environments?.[0] ?? "preview").trim();
  if (!s.environments.includes(environment)) throw new DeployFailure(400, "BAD_ENVIRONMENT", `Môi trường phải là một trong: ${s.environments.join(", ")}`);
  let release: any = null;
  if (body.releaseId) {
    release = await Release.findOne({ _id: oid(String(body.releaseId)), project_id: oid(projectId) }).lean();
    if (!release) throw new DeployFailure(404, "RELEASE_NOT_FOUND", "Không tìm thấy bản phát hành");
  }
  const ref = String(body.ref ?? "").trim() || release?.tag?.name || p.repo.default_branch || "main";
  if (!/^[\w./-]{1,200}$/.test(ref)) throw new DeployFailure(400, "BAD_REF", "Nhánh/tag không hợp lệ");
  const d: any = await Deployment.create({
    project_id: oid(projectId), release_id: release?._id ?? null, environment, ref, status: "QUEUED", source: "github_actions", requested_by: oid(userId),
  });
  try {
    const { token } = await installationToken(p.repo.installation_id);
    await gh(`/repos/${p.repo.full_name}/actions/workflows/${encodeURIComponent(s.workflow)}/dispatches`, {
      token, method: "POST", body: { ref, inputs: { environment, release: release?.version ?? "", deployment_id: String(d._id) } },
    });
  } catch (e) {
    const st = e instanceof GithubError ? e.status : 0;
    const why = st === 404 ? `Không tìm thấy workflow ${s.workflow} trên ${ref} của ${p.repo.full_name} (thêm file mẫu vào .github/workflows/)`
      : st === 403 ? "GitHub App của ForgeAI thiếu quyền Actions: Read and write (GitHub → Settings → Developer settings → GitHub Apps)"
      : st === 422 ? `GitHub từ chối: ${(e as Error).message} (workflow cần có workflow_dispatch với các input environment, release, deployment_id)`
      : `Không gọi được GitHub: ${(e as Error).message}`;
    await Deployment.updateOne({ _id: d._id }, { $set: { status: "FAILURE", error: why, finished_at: new Date() } });
    throw new DeployFailure(st === 403 ? 403 : st === 404 ? 404 : 502, "DISPATCH_FAILED", why);
  }
  return Deployment.findById(d._id).lean();
}

/** webhook workflow_run (mọi action) của kho đã liên kết → cập nhật lượt deploy có id trong tiêu đề lần chạy. */
export async function onWorkflowRun(payload: any): Promise<boolean> {
  const run = payload?.workflow_run;
  const id = deploymentIdFromRun(run);
  if (!id) return false;
  const d: any = await Deployment.findById(id).select("status project_id").lean();
  if (!d || ["SUCCESS", "FAILURE", "CANCELLED"].includes(d.status)) return false;
  const p: any = await Project.findById(d.project_id).select("repo").lean();
  if (!p?.repo?.full_name || p.repo.full_name !== payload?.repository?.full_name) return false; // chỉ kho của chính dự án
  const status = statusFromRun(String(payload.action ?? ""), run);
  const $set: any = { status, run_url: run.html_url ?? null, workflow_run_id: run.id ?? null, sha: run.head_sha ?? null };
  if (status === "IN_PROGRESS") $set.started_at = new Date(run.run_started_at ?? Date.now());
  if (["SUCCESS", "FAILURE", "CANCELLED"].includes(status)) {
    $set.finished_at = new Date(run.updated_at ?? Date.now());
    if (status === "FAILURE") $set.error = `Workflow kết thúc: ${run.conclusion ?? "failure"}`;
  }
  await Deployment.updateOne({ _id: id }, { $set });
  return true;
}

const URL_RE = /^https?:\/\/\S{1,500}$/;

/** Workflow/CI báo địa chỉ (và tuỳ chọn trạng thái) của một lượt deploy, xác thực bằng khoá dự án. */
export async function reportDeploymentUpdate(key: unknown, deploymentId: string, body: { url?: unknown; sha?: unknown; status?: unknown; error?: unknown }) {
  const projectId = await projectByKey(key);
  const d: any = await Deployment.findOne({ _id: oid(deploymentId), project_id: oid(projectId) });
  if (!d) throw new DeployFailure(404, "DEPLOYMENT_NOT_FOUND", "Không tìm thấy lượt deploy");
  if (typeof body.url === "string" && URL_RE.test(body.url.trim())) d.url = body.url.trim();
  if (typeof body.sha === "string" && /^[0-9a-f]{7,40}$/i.test(body.sha)) d.sha = body.sha;
  const st = String(body.status ?? "").toUpperCase();
  if (["IN_PROGRESS", "SUCCESS", "FAILURE", "CANCELLED"].includes(st)) {
    d.status = st;
    if (st !== "IN_PROGRESS") d.finished_at = new Date();
    if (st === "FAILURE" && typeof body.error === "string") d.error = body.error.slice(0, 1000);
  }
  await d.save();
  return { ok: true };
}

/** CI ngoài GitHub Actions: tự báo một lượt deploy (tạo mới) bằng khoá dự án. */
export async function reportExternalDeployment(key: unknown, body: { environment?: unknown; ref?: unknown; sha?: unknown; status?: unknown; url?: unknown; version?: unknown }) {
  const projectId = await projectByKey(key);
  const st = String(body.status ?? "SUCCESS").toUpperCase();
  if (!["QUEUED", "IN_PROGRESS", "SUCCESS", "FAILURE", "CANCELLED"].includes(st)) throw new DeployFailure(400, "BAD_STATUS", "status không hợp lệ");
  const version = String(body.version ?? "").replace(/^v/, "");
  const release: any = version ? await Release.findOne({ project_id: oid(projectId), version }).select("_id").lean() : null;
  const d = await Deployment.create({
    project_id: oid(projectId), release_id: release?._id ?? null, environment: String(body.environment ?? "production").slice(0, 30),
    ref: body.ref ? String(body.ref).slice(0, 200) : null, sha: typeof body.sha === "string" ? body.sha.slice(0, 40) : null, status: st, source: "api",
    url: typeof body.url === "string" && URL_RE.test(body.url) ? body.url : null,
    finished_at: ["SUCCESS", "FAILURE", "CANCELLED"].includes(st) ? new Date() : null,
  });
  return { id: String(d._id) };
}

// ---------------- lỗi từ bản deploy ----------------

/** Nhận một hoặc nhiều lỗi (tối đa 20/lần). Lỗi mới (hoặc tái phát sau khi đã sửa) + bật tự tạo Bug → tạo Bug. */
export async function ingestErrors(key: unknown, body: any): Promise<{ accepted: number }> {
  const projectId = await projectByKey(key);
  const list: any[] = Array.isArray(body?.errors) ? body.errors.slice(0, 20) : [body];
  const setting: any = await DeploySetting.findOne({ project_id: oid(projectId) }).select("auto_bug").lean();
  let accepted = 0;
  for (const raw of list) {
    const e = cleanError(raw ?? {});
    if (!e) continue;
    accepted++;
    const g = await recordError(projectId, e);
    if (setting?.auto_bug && g && (g.isNew || g.regressed) && !g.doc.bug) {
      void createBugForError(projectId, String(g.doc._id), null).catch((err) => logger.warn(`[deploy] auto bug: ${err.message}`));
    }
  }
  return { accepted };
}

async function recordError(projectId: string, e: CleanError) {
  const fp = fingerprint(e);
  const now = new Date();
  const sample = { at: now, url: e.url, user_agent: e.userAgent, release: e.release, environment: e.environment };
  const before: any = await DeployError.findOneAndUpdate(
    { project_id: oid(projectId), fingerprint: fp },
    {
      $inc: { count: 1 },
      $set: { last_seen: now, ...(e.release ? { release: e.release } : {}), ...(e.environment ? { environment: e.environment } : {}) },
      $push: { samples: { $each: [sample], $slice: -5 } },
      $setOnInsert: { project_id: oid(projectId), fingerprint: fp, message: e.message, type: e.type, stack: e.stack, first_seen: now, status: "OPEN" },
    },
    { upsert: true, new: false },
  ).lean();
  const regressed = before?.status === "RESOLVED";
  if (regressed) await DeployError.updateOne({ _id: before._id }, { $set: { status: "OPEN" } });
  const doc: any = await DeployError.findOne({ project_id: oid(projectId), fingerprint: fp }).lean();
  return { doc, isNew: !before, regressed };
}

export async function listErrors(projectId: string, status?: string) {
  const q: any = { project_id: oid(projectId) };
  if (status && ["OPEN", "IGNORED", "RESOLVED"].includes(status)) q.status = status;
  return DeployError.find(q).sort({ last_seen: -1 }).limit(200).lean();
}

export async function setErrorStatus(projectId: string, errorId: string, status: unknown) {
  const st = String(status ?? "");
  if (!["OPEN", "IGNORED", "RESOLVED"].includes(st)) throw new DeployFailure(400, "BAD_STATUS", "Trạng thái không hợp lệ");
  const r = await DeployError.findOneAndUpdate({ _id: oid(errorId), project_id: oid(projectId) }, { $set: { status: st } }, { new: true }).lean();
  if (!r) throw new DeployFailure(404, "ERROR_NOT_FOUND", "Không tìm thấy lỗi");
  return r;
}

/** Tạo Bug ở mục Công việc từ một nhóm lỗi (người thao tác, hoặc thay mặt chủ dự án khi tự động). */
export async function createBugForError(projectId: string, errorId: string, actor: { userId: string; bearer: string } | null) {
  const g: any = await DeployError.findOne({ _id: oid(errorId), project_id: oid(projectId) }).lean();
  if (!g) throw new DeployFailure(404, "ERROR_NOT_FOUND", "Không tìm thấy lỗi");
  if (g.bug?.issue_id) return g.bug;
  let bearer: string; let wp: string;
  if (actor) { bearer = actor.bearer; wp = await workProjectFor(actor.userId, projectId); }
  else {
    const o = await ownerBearer(projectId);
    if (!o) throw new DeployFailure(409, "WORK_NOT_LINKED", "Dự án chưa có dự án ở mục Công việc");
    bearer = o.bearer; wp = o.workProjectId;
  }
  const r = await callWorkAs(bearer, "POST", `/api/projects/${wp}/issues`, {
    type: "BUG", priority: g.count >= 10 ? "CRITICAL" : "HIGH",
    title: `Lỗi bản deploy: ${g.type ? `${g.type}: ` : ""}${g.message}`.slice(0, 255),
    description: errorBugDescription(g), labels: ["deploy-error"], externalRef: `err:${g.fingerprint}`,
  });
  if (!r.ok) throw new DeployFailure(r.status === 403 ? 403 : 502, "WORK_ERROR", r.body?.detail ?? `Công việc trả ${r.status}`);
  const bug = { issue_id: String(r.body.id), key: r.body.key ?? null };
  await DeployError.updateOne({ _id: g._id }, { $set: { bug } });
  return bug;
}

/** Đường dẫn trang công việc trong app chung. */
export const issueUrl = (projectId: string, issueId: string) => `${webBase()}/project/${projectId}/work/issues/${issueId}`;
