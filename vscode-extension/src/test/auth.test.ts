import { test } from "node:test";
import assert from "node:assert/strict";
import { DeviceAuth } from "../auth";

function memorySecrets() {
  const m = new Map<string, string>();
  return { get: async (k: string) => m.get(k), store: async (k: string, v: string) => void m.set(k, v), delete: async (k: string) => void m.delete(k), m };
}

function fakeFetch(handler: (path: string, body: any) => { status: number; json: any }) {
  const calls: Array<{ path: string; body: any }> = [];
  const f = (async (url: string, init: any) => {
    const path = new URL(url).pathname;
    const body = JSON.parse(init.body);
    calls.push({ path, body });
    const r = handler(path, body);
    return { ok: r.status < 400, status: r.status, json: async () => r.json } as any;
  }) as unknown as typeof fetch;
  return { f, calls };
}

test("polls until approved, honours slow_down, stores tokens", async () => {
  let n = 0;
  const { f, calls } = fakeFetch((path) => {
    if (path === "/api/devices/token") {
      n++;
      if (n === 1) return { status: 400, json: { error: "authorization_pending" } };
      if (n === 2) return { status: 400, json: { error: "slow_down" } };
      return { status: 200, json: { data: { accessToken: "fda_1", refreshToken: "fdr_1", expiresIn: 3600, deviceId: "d1" } } };
    }
    return { status: 404, json: {} };
  });
  const secrets = memorySecrets();
  let now = 0;
  const waits: number[] = [];
  const auth = new DeviceAuth(() => "https://core.example", secrets, f, () => now);
  const t = await auth.waitForApproval("dc", 5, 600, () => false, async (ms) => { waits.push(ms); now += ms; });
  assert.equal(t.accessToken, "fda_1");
  assert.deepEqual(waits, [5000, 5000, 10000]);
  assert.equal(calls[0].body.grantType, "device_code");
  assert.equal(await auth.accessToken(), "fda_1");
});

test("refreshes shortly before expiry and signs out when the device was revoked", async () => {
  let revoked = false;
  const { f } = fakeFetch((_p, body) => {
    if (revoked) return { status: 401, json: { error: "invalid_grant", message: "revoked" } };
    return { status: 200, json: { data: { accessToken: `fda_${body.refreshToken}`, refreshToken: "fdr_2", expiresIn: 3600, deviceId: "d1" } } };
  });
  const secrets = memorySecrets();
  let now = 0;
  const auth = new DeviceAuth(() => "https://core.example", secrets, f, () => now);
  await secrets.store("forgeai.tokens", JSON.stringify({ accessToken: "fda_old", refreshToken: "fdr_1", expiresAt: 100_000, deviceId: "d1" }));
  assert.equal(await auth.accessToken(), "fda_fdr_1"); // còn < 2 phút → làm mới
  now = 3_600_000; // hết hạn
  revoked = true;
  await assert.rejects(auth.accessToken(), /revoked/);
  assert.equal(await auth.current(), null);
});
