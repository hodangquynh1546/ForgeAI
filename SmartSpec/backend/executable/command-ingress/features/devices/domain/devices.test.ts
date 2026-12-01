import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const devices: any[] = [];
const auths: any[] = [];
const users: Record<string, any> = { u1: { _id: "u1", status: "ACTIVE" }, u2: { _id: "u2", status: "INACTIVE" } };
let seq = 0;

const match = (d: any, f: any) => Object.entries(f).every(([k, v]: [string, any]) => {
  if (v && typeof v === "object" && "$gt" in v) return d[k] > v.$gt;
  return String(d[k] ?? null) === String(v ?? null);
});
const q = (v: any) => ({ lean: async () => v, select: () => ({ lean: async () => v }), sort: () => ({ lean: async () => v }) });
const set = (d: any, u: any) => Object.assign(d, u.$set);

jest.mock("../../../../../internal/model/device", () => ({
  Device: {
    create: async (doc: any) => { const d = { _id: `d${++seq}`, revoked_at: null, ...doc }; devices.push(d); return d; },
    findById: (id: string) => q(devices.find((d) => d._id === id) ?? null),
    findOne: (f: any) => q(devices.find((d) => match(d, f)) ?? null),
    find: (f: any) => q(devices.filter((d) => match(d, f))),
    updateOne: async (f: any, u: any) => { const d = devices.find((x) => match(x, f)); if (d) set(d, u); return { modifiedCount: d ? 1 : 0 }; },
    updateMany: async (f: any, u: any) => { const ds = devices.filter((x) => match(x, f)); ds.forEach((d) => set(d, u)); return { modifiedCount: ds.length }; },
  },
  DeviceAuthorization: {
    create: async (doc: any) => { const a = { _id: `a${++seq}`, status: "pending", last_polled_at: null, ...doc, save: async () => undefined }; auths.push(a); return a; },
    exists: async (f: any) => auths.some((a) => match(a, f)),
    findOne: (f: any) => {
      const a = auths.find((x) => match(x, f)) ?? null;
      return Object.assign(Promise.resolve(a), { lean: async () => a });
    },
    updateOne: async (f: any, u: any) => { const a = auths.find((x) => match(x, f)); if (a) set(a, u); return { modifiedCount: a ? 1 : 0 }; },
  },
}));
jest.mock("../../../../../internal/model/user", () => ({
  __esModule: true,
  default: { findById: (id: string) => q(users[id] ?? null) },
}));

import { authenticate, decide, normalizeUserCode, pollToken, refresh, revokeAllDevices, startAuthorization, userCode } from "./service";

describe("Device sign-in", () => {
  beforeEach(() => { devices.length = 0; auths.length = 0; });

  it("makes readable user codes", () => {
    expect(userCode()).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(normalizeUserCode("abcd efgh")).toBe("ABCD-EFGH");
    expect(normalizeUserCode("abc")).toBe("");
  });

  it("runs the device code flow: pending → approved → short-lived token, used once", async () => {
    const start = await startAuthorization("VS Code – laptop", "win32", "https://forge.example/");
    expect(start.verificationUriComplete).toBe(`https://forge.example/devices?code=${start.userCode}`);
    await expect(pollToken(start.deviceCode)).rejects.toMatchObject({ code: "authorization_pending" });

    await decide("u1", start.userCode.toLowerCase().replace("-", ""), true);
    const pair = await pollToken(start.deviceCode);
    expect(pair.accessToken.startsWith("fda_")).toBe(true);
    expect(pair.refreshToken.startsWith("fdr_")).toBe(true);
    expect(pair.expiresIn).toBe(3600);
    await expect(pollToken(start.deviceCode)).rejects.toMatchObject({ code: "expired_token" });

    expect(await authenticate(pair.accessToken)).toEqual({ userId: "u1", deviceId: pair.deviceId });
    expect(await authenticate("fda_wrong")).toBeNull();
    expect(await authenticate("ssp_personal")).toBeNull();
  });

  it("denied codes never yield tokens", async () => {
    const start = await startAuthorization("x", null, "https://f");
    await decide("u1", start.userCode, false);
    await expect(pollToken(start.deviceCode)).rejects.toMatchObject({ code: "access_denied" });
    await expect(decide("u1", start.userCode, true)).rejects.toMatchObject({ code: "CODE_NOT_FOUND" });
  });

  async function signedIn(user = "u1") {
    const start = await startAuthorization("x", null, "https://f");
    await decide(user, start.userCode, true);
    return pollToken(start.deviceCode);
  }

  it("expires access tokens", async () => {
    const pair = await signedIn();
    devices[0].access_expires_at = new Date(Date.now() - 1000);
    expect(await authenticate(pair.accessToken)).toBeNull();
  });

  it("rotates refresh tokens and revokes the device when an old one is reused", async () => {
    const first = await signedIn();
    const second = await refresh(first.refreshToken);
    expect(second.refreshToken).not.toBe(first.refreshToken);
    expect(await authenticate(first.accessToken)).toBeNull(); // access cũ cũng bị thay
    expect(await authenticate(second.accessToken)).not.toBeNull();

    await expect(refresh(first.refreshToken)).rejects.toMatchObject({ code: "invalid_grant" });
    expect(devices[0].revoked_reason).toBe("refresh_reuse");
    expect(await authenticate(second.accessToken)).toBeNull();
  });

  it("locked accounts and revoke-all cut every device", async () => {
    const pair = await signedIn("u2");
    expect(await authenticate(pair.accessToken)).toBeNull(); // u2 INACTIVE
    const ok = await signedIn("u1");
    await revokeAllDevices("u1", "lock");
    expect(await authenticate(ok.accessToken)).toBeNull();
    await expect(refresh(ok.refreshToken)).rejects.toMatchObject({ code: "invalid_grant" });
  });
});
