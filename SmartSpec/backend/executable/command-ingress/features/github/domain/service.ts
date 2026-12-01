import jwt from "jsonwebtoken";
import GithubInstallation from "../../../../../internal/model/github_installation";
import Project from "../../../../../internal/model/project";
import env from "../../../utils/env";
import { appJwt, gh, GithubError, githubEnabled, installationToken } from "./app";

/**
 * Cài GitHub App và chọn kho cho dự án (sprint 10).
 *   1. Chủ dự án bấm "Kết nối GitHub" → `installUrl` (state ký bằng JWT_SECRET: dự án + người, 10 phút).
 *   2. GitHub chuyển về `GET /api/github/setup?installation_id&state[&code]` → `completeSetup`: kiểm tra state, xác minh
 *      người cài thật sự có quyền với lần cài (OAuth `code` → `GET /user/installations`), lưu lần cài, gắn với dự án.
 *   3. Chọn kho trong các kho lần cài cho phép → `project.repo`.
 * ForgeAI chỉ lưu tham chiếu (id, tên, nhánh mặc định); mã nguồn ở GitHub.
 */
export class GithubSetupError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    Object.setPrototypeOf(this, GithubSetupError.prototype);
  }
}

const ensureEnabled = () => {
  if (!githubEnabled() || !env.GITHUB_APP_SLUG) throw new GithubSetupError(503, "GITHUB_DISABLED", "Chưa cấu hình GitHub App (GITHUB_APP_ID, GITHUB_APP_SLUG, GITHUB_APP_PRIVATE_KEY)");
};

export async function isProjectOwner(userId: string, projectId: string): Promise<boolean> {
  const p: any = await Project.findById(projectId).select("owner_id members").lean();
  if (!p) return false;
  if (String(p.owner_id) === String(userId)) return true;
  return (p.members ?? []).some((m: any) => String(m.user_id) === String(userId) && m.role === "owner" && m.status === "accepted");
}

export function installUrl(userId: string, projectId: string): string {
  ensureEnabled();
  const state = jwt.sign({ typ: "gh_install", p: projectId, u: userId }, env.JWT_SECRET, { expiresIn: "10m" });
  return `${env.GITHUB_WEB_URL.replace(/\/$/, "")}/apps/${env.GITHUB_APP_SLUG}/installations/new?state=${encodeURIComponent(state)}`;
}

export function readState(state: string): { projectId: string; userId: string } {
  try {
    const p = jwt.verify(String(state ?? ""), env.JWT_SECRET) as any;
    if (p.typ !== "gh_install" || !p.p || !p.u) throw new Error("typ");
    return { projectId: String(p.p), userId: String(p.u) };
  } catch {
    throw new GithubSetupError(400, "INVALID_STATE", "Liên kết cài đặt đã hết hạn hoặc không hợp lệ, hãy bấm Kết nối GitHub lại");
  }
}

/** Người vừa cài có quyền với lần cài này không (OAuth của GitHub App). */
async function userCanAccess(installationId: number, code: string | undefined): Promise<boolean> {
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) return env.DEV; // dev: chấp nhận; production: bắt buộc cấu hình
  if (!code) return false;
  const res = await fetch(`${env.GITHUB_WEB_URL.replace(/\/$/, "")}/login/oauth/access_token`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code }),
  });
  const body: any = await res.json().catch(() => ({}));
  if (!body.access_token) return false;
  for (let page = 1; page <= 5; page++) {
    const r = await gh<{ installations: Array<{ id: number }> }>(`/user/installations?per_page=100&page=${page}`, { token: body.access_token });
    if (r.installations.some((i) => Number(i.id) === installationId)) return true;
    if (r.installations.length < 100) break;
  }
  return false;
}

export async function completeSetup(q: { installationId: number; state: string; code?: string }): Promise<{ projectId: string }> {
  ensureEnabled();
  const { projectId, userId } = readState(q.state);
  if (!(await isProjectOwner(userId, projectId))) throw new GithubSetupError(403, "NOT_OWNER", "Chỉ chủ dự án được kết nối GitHub");
  if (!Number.isInteger(q.installationId) || q.installationId <= 0) throw new GithubSetupError(400, "INVALID_INSTALLATION", "Thiếu installation_id");
  if (!(await userCanAccess(q.installationId, q.code))) throw new GithubSetupError(403, "INSTALLATION_NOT_YOURS", "Không xác minh được bạn có quyền với lần cài GitHub App này");
  const inst = await gh<any>(`/app/installations/${q.installationId}`, { token: appJwt() });
  await GithubInstallation.updateOne(
    { installation_id: q.installationId },
    {
      $set: { account_login: inst.account?.login ?? "?", account_type: inst.account?.type ?? null, repository_selection: inst.repository_selection ?? null, suspended_at: inst.suspended_at ? new Date(inst.suspended_at) : null, deleted_at: null, updated_at: new Date() },
      $setOnInsert: { installed_by: userId, created_at: new Date() },
      $addToSet: { project_ids: projectId },
    },
    { upsert: true },
  );
  return { projectId };
}

export interface RepoRow { installationId: number; account: string; id: number; fullName: string; private: boolean; defaultBranch: string; htmlUrl: string }

export async function listRepos(projectId: string): Promise<RepoRow[]> {
  ensureEnabled();
  const installs: any[] = await GithubInstallation.find({ project_ids: projectId, deleted_at: null, suspended_at: null }).lean();
  const out: RepoRow[] = [];
  for (const inst of installs) {
    const { token } = await installationToken(inst.installation_id);
    for (let page = 1; page <= 3; page++) {
      const r = await gh<{ repositories: any[] }>(`/installation/repositories?per_page=100&page=${page}`, { token });
      r.repositories.forEach((x) => out.push({ installationId: inst.installation_id, account: inst.account_login, id: x.id, fullName: x.full_name, private: !!x.private, defaultBranch: x.default_branch ?? "main", htmlUrl: x.html_url }));
      if (r.repositories.length < 100) break;
    }
  }
  return out;
}

export async function linkRepo(userId: string, projectId: string, fullName: string) {
  const repos = await listRepos(projectId);
  const repo = repos.find((r) => r.fullName.toLowerCase() === String(fullName ?? "").toLowerCase());
  if (!repo) throw new GithubSetupError(404, "REPO_NOT_AVAILABLE", "Kho không thuộc các lần cài GitHub App của dự án này");
  const value = { installation_id: repo.installationId, repo_id: repo.id, full_name: repo.fullName, default_branch: repo.defaultBranch, private: repo.private, html_url: repo.htmlUrl, linked_by: userId, linked_at: new Date() };
  await Project.updateOne({ _id: projectId }, { $set: { repo: value } });
  return value;
}

export async function unlinkRepo(projectId: string): Promise<void> {
  await Project.updateOne({ _id: projectId }, { $set: { repo: null } });
}

export async function repoStatus(projectId: string) {
  const p: any = await Project.findById(projectId).select("repo").lean();
  const installs: any[] = await GithubInstallation.find({ project_ids: projectId, deleted_at: null }).select("installation_id account_login suspended_at").lean();
  return {
    enabled: githubEnabled() && !!env.GITHUB_APP_SLUG,
    repo: p?.repo ?? null,
    installations: installs.map((i) => ({ installationId: i.installation_id, account: i.account_login, suspended: !!i.suspended_at })),
  };
}

export { GithubError };
