import { runWithUser } from "../../../shared/requestContext";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import Anthropic from "@anthropic-ai/sdk";

process.env.SECRETS_KEY = "test-secrets-key";

const keys: any[] = [];
const groups: any[] = [];
const usage: any[] = [];
const notifications: any[] = [];
const policies: any[] = [];

const lean = (v: any) => ({ lean: async () => v, select: () => ({ lean: async () => v }), sort: () => ({ lean: async () => v }) });
const matches = (doc: any, f: any) => Object.entries(f).every(([k, v]: [string, any]) => {
  if (v && typeof v === "object" && "$in" in v) return v.$in.map(String).includes(String(doc[k]));
  if (Array.isArray(doc[k])) return doc[k].map(String).includes(String(v));
  return String(doc[k]) === String(v);
});

jest.mock("../../../../../internal/model/api_key", () => ({
  __esModule: true,
  default: {
    find: (f: any) => lean(keys.filter((k) => matches(k, f))),
    countDocuments: async (f: any) => keys.filter((k) => matches(k, f)).length,
    updateOne: async (f: any, u: any) => { const k = keys.find((x) => String(x._id) === String(f._id)); if (k && u.$set) Object.assign(k, u.$set); },
  },
}));
jest.mock("../../../../../internal/model/ai_resource_group", () => ({
  __esModule: true,
  default: {
    findOne: (f: any) => lean(groups.find((g) => matches(g, f)) ?? null),
    findById: (id: any) => lean(groups.find((g) => String(g._id) === String(id)) ?? null),
    find: () => lean(groups),
  },
}));
jest.mock("../../../../../internal/model/api_usage", () => ({
  __esModule: true,
  default: {
    create: async (doc: any) => { usage.push({ ...doc, created_at: new Date() }); },
    aggregate: async (pipeline: any[]) => {
      const m = pipeline[0].$match;
      const rows = usage.filter((u) => u.status === m.status
        && (!m.user_id || String(u.user_id) === String(m.user_id))
        && (!m.group_id || String(u.group_id) === String(m.group_id)));
      if (!rows.length) return [];
      return [{ tokens: rows.reduce((s, r) => s + r.prompt_tokens + r.completion_tokens, 0), cost: rows.reduce((s, r) => s + r.cost_usd, 0), runs: Array.from(new Set(rows.map((r) => r.run_id))) }];
    },
  },
}));
jest.mock("../../../../../internal/model/user_ai_policy", () => ({
  __esModule: true,
  default: { findOne: (f: any) => lean(policies.find((p) => String(p.user_id) === String(f.user_id)) ?? null) },
}));
jest.mock("../../../../../internal/model/ai_run", () => ({ __esModule: true, default: { aggregate: async () => [] } }));
jest.mock("../../../../../internal/model/notification", () => ({
  __esModule: true,
  default: { exists: async () => null, insertMany: async (docs: any[]) => { notifications.push(...docs); } },
}));
jest.mock("../../../../../internal/model/user", () => ({
  __esModule: true,
  default: { findById: () => lean({ email: "an@x.vn", name: "An" }), find: () => lean([{ _id: "6650000000000000000000a1" }]) },
}));

import { encryptSecret } from "../../../../../lib/secrets";
import { complete, setTransport, Transport } from "./gateway";
import { costOf } from "./pricing";
import { monthStart } from "./quota";

const U1 = "6650000000000000000000u1".replace(/u/g, "0");
const P1 = "6650000000000000000000b1";
const G1 = "6650000000000000000000c1";
const headers = new Headers();

const ok = (text = "xin chào", usage = { input: 1000, output: 500, cacheRead: 0, cacheWrite: 0 }): Transport =>
  async (_key, params) => ({ text, model: String(params.model), stopReason: "end_turn", usage });

