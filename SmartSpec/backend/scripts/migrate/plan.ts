/**
 * Kế hoạch gộp dữ liệu hai cơ sở (MongoDB của Lõi/SmartSpec + PostgreSQL của module Công việc/WorkHub) về mô hình đích:
 * Lõi sở hữu người dùng, dự án, thành viên; module Công việc chỉ tham chiếu bằng id của Lõi (`users.core_id`,
 * `projects.core_project_id`). Hàm thuần (không I/O) để chạy thử, đối soát và kiểm thử được; bản đồ chuyển đổi là các
 * bảng liên kết sẵn có của ForgeBridge.
 */

export type CoreRole = "owner" | "editor" | "viewer";

export interface CoreUser {
  id: string;
  email: string;
  name?: string | null;
  passwordHash?: string | null;
  passwordChangedAt?: string | null;
  status?: string | null;
}

export interface CoreProject {
  id: string;
  name: string;
  ownerId: string;
  trashed: boolean;
  members: Array<{ userId: string; role: CoreRole; status: string }>;
  workLinkId?: string | null;
}

export interface WorkUser {
  id: string;
  email: string;
  fullName: string;
  passwordHash: string;
  passwordChangedAt?: string | null;
  coreId?: string | null;
}

export interface WorkProject {
  id: string;
  key: string;
  name: string;
  status: string;
  createdBy: string;
  coreProjectId?: string | null;
}

export interface WorkMember {
  projectId: string;
  userId: string;
  role: string;
}

export interface BridgeProjectLink {
  ssProjectId: string;
  whProjectId: string;
}

export interface Snapshot {
  coreUsers: CoreUser[];
  coreProjects: CoreProject[];
  workUsers: WorkUser[];
  workProjects: WorkProject[];
  workMembers: WorkMember[];
  bridgeLinks: BridgeProjectLink[];
}

export type UserAction =
  | { kind: "link"; email: string; coreId: string; workId: string; adoptWorkPassword: boolean }
  | { kind: "already-linked"; email: string; coreId: string; workId: string }
  | { kind: "create-core-user"; email: string; workId: string; name: string; passwordHash: string | null }
  | { kind: "core-only"; email: string; coreId: string };

export type ProjectAction =
  | { kind: "link"; coreProjectId: string; workProjectId: string; source: "bridge" | "existing" }
  | { kind: "create-work-project"; coreProjectId: string; name: string }
  | { kind: "create-core-project"; workProjectId: string; name: string; ownerEmail: string | null; archived: boolean };

export type MemberAction =
  | { kind: "add-core-member"; coreProjectId: string | null; workProjectId: string; email: string; role: CoreRole }
  | { kind: "add-work-member"; coreProjectId: string; workProjectId: string | null; email: string; role: string }
  | { kind: "raise-core-role"; coreProjectId: string; email: string; from: CoreRole; to: CoreRole };

export interface Conflict {
  kind: string;
  detail: string;
}

export interface MergePlan {
  users: UserAction[];
  projects: ProjectAction[];
  members: MemberAction[];
  conflicts: Conflict[];
  stats: Record<string, number>;
}

export const normalizeEmail = (e: string) => String(e ?? "").trim().toLowerCase();

/** Tài khoản đã bị xoá (ẩn danh) ở module Công việc: không mang sang. */
const isDeletedWorkUser = (u: WorkUser) => /@deleted\.invalid$/.test(u.email);

/** Vai trò dự án ở Công việc → vai trò ở Lõi (Quản lý/Thành viên/Xem). */
export function coreRoleOf(workRole: string): CoreRole {
  return workRole === "STAKEHOLDER" ? "viewer" : "editor";
}

/** Vai trò ở Lõi → vai trò mặc định ở Công việc (cùng luật ForgeBridge đang dùng). */
export function workRoleOf(role: CoreRole): string {
  return role === "owner" ? "PROJECT_MANAGER" : role === "editor" ? "DEVELOPER" : "STAKEHOLDER";
}

const RANK: Record<CoreRole, number> = { viewer: 0, editor: 1, owner: 2 };

