import { describe, expect, it } from "@jest/globals";
import { buildPlan, coreRoleOf, portableBcrypt, reconcile, renderReport, Snapshot, workRoleOf } from "./plan";

const BCRYPT = "$2a$10$" + "a".repeat(53);

function base(): Snapshot {
  return {
    coreUsers: [
      { id: "c-an", email: "An@x.vn", name: "An", passwordHash: BCRYPT, passwordChangedAt: "2026-01-01T00:00:00Z" },
      { id: "c-binh", email: "binh@x.vn", name: "Bình", passwordHash: BCRYPT, passwordChangedAt: "2026-06-01T00:00:00Z" },
      { id: "c-chi", email: "chi@x.vn", name: "Chi" },
    ],
    coreProjects: [
      { id: "cp-shop", name: "Shop", ownerId: "c-an", trashed: false, members: [{ userId: "c-binh", role: "viewer", status: "accepted" }, { userId: "c-chi", role: "editor", status: "pending" }] },
      { id: "cp-new", name: "Chỉ ở Lõi", ownerId: "c-binh", trashed: false, members: [] },
      { id: "cp-trash", name: "Đã xoá", ownerId: "c-binh", trashed: true, members: [] },
    ],
    workUsers: [
      { id: "w-an", email: "an@x.vn", fullName: "An", passwordHash: "{bcrypt}" + BCRYPT, passwordChangedAt: "2026-03-01T00:00:00Z" },
      { id: "w-binh", email: "binh@x.vn", fullName: "Bình", passwordHash: "{bcrypt}" + BCRYPT, passwordChangedAt: "2026-01-01T00:00:00Z" },
      { id: "w-dung", email: "dung@x.vn", fullName: "Dũng", passwordHash: "{bcrypt}" + BCRYPT },
      { id: "w-gone", email: "deleted-1@deleted.invalid", fullName: "Người dùng đã xóa", passwordHash: "{noop}x" },
    ],
    workProjects: [
      { id: "wp-shop", key: "SHOP", name: "Shop", status: "ACTIVE", createdBy: "w-an" },
      { id: "wp-only", key: "OPS", name: "Chỉ ở Công việc", status: "ARCHIVED", createdBy: "w-dung" },
    ],
    workMembers: [
      { projectId: "wp-shop", userId: "w-an", role: "PROJECT_MANAGER" },
      { projectId: "wp-shop", userId: "w-binh", role: "DEVELOPER" },
      { projectId: "wp-shop", userId: "w-binh", role: "STAKEHOLDER" },
      { projectId: "wp-shop", userId: "w-dung", role: "QA_ENGINEER" },
      { projectId: "wp-only", userId: "w-dung", role: "PROJECT_MANAGER" },
      { projectId: "wp-only", userId: "w-gone", role: "DEVELOPER" },
    ],
    bridgeLinks: [{ ssProjectId: "cp-shop", whProjectId: "wp-shop" }],
  };
}