describe("AI Gateway", () => {
  beforeEach(() => {
    keys.length = 0; groups.length = 0; usage.length = 0; notifications.length = 0; policies.length = 0;
    keys.push(
      { _id: "k1", provider: "claude", is_active: true, key_value: encryptSecret("sk-ant-one") },
      { _id: "k2", provider: "claude", is_active: true, key_value: encryptSecret("sk-ant-two") },
      { _id: "k3", provider: "claude", is_active: true, key_value: encryptSecret("sk-ant-three") },
    );
    setTransport(null);
  });

  it("uses only the keys of the caller's group, decrypted, and records tokens and cost", async () => {
    groups.push({ _id: G1, name: "Team A", user_ids: [U1], project_ids: [], key_ids: ["k3"], default_model: "claude-sonnet-5-5", quota: {} });
    const seen: string[] = [];
    setTransport(async (key, params) => { seen.push(key); return ok()(key, params); });

    const r = await complete({ feature: "spec_analysis", userId: U1, projectId: P1, prompt: "Phân tích" });

    expect(seen).toEqual(["sk-ant-three"]);
    expect(r.model).toBe("claude-sonnet-5-5");
    expect(r.groupId).toBe(G1);
    expect(r.costUsd).toBe(costOf("claude-sonnet-5-5", { input: 1000, output: 500, cacheRead: 0, cacheWrite: 0 }));
    expect(usage).toHaveLength(1);
    expect(usage[0]).toMatchObject({ api_key_id: "k3", group_id: G1, feature: "spec_analysis", status: "success", prompt_tokens: 1000, completion_tokens: 500 });
  });

  it("falls back to the project's group, then the default group", async () => {
    groups.push({ _id: "g-proj", name: "Dự án", user_ids: [], project_ids: [P1], key_ids: ["k2"], quota: {} });
    groups.push({ _id: "g-def", name: "Mặc định", is_default: true, user_ids: [], project_ids: [], key_ids: ["k1"], quota: {} });
    const seen: string[] = [];
    setTransport(async (key, params) => { seen.push(key); return ok()(key, params); });

    expect((await complete({ feature: "x", userId: U1, projectId: P1, prompt: "a" })).groupId).toBe("g-proj");
    expect((await complete({ feature: "x", userId: U1, prompt: "a" })).groupId).toBe("g-def");
    expect(seen).toEqual(["sk-ant-two", "sk-ant-one"]);
  });

  it("disables a key that fails authentication and retries with the next key", async () => {
    groups.push({ _id: G1, name: "Team A", user_ids: [U1], key_ids: ["k1", "k2"], quota: {} });
    setTransport(async (key, params) => {
      if (key === "sk-ant-one") throw new Anthropic.AuthenticationError(401, {}, "invalid x-api-key", headers);
      return ok()(key, params);
    });
    // chạy hai lần để chắc chắn cả hai thứ tự xoay vòng đều gặp key hỏng ít nhất một lần
    await complete({ feature: "x", userId: U1, prompt: "a" });
    await complete({ feature: "x", userId: U1, prompt: "a" });

    expect(keys.find((k) => k._id === "k1").is_active).toBe(false);
    expect(usage.filter((u) => u.status === "success").every((u) => u.api_key_id === "k2")).toBe(true);
    expect(usage.some((u) => u.status === "failed" && u.api_key_id === "k1" && u.status_code === 401)).toBe(true);
  });

  it("moves to the next key on rate limits without disabling, and reports 502 when all keys fail", async () => {
    groups.push({ _id: G1, name: "Team A", user_ids: [U1], key_ids: ["k1", "k2"], quota: {} });
    setTransport(async () => { throw new Anthropic.RateLimitError(429, {}, "rate limited", headers); });

    await expect(complete({ feature: "x", userId: U1, prompt: "a" })).rejects.toMatchObject({ status: 502, code: "AI_UNAVAILABLE" });
    expect(keys.filter((k) => k.is_active)).toHaveLength(3);
    expect(usage.filter((u) => u.status === "failed")).toHaveLength(2);
  });

  it("stops at once on a bad request instead of burning every key", async () => {
    let calls = 0;
    setTransport(async () => { calls++; throw new Anthropic.BadRequestError(400, {}, "prompt is too long", headers); });
    await expect(complete({ feature: "x", prompt: "a" })).rejects.toMatchObject({ status: 400, code: "AI_BAD_REQUEST" });
    expect(calls).toBe(1);
  });

  it("treats refusals and truncated answers as errors the caller can show", async () => {
    setTransport(async (_k, p) => ({ text: "", model: String(p.model), stopReason: "refusal", usage: { input: 10, output: 0, cacheRead: 0, cacheWrite: 0 } }));
    await expect(complete({ feature: "x", prompt: "a" })).rejects.toMatchObject({ status: 422, code: "AI_REFUSED" });
    setTransport(async (_k, p) => ({ text: "{\"a\":", model: String(p.model), stopReason: "max_tokens", usage: { input: 10, output: 99, cacheRead: 0, cacheWrite: 0 } }));
    await expect(complete({ feature: "x", prompt: "a" })).rejects.toMatchObject({ status: 422, code: "AI_TRUNCATED" });
  });

  it("errors clearly when no key is enabled", async () => {
    keys.forEach((k) => { k.is_active = false; });
    setTransport(null);
    await expect(complete({ feature: "x", prompt: "a" })).rejects.toMatchObject({ status: 502, code: "AI_NO_KEY" });
  });

  it("blocks new calls once the user's monthly quota is used up, and alerts at 80%", async () => {
    groups.push({ _id: G1, name: "Team A", user_ids: [U1], key_ids: ["k1"], quota: { user_tokens: 2000, on_exceed: "block" } });
    setTransport(ok("ok", { input: 1000, output: 600, cacheRead: 0, cacheWrite: 0 }));

    await complete({ feature: "x", userId: U1, prompt: "a" }); // 1600 / 2000 = 80%
    const second = await complete({ feature: "x", userId: U1, prompt: "a" }); // lúc kiểm tra: 80% → cảnh báo, vẫn chạy
    expect(second.quota.level).toBe("warn80");
    await new Promise((r) => setImmediate(r));
    expect(notifications.some((n) => n.type === "AI_QUOTA" && n.recipient_id === U1)).toBe(true);
    expect(notifications.some((n) => n.recipient_id === "6650000000000000000000a1")).toBe(true);

    await expect(complete({ feature: "x", userId: U1, prompt: "a" })).rejects.toMatchObject({ status: 429, code: "AI_QUOTA_EXCEEDED" });
  });

  it("only warns when the group is set to warn on exceed", async () => {
    groups.push({ _id: G1, name: "Team A", user_ids: [U1], key_ids: ["k1"], quota: { user_cost_usd: 0.000001, on_exceed: "warn" } });
    setTransport(ok());
    await complete({ feature: "x", userId: U1, prompt: "a" });
    const r = await complete({ feature: "x", userId: U1, prompt: "a" });
    expect(r.quota).toMatchObject({ level: "exceeded", allowed: true });
  });

  it("works without any key in fake mode (AI_GATEWAY_FAKE)", async () => {
    keys.length = 0;
    process.env.AI_GATEWAY_FAKE = "true";
    process.env.AI_GATEWAY_FAKE_TEXT = "{\"ok\":true}";
    try {
      const chunks: string[] = [];
      const r = await complete({ feature: "copilot", prompt: "a", onText: (d) => chunks.push(d) });
      expect(r.text).toBe("{\"ok\":true}");
      expect(chunks.join("")).toBe("{\"ok\":true}");
    } finally {
      delete process.env.AI_GATEWAY_FAKE;
      delete process.env.AI_GATEWAY_FAKE_TEXT;
    }
  });

  it("respects the per-account policy: AI turned off, projects outside the allowed list", async () => {
    setTransport(ok());
    policies.push({ user_id: U1, ai_enabled: false });
    await expect(complete({ feature: "x", userId: U1, projectId: P1, prompt: "a" })).rejects.toMatchObject({ status: 403, code: "AI_DISABLED" });
    expect(usage.at(-1)).toMatchObject({ status: "failed" });

    policies[0] = { user_id: U1, ai_enabled: true, project_scope: "list", project_ids: ["6650000000000000000000b2"] };
    await expect(complete({ feature: "x", userId: U1, projectId: P1, prompt: "a" })).rejects.toMatchObject({ status: 403, code: "AI_PROJECT_NOT_ALLOWED" });
    policies[0].project_ids = [P1];
    await expect(complete({ feature: "x", userId: U1, projectId: P1, prompt: "a" })).resolves.toMatchObject({ text: "xin chào" });
  });

  it("falls back to the request's user when the caller passes no userId", async () => {
    setTransport(ok());
    policies.push({ user_id: U1, ai_enabled: false });
    await expect(new Promise((resolve, reject) => runWithUser(U1, () => { complete({ feature: "x", projectId: P1, prompt: "a" }).then(resolve, reject); })))
      .rejects.toMatchObject({ status: 403, code: "AI_DISABLED" });
    expect(String(usage.at(-1).user_id)).toBe(U1);
    // ngoài request (job hệ thống) thì không có người dùng: không bị chặn bởi chính sách riêng
    await expect(complete({ feature: "x", projectId: P1, prompt: "a" })).resolves.toMatchObject({ text: "xin chào" });
  });

  it("starts the quota month at midnight Vietnam time", () => {
    expect(monthStart(new Date("2026-12-01T03:00:00Z")).toISOString()).toBe("2026-11-30T17:00:00.000Z");
    expect(monthStart(new Date("2026-11-30T18:00:00Z")).toISOString()).toBe("2026-11-30T17:00:00.000Z");
    expect(monthStart(new Date("2026-11-30T16:00:00Z")).toISOString()).toBe("2026-10-31T17:00:00.000Z");
  });
});