/** Hash bcrypt của WorkHub (DelegatingPasswordEncoder: "{bcrypt}$2a$…") dùng được ở Lõi (bcrypt Node) khi bỏ tiền tố. */
export function portableBcrypt(hash: string | null | undefined): string | null {
  if (!hash) return null;
  const raw = hash.startsWith("{bcrypt}") ? hash.slice("{bcrypt}".length) : hash.startsWith("{") ? null : hash;
  return raw && /^\$2[aby]\$\d{2}\$.{53}$/.test(raw) ? raw : null;
}

const newer = (a?: string | null, b?: string | null) => !!a && (!b || new Date(a).getTime() > new Date(b).getTime());

export function buildPlan(s: Snapshot): MergePlan {
  const conflicts: Conflict[] = [];
  const users: UserAction[] = [];

  // ---------------------------------------------------------------- người dùng (khoá: email)
  const coreByEmail = new Map<string, CoreUser>();
  for (const u of s.coreUsers) {
    const e = normalizeEmail(u.email);
    if (coreByEmail.has(e)) conflicts.push({ kind: "duplicate-core-email", detail: `${e}: ${coreByEmail.get(e)!.id}, ${u.id}` });
    else coreByEmail.set(e, u);
  }
  const coreById = new Map(s.coreUsers.map((u) => [u.id, u]));
  const workById = new Map(s.workUsers.map((u) => [u.id, u]));
  const emailOfWork = (id: string) => normalizeEmail(workById.get(id)?.email ?? "");
  const emailOfCore = (id: string) => normalizeEmail(coreById.get(id)?.email ?? "");

  const seenCore = new Set<string>();
  for (const w of s.workUsers) {
    if (isDeletedWorkUser(w)) continue;
    const e = normalizeEmail(w.email);
    const c = coreByEmail.get(e);
    if (c) {
      seenCore.add(c.id);
      if (w.coreId && w.coreId !== c.id) {
        conflicts.push({ kind: "core-id-mismatch", detail: `${e}: Công việc trỏ tới ${w.coreId}, Lõi có ${c.id}` });
      } else if (w.coreId === c.id) {
        users.push({ kind: "already-linked", email: e, coreId: c.id, workId: w.id });
      } else {
        const adopt = newer(w.passwordChangedAt, c.passwordChangedAt) && !!portableBcrypt(w.passwordHash);
        users.push({ kind: "link", email: e, coreId: c.id, workId: w.id, adoptWorkPassword: adopt });
      }
    } else if (w.coreId) {
      conflicts.push({ kind: "dangling-core-id", detail: `${e}: core_id ${w.coreId} không còn ở Lõi` });
    } else {
      const hash = portableBcrypt(w.passwordHash);
      if (!hash) conflicts.push({ kind: "password-not-portable", detail: `${e}: sẽ nhận mật khẩu tạm và phải đổi` });
      users.push({ kind: "create-core-user", email: e, workId: w.id, name: w.fullName, passwordHash: hash });
    }
  }
  for (const c of s.coreUsers) {
    if (!seenCore.has(c.id) && coreByEmail.get(normalizeEmail(c.email))?.id === c.id) {
      users.push({ kind: "core-only", email: normalizeEmail(c.email), coreId: c.id });
    }
  }

  // ---------------------------------------------------------------- dự án
  const projects: ProjectAction[] = [];
  const coreProjectById = new Map(s.coreProjects.map((p) => [p.id, p]));
  const workProjectById = new Map(s.workProjects.map((p) => [p.id, p]));
  const pairs = new Map<string, string>(); // core → work
  const linkedWork = new Set<string>();

  const pair = (coreId: string, workId: string, source: "bridge" | "existing") => {
    const prevWork = pairs.get(coreId);
    if (prevWork && prevWork !== workId) {
      conflicts.push({ kind: "project-linked-twice", detail: `dự án Lõi ${coreId} ↔ ${prevWork} và ${workId}` });
      return;
    }
    if (linkedWork.has(workId) && prevWork !== workId) {
      conflicts.push({ kind: "work-project-linked-twice", detail: `dự án Công việc ${workId} đã gắn với dự án Lõi khác` });
      return;
    }
    if (prevWork === workId) return;
    pairs.set(coreId, workId);
    linkedWork.add(workId);
    projects.push({ kind: "link", coreProjectId: coreId, workProjectId: workId, source });
  };

  for (const p of s.workProjects) if (p.coreProjectId) {
    if (coreProjectById.has(p.coreProjectId)) pair(p.coreProjectId, p.id, "existing");
    else conflicts.push({ kind: "dangling-core-project", detail: `Công việc ${p.key}: core_project_id ${p.coreProjectId} không còn ở Lõi` });
  }
  for (const p of s.coreProjects) if (p.workLinkId) {
    if (workProjectById.has(p.workLinkId)) pair(p.id, p.workLinkId, "existing");
    else conflicts.push({ kind: "dangling-work-link", detail: `Lõi ${p.name}: work_link ${p.workLinkId} không còn ở Công việc` });
  }
  for (const l of s.bridgeLinks) {
    if (!coreProjectById.has(l.ssProjectId) || !workProjectById.has(l.whProjectId)) {
      conflicts.push({ kind: "dangling-bridge-link", detail: `Bridge ${l.ssProjectId} ↔ ${l.whProjectId}: một bên không còn` });
      continue;
    }
    pair(l.ssProjectId, l.whProjectId, "bridge");
  }
  for (const p of s.coreProjects) {
    if (!pairs.has(p.id) && !p.trashed) projects.push({ kind: "create-work-project", coreProjectId: p.id, name: p.name });
  }
  for (const p of s.workProjects) {
    if (!linkedWork.has(p.id)) {
      const owner = emailOfWork(p.createdBy) || null;
      projects.push({ kind: "create-core-project", workProjectId: p.id, name: p.name, ownerEmail: owner, archived: p.status === "ARCHIVED" });
    }
  }

  // ---------------------------------------------------------------- thành viên (khoá: email trong từng cặp dự án)
  const members: MemberAction[] = [];
  const workMembersOf = new Map<string, Map<string, string[]>>(); // work project → email → roles
  for (const m of s.workMembers) {
    const e = emailOfWork(m.userId);
    if (!e || /@deleted\.invalid$/.test(e)) continue;
    const byEmail = workMembersOf.get(m.projectId) ?? new Map<string, string[]>();
    byEmail.set(e, [...(byEmail.get(e) ?? []), m.role]);
    workMembersOf.set(m.projectId, byEmail);
  }
  const bestCoreRole = (roles: string[]): CoreRole => roles.map(coreRoleOf).sort((a, b) => RANK[b] - RANK[a])[0];

  const coreMembersOf = (p: CoreProject) => {
    const out = new Map<string, CoreRole>();
    const owner = emailOfCore(p.ownerId);
    if (owner) out.set(owner, "owner");
    for (const m of p.members) {
      if (m.status !== "accepted") continue;
      const e = emailOfCore(m.userId);
      if (e && !out.has(e)) out.set(e, m.role);
    }
    return out;
  };

  for (const p of s.coreProjects) {
    const workId = pairs.get(p.id) ?? null;
    if (!workId && p.trashed) continue; // thùng rác, không tạo ở Công việc: không có gì để gộp
    const core = coreMembersOf(p);
    const work = workId ? workMembersOf.get(workId) ?? new Map<string, string[]>() : new Map<string, string[]>();
    work.forEach((roles, email) => {
      const want = bestCoreRole(roles);
      const have = core.get(email);
      if (!have) members.push({ kind: "add-core-member", coreProjectId: p.id, workProjectId: workId!, email, role: want });
      else if (RANK[want] > RANK[have]) members.push({ kind: "raise-core-role", coreProjectId: p.id, email, from: have, to: want });
    });
    core.forEach((role, email) => {
      if (!work.has(email)) members.push({ kind: "add-work-member", coreProjectId: p.id, workProjectId: workId, email, role: workRoleOf(role) });
    });
  }
  for (const p of s.workProjects) {
    if (linkedWork.has(p.id)) continue;
    (workMembersOf.get(p.id) ?? new Map<string, string[]>()).forEach((roles, email) => {
      members.push({ kind: "add-core-member", coreProjectId: null, workProjectId: p.id, email, role: bestCoreRole(roles) });
    });
  }

  const count = <T extends { kind: string }>(xs: T[], prefix: string) =>
    xs.reduce<Record<string, number>>((acc, x) => ({ ...acc, [`${prefix}.${x.kind}`]: (acc[`${prefix}.${x.kind}`] ?? 0) + 1 }), {});
  const stats = {
    "source.coreUsers": s.coreUsers.length,
    "source.workUsers": s.workUsers.filter((u) => !isDeletedWorkUser(u)).length,
    "source.coreProjects": s.coreProjects.length,
    "source.workProjects": s.workProjects.length,
    "source.bridgeLinks": s.bridgeLinks.length,
    ...count(users, "users"),
    ...count(projects, "projects"),
    ...count(members, "members"),
    conflicts: conflicts.length,
  };
  return { users, projects, members, conflicts, stats };
}

