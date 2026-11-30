import { MongoClient, ObjectId } from "mongodb";
import { Client } from "pg";
import type { BridgeProjectLink, CoreProject, CoreUser, Snapshot, WorkMember, WorkProject, WorkUser } from "./plan";

/**
 * Đọc ảnh chụp dữ liệu từ ba nguồn, chỉ ĐỌC: MongoDB (Lõi), PostgreSQL (module Công việc), SQLite của ForgeBridge
 * (bản đồ dự án đã liên kết). Cột mới (`core_id`, `core_project_id`) có thể chưa tồn tại ở cơ sở cũ: đọc mềm.
 */
const iso = (d: unknown) => (d instanceof Date ? d.toISOString() : d ? new Date(String(d)).toISOString() : null);

export async function readCore(mongoUri: string): Promise<Pick<Snapshot, "coreUsers" | "coreProjects">> {
  const client = new MongoClient(mongoUri);
  await client.connect();
  try {
    const db = client.db();
    const users = await db.collection("users").find({}, { projection: { email: 1, name: 1, password: 1, password_changed_at: 1, status: 1 } }).toArray();
    const projects = await db.collection("projects").find({}, { projection: { name: 1, owner_id: 1, members: 1, status: 1, work_link: 1 } }).toArray();
    return {
      coreUsers: users.map((u): CoreUser => ({
        id: String(u._id), email: String(u.email ?? ""), name: u.name ?? null, passwordHash: u.password ?? null,
        passwordChangedAt: iso(u.password_changed_at), status: u.status ?? null,
      })),
      coreProjects: projects.map((p): CoreProject => ({
        id: String(p._id), name: String(p.name ?? ""), ownerId: String(p.owner_id), trashed: !!p.status?.is_trashed,
        members: (p.members ?? []).map((m: any) => ({ userId: String(m.user_id instanceof ObjectId ? m.user_id : m.user_id), role: m.role, status: m.status })),
        workLinkId: p.work_link?.project_id ?? null,
      })),
    };
  } finally {
    await client.close();
  }
}

async function hasColumn(pg: Client, table: string, column: string): Promise<boolean> {
  const r = await pg.query("select 1 from information_schema.columns where table_name = $1 and column_name = $2", [table, column]);
  return (r.rowCount ?? 0) > 0;
}

export async function readWork(pgUrl: string): Promise<Pick<Snapshot, "workUsers" | "workProjects" | "workMembers">> {
  const pg = new Client({ connectionString: pgUrl });
  await pg.connect();
  try {
    const coreId = (await hasColumn(pg, "users", "core_id")) ? "core_id" : "null as core_id";
    const coreProject = (await hasColumn(pg, "projects", "core_project_id")) ? "core_project_id" : "null as core_project_id";
    const users = await pg.query(`select id, email, full_name, password_hash, password_changed_at, ${coreId} from users`);
    const projects = await pg.query(`select id, project_key, name, status, created_by, ${coreProject} from projects`);
    const members = await pg.query("select project_id, user_id, role from project_members");
    return {
      workUsers: users.rows.map((u): WorkUser => ({
        id: String(u.id), email: u.email, fullName: u.full_name, passwordHash: u.password_hash, passwordChangedAt: iso(u.password_changed_at), coreId: u.core_id,
      })),
      workProjects: projects.rows.map((p): WorkProject => ({
        id: String(p.id), key: p.project_key, name: p.name, status: p.status, createdBy: String(p.created_by), coreProjectId: p.core_project_id,
      })),
      workMembers: members.rows.map((m): WorkMember => ({ projectId: String(m.project_id), userId: String(m.user_id), role: m.role })),
    };
  } finally {
    await pg.end();
  }
}

export async function readBridge(dbPath: string | undefined): Promise<BridgeProjectLink[]> {
  if (!dbPath) return [];
  const { DatabaseSync } = await import("node:sqlite" as string);
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    return (db.prepare("select ss_project_id, wh_project_id from project_links").all() as any[]).map((r) => ({ ssProjectId: r.ss_project_id, whProjectId: r.wh_project_id }));
  } finally {
    db.close();
  }
}

export async function readSnapshot(opts: { mongo: string; pg: string; bridgeDb?: string }): Promise<Snapshot> {
  const [core, work, bridgeLinks] = await Promise.all([readCore(opts.mongo), readWork(opts.pg), readBridge(opts.bridgeDb)]);
  return { ...core, ...work, bridgeLinks };
}
