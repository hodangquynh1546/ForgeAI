import { beforeEach, describe, expect, it, jest } from "@jest/globals";

process.env.CORE_EVENTS_ENABLED = "true";
process.env.INTEGRATION_KEY = "k";

const users: any[] = [
  { _id: "u1", email: "An@x.vn", name: "An", status: "ACTIVE" },
  { _id: "u2", email: "binh@x.vn", name: "", status: "INACTIVE" },
  { _id: "u3", email: "chi@x.vn", name: "Chi", status: "ACTIVE" },
];
const projects: any[] = [
  { _id: "p1", name: "Shop", description: "Bán hàng", owner_id: "u1", status: { is_trashed: false },
    members: [{ user_id: "u1", role: "owner", status: "accepted" }, { user_id: "u2", role: "viewer", status: "accepted" }, { user_id: "u3", role: "editor", status: "pending" }] },
];
let outbox: any[] = [];
const links: Record<string, any> = {};
let workAnswer: any = null;
const sent: any[] = [];

const q = (value: any) => ({ select: () => ({ lean: async () => value }), sort: () => ({ limit: () => ({ lean: async () => value }) }) });

jest.mock("../../../../internal/model/user", () => ({
  __esModule: true,
  default: {
    findById: (id: string) => q(users.find((u) => u._id === id) ?? null),
    find: (f: any) => q(f?._id?.$in ? users.filter((u) => f._id.$in.includes(u._id)) : users),
  },
}));
jest.mock("../../../../internal/model/project", () => ({
  __esModule: true,
  default: { findById: (id: string) => q(projects.find((p) => p._id === id) ?? null), find: () => q(projects) },
}));
jest.mock("../../../../internal/model/core_outbox", () => ({
  __esModule: true,
  default: {
    find: () => q(outbox.filter((r) => r.pending && r.next_at <= new Date())),
    updateMany: async (f: any, u: any) => { outbox.filter((r) => f._id.$in.includes(r._id)).forEach((r) => Object.assign(r, u.$set)); },
    updateOne: async (f: any, u: any) => {
      const r = outbox.find((x) => x._id === f._id);
      if (r) { Object.assign(r, u.$set); r.attempts += u.$inc?.attempts ?? 0; }
    },
  },
}));
jest.mock("../work/domain/service", () => ({ rememberWorkLink: async (id: string, link: any) => { links[id] = link; } }));
jest.mock("./workClient", () => ({
  callWork: async (_m: string, _p: string, body: any) => { sent.push(body); return workAnswer; },
}));

import { dispatchOnce, projectState, userState } from "./events";

const row = (type: string, entity_id: string) => ({ _id: `${type}-${entity_id}`, type, entity_id, pending: true, attempts: 0, next_at: new Date(0) });

describe("Core → Work events", () => {
  beforeEach(() => {
    outbox = [];
    sent.length = 0;
    for (const k of Object.keys(links)) delete links[k];
  });

  it("describes users and projects the way the Work module needs them", async () => {
    expect(await userState("u2")).toEqual({ coreId: "u2", email: "binh@x.vn", name: "binh", locked: true });
    expect(await projectState("p1")).toEqual({
      coreProjectId: "p1", name: "Shop", description: "Bán hàng", archived: false,
      owner: { coreId: "u1", email: "an@x.vn", name: "An", role: "owner" },
      members: [{ coreId: "u2", email: "binh@x.vn", name: "binh", role: "viewer" }], // pending invitations are not members
    });
  });

  it("sends the latest state, remembers the Work project and marks the rows sent", async () => {
    outbox = [row("user", "u1"), row("project", "p1"), row("project", "gone")];
    workAnswer = { ok: true, status: 200, body: { users: 1, failures: [], projects: [{ coreProjectId: "p1", workProjectId: "w1", key: "SHOP", workspaceId: "ws", teamId: "t", created: true }] } };

    expect(await dispatchOnce()).toBe(2);
    expect(sent[0].users).toHaveLength(1);
    expect(sent[0].projects.map((p: any) => p.coreProjectId)).toEqual(["p1"]);
    expect(links.p1).toEqual({ project_id: "w1", project_key: "SHOP", workspace_id: "ws", team_id: "t" });
    expect(outbox.every((r) => r.pending === false)).toBe(true); // the deleted project too: nothing left to send
  });

  it("retries refused items and a Work outage later, with backoff", async () => {
    outbox = [row("user", "u1"), row("project", "p1")];
    workAnswer = { ok: true, status: 200, body: { users: 1, projects: [], failures: [{ kind: "project", id: "p1", code: "X", message: "nope" }] } };
    expect(await dispatchOnce()).toBe(1);
    const p1 = outbox.find((r) => r.entity_id === "p1");
    expect(p1.pending).toBe(true);
    expect(p1.attempts).toBe(1);
    expect(p1.last_error).toContain("nope");
    expect(p1.next_at.getTime()).toBeGreaterThan(Date.now());

    outbox = [row("user", "u3")];
    workAnswer = { ok: false, status: 503 };
    expect(await dispatchOnce()).toBe(0);
    expect(outbox[0].attempts).toBe(1);
    expect(outbox[0].pending).toBe(true);
  });
});