describe("merge plan", () => {
  it("links users by e-mail, creates the missing Core accounts and keeps the newer password", () => {
    const plan = buildPlan(base());
    expect(plan.users).toEqual(expect.arrayContaining([
      { kind: "link", email: "an@x.vn", coreId: "c-an", workId: "w-an", adoptWorkPassword: true },
      { kind: "link", email: "binh@x.vn", coreId: "c-binh", workId: "w-binh", adoptWorkPassword: false },
      { kind: "create-core-user", email: "dung@x.vn", workId: "w-dung", name: "Dũng", passwordHash: BCRYPT },
      { kind: "core-only", email: "chi@x.vn", coreId: "c-chi" },
    ]));
    expect(plan.users.find((u) => u.email.includes("deleted"))).toBeUndefined();
  });

  it("pairs projects through the Bridge map and plans the missing side", () => {
    const plan = buildPlan(base());
    expect(plan.projects).toEqual(expect.arrayContaining([
      { kind: "link", coreProjectId: "cp-shop", workProjectId: "wp-shop", source: "bridge" },
      { kind: "create-work-project", coreProjectId: "cp-new", name: "Chỉ ở Lõi" },
      { kind: "create-core-project", workProjectId: "wp-only", name: "Chỉ ở Công việc", ownerEmail: "dung@x.vn", archived: true },
    ]));
    expect(plan.projects.some((p) => p.kind === "create-work-project" && p.coreProjectId === "cp-trash")).toBe(false);
  });

  it("merges members as a union and never lowers a role", () => {
    const plan = buildPlan(base());
    expect(plan.members).toEqual(expect.arrayContaining([
      { kind: "raise-core-role", coreProjectId: "cp-shop", email: "binh@x.vn", from: "viewer", to: "editor" },
      { kind: "add-core-member", coreProjectId: "cp-shop", workProjectId: "wp-shop", email: "dung@x.vn", role: "editor" },
      { kind: "add-work-member", coreProjectId: "cp-new", workProjectId: null, email: "binh@x.vn", role: "PROJECT_MANAGER" },
      { kind: "add-core-member", coreProjectId: null, workProjectId: "wp-only", email: "dung@x.vn", role: "editor" },
    ]));
    // the owner (an) is PROJECT_MANAGER on the Work side already: nothing to do; pending invitations do not count
    expect(plan.members.some((m) => m.email === "an@x.vn")).toBe(false);
    expect(plan.members.some((m) => m.email === "chi@x.vn")).toBe(false);
    expect(plan.members.some((m) => m.email.includes("deleted"))).toBe(false);
  });

  it("reports conflicts instead of guessing", () => {
    const s = base();
    s.workUsers[0].coreId = "someone-else";
    s.bridgeLinks.push({ ssProjectId: "cp-new", whProjectId: "wp-shop" }, { ssProjectId: "cp-gone", whProjectId: "wp-only" });
    s.coreUsers.push({ id: "c-an-2", email: "an@x.vn" });
    const kinds = buildPlan(s).conflicts.map((c) => c.kind).sort();
    expect(kinds).toEqual(["core-id-mismatch", "dangling-bridge-link", "duplicate-core-email", "work-project-linked-twice"]);
  });

  it("is idempotent once the links exist, and reconciliation is then empty", () => {
    const s = base();
    // the state after a successful merge
    s.coreUsers.push({ id: "c-dung", email: "dung@x.vn" });
    s.workUsers = s.workUsers.map((u) => ({ ...u, coreId: { "w-an": "c-an", "w-binh": "c-binh", "w-dung": "c-dung" }[u.id] ?? null }));
    s.coreProjects.push({ id: "cp-ops", name: "Chỉ ở Công việc", ownerId: "c-dung", trashed: false, members: [] });
    s.coreProjects = s.coreProjects.filter((p) => p.id !== "cp-new");
    s.workProjects = s.workProjects.map((p) => ({ ...p, coreProjectId: p.id === "wp-shop" ? "cp-shop" : "cp-ops" }));
    s.coreProjects[0].members = [{ userId: "c-binh", role: "editor", status: "accepted" }, { userId: "c-dung", role: "editor", status: "accepted" }];
    const plan = buildPlan(s);
    expect(plan.projects.every((p) => p.kind === "link" && p.source === "existing")).toBe(true);
    expect(plan.users.filter((u) => u.kind !== "already-linked" && u.kind !== "core-only")).toEqual([]);
    expect(reconcile(s)).toEqual([]);
  });

  it("reconciliation lists what is still different before the merge", () => {
    const issues = reconcile(base());
    expect(issues.length).toBeGreaterThan(3);
    expect(issues.some((i) => i.includes("dung@x.vn"))).toBe(true);
  });

  it("report never prints a password hash", () => {
    const text = renderReport(buildPlan(base()), "Thử");
    expect(text).not.toContain(BCRYPT);
    expect(text).toContain("## Xung đột");
  });
});

describe("helpers", () => {
  it("maps roles both ways", () => {
    expect(coreRoleOf("STAKEHOLDER")).toBe("viewer");
    expect(coreRoleOf("SCRUM_MASTER")).toBe("editor");
    expect(workRoleOf("owner")).toBe("PROJECT_MANAGER");
    expect(workRoleOf("viewer")).toBe("STAKEHOLDER");
  });

  it("keeps only real bcrypt hashes", () => {
    expect(portableBcrypt("{bcrypt}" + BCRYPT)).toBe(BCRYPT);
    expect(portableBcrypt(BCRYPT)).toBe(BCRYPT);
    expect(portableBcrypt("{noop}secret")).toBeNull();
    expect(portableBcrypt("{bcrypt}short")).toBeNull();
    expect(portableBcrypt(null)).toBeNull();
  });
});