/**
 * Đối soát sau khi gộp (chạy trên bản sao ở sprint 5, trên dữ liệu thật ở sprint 6): mọi người dùng Công việc còn sống
 * có `core_id` trỏ tới một người dùng Lõi cùng email, mọi dự án Công việc có dự án Lõi, mọi cặp dự án có cùng tập
 * thành viên (theo email). Trả danh sách sai khác; rỗng = khớp.
 */
export function reconcile(s: Snapshot): string[] {
  const issues: string[] = [];
  const coreById = new Map(s.coreUsers.map((u) => [u.id, u]));
  for (const w of s.workUsers) {
    if (isDeletedWorkUser(w)) continue;
    const c = w.coreId ? coreById.get(w.coreId) : undefined;
    if (!c) issues.push(`người dùng Công việc ${w.email} chưa có core_id hợp lệ`);
    else if (normalizeEmail(c.email) !== normalizeEmail(w.email)) issues.push(`${w.email}: core_id trỏ tới ${c.email}`);
  }
  const replan = buildPlan(s);
  for (const p of replan.projects) {
    if (p.kind === "create-core-project") issues.push(`dự án Công việc ${p.name} chưa có dự án Lõi`);
    if (p.kind === "create-work-project") issues.push(`dự án Lõi ${p.name} chưa có dự án Công việc`);
  }
  for (const m of replan.members) {
    if (m.kind === "add-core-member" || m.kind === "add-work-member") issues.push(`thành viên ${m.email} lệch ở dự án ${m.coreProjectId ?? m.workProjectId}`);
  }
  return issues;
}

export function renderReport(plan: MergePlan, title: string, extra: string[] = []): string {
  const lines = [`# ${title}`, "", ...extra, "", "## Số liệu", "", "| Mục | Số |", "|---|---|"];
  for (const [k, v] of Object.entries(plan.stats)) lines.push(`| ${k} | ${v} |`);
  lines.push("", `## Xung đột (${plan.conflicts.length})`, "");
  if (!plan.conflicts.length) lines.push("Không có.");
  for (const c of plan.conflicts) lines.push(`- **${c.kind}**: ${c.detail}`);
  const section = (name: string, rows: Array<Record<string, unknown>>) => {
    lines.push("", `## ${name} (${rows.length})`, "");
    for (const r of rows.slice(0, 500)) lines.push(`- ${Object.entries(r).map(([k, v]) => `${k}=${k === "passwordHash" ? (v ? "bcrypt" : "—") : v}`).join(", ")}`);
    if (rows.length > 500) lines.push(`- … và ${rows.length - 500} dòng nữa (xem plan.json)`);
  };
  section("Người dùng", plan.users as any);
  section("Dự án", plan.projects as any);
  section("Thành viên", plan.members as any);
  return lines.join("\n") + "\n";
}
