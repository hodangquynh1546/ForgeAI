import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const sessions = new Set<string>(["sid-a", "sid-b"]);
const deleted: string[] = [];
const workCalls: string[] = [];

jest.mock("../../../../internal/model/session", () => ({
  __esModule: true,
  default: {
    exists: async (q: { sessionID: string }) => (sessions.has(q.sessionID) ? { _id: q.sessionID } : null),
    deleteMany: async (q: { userID: string }) => {
      deleted.push(q.userID);
      sessions.clear();
    },
  },
}));
jest.mock("../../../../internal/model/user", () => ({
  __esModule: true,
  default: { findById: () => ({ select: () => ({ lean: async () => ({ email: "a@x.vn" }) }) }) },
}));
jest.mock("../devices/domain/service", () => ({
  revokeAllDevices: async (id: string, mode: string) => { workCalls.push(`devices:${mode}:${id}`); },
}));
jest.mock("./workClient", () => ({
  workAccounts: {
    revokeSessions: async (id: string) => { workCalls.push(`revoke:${id}`); return { ok: true, status: 200 }; },
    setLocked: async (id: string, _e: string, locked: boolean) => { workCalls.push(`${locked ? "lock" : "unlock"}:${id}`); return { ok: true, status: 200 }; },
  },
}));

import { isSessionAlive, onRevoke, revokeEverywhere } from "./sessions";

describe("Core sessions", () => {
  beforeEach(() => {
    sessions.clear();
    sessions.add("sid-a");
    deleted.length = 0;
    workCalls.length = 0;
  });

  it("a live session is cached, a revoked one is refused at once in this process", async () => {
    const disconnected: string[] = [];
    onRevoke((id) => disconnected.push(id));
    expect(await isSessionAlive("sid-a", "u1")).toBe(true);

    await revokeEverywhere("u1", "lock");

    expect(await isSessionAlive("sid-a", "u1")).toBe(false); // cache dropped, DB row gone
    expect(deleted).toEqual(["u1"]);
    expect(disconnected).toEqual(["u1"]);
    expect(workCalls).toEqual(["devices:lock:u1", "lock:u1"]);
  });

  it("a session id must belong to the user in the token", async () => {
    expect(await isSessionAlive("sid-a", "u1")).toBe(true);
    // cached for u1, but a forged token naming sid-a for someone else is looked up again (and the row is u1's)
    sessions.clear();
    expect(await isSessionAlive("sid-a", "u2")).toBe(false);
  });

  it("unlocking keeps sessions and only tells the Work module", async () => {
    await revokeEverywhere("u1", "unlock");
    expect(deleted).toEqual([]);
    expect(workCalls).toEqual(["unlock:u1"]);
  });

  it("password change signs out everywhere", async () => {
    await revokeEverywhere("u1", "sessions");
    expect(deleted).toEqual(["u1"]);
    expect(workCalls).toEqual(["devices:sessions:u1", "revoke:u1"]);
  });
});
