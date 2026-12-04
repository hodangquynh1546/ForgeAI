import { afterAll, beforeAll, beforeEach, describe, expect, it, jest } from "@jest/globals";
import express from "express";
import http from "http";
import { AddressInfo } from "net";

process.env.SECRETS_KEY = "test-secrets-key";

const keys: any[] = [];
const usage: any[] = [];
const runs: any[] = [];
const lean = (v: any) => ({ lean: async () => v, select: () => ({ lean: async () => v, sort: () => ({ lean: async () => v }) }), sort: () => ({ lean: async () => v, select: () => ({ lean: async () => v }) }) });

jest.mock("../../../../../internal/model/api_key", () => ({
  __esModule: true,
  default: {
    find: () => lean(keys.filter((k) => k.is_active)),
    updateOne: async (f: any, u: any) => { const k = keys.find((x) => x._id === f._id); if (k && u.$set) Object.assign(k, u.$set); },
  },
}));
jest.mock("../../../../../internal/model/ai_resource_group", () => ({ __esModule: true, default: { findOne: () => lean(null), findById: () => lean(null) } }));
jest.mock("../../../../../internal/model/api_usage", () => ({
  __esModule: true,
  default: {
    create: async (d: any) => { usage.push(d); },
    aggregate: async (p: any[]) => {
      const m = p[0].$match;
      const rows = usage.filter((u) => u.run_id === m.run_id && u.status === "success");
      return rows.length ? [{ cost: rows.reduce((s, r) => s + r.cost_usd, 0) }] : [];
    },
  },
}));
jest.mock("../../../../../internal/model/ai_run", () => ({
  __esModule: true,
  default: { findOne: (f: any) => lean(runs.find((r) => (f._id ? r._id === f._id : r.device_id === f.device_id)) ?? null) },
}));
jest.mock("../../../../../internal/model/user_ai_policy", () => ({ __esModule: true, default: { findOne: () => lean(null) } }));
jest.mock("../../../../../internal/model/notification", () => ({ __esModule: true, default: { exists: async () => null, insertMany: async () => undefined } }));
jest.mock("../../../../../internal/model/user", () => ({ __esModule: true, default: { findById: () => lean(null), find: () => lean([]) } }));

import { encryptSecret } from "../../../../../lib/secrets";
import { agentModel, proxyMessages, UsageTracker } from "./proxy";

// ---- máy chủ giả làm Anthropic
let upstreamBehaviour: (key: string, body: any, res: http.ServerResponse) => void;
const seenKeys: string[] = [];
const upstream = http.createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const key = String(req.headers["x-api-key"]);
    seenKeys.push(key);
    upstreamBehaviour(key, JSON.parse(raw || "{}"), res);
  });
});

const sse = (res: http.ServerResponse, model: string) => {
  res.writeHead(200, { "content-type": "text/event-stream" });
  const ev = (e: string, d: unknown) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`;
  const body = ev("message_start", { type: "message_start", message: { model, usage: { input_tokens: 1000, cache_read_input_tokens: 4000, output_tokens: 1 } } })
    + ev("content_block_delta", { type: "content_block_delta", delta: { type: "text_delta", text: "Xin chào" } })
    + ev("message_delta", { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 250 } })
    + ev("message_stop", { type: "message_stop" });
  // cắt giữa chừng để thử đọc dòng bị chia
  res.write(body.slice(0, 37));
  setTimeout(() => { res.write(body.slice(37)); res.end(); }, 5);
};

// ---- Lõi: proxy
const app = express();
app.use(express.json());
app.post("/v1/messages", (req, res) => { void proxyMessages({ userId: "6650000000000000000000a1", deviceId: "dev1", runHeader: null }, req.headers as any, req.body, res); });
const core = http.createServer(app);
let coreUrl = "";

beforeAll(async () => {
  await new Promise<void>((r) => upstream.listen(0, "127.0.0.1", r));
  process.env.ANTHROPIC_API_URL = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
  await new Promise<void>((r) => core.listen(0, "127.0.0.1", r));
  coreUrl = `http://127.0.0.1:${(core.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise((r) => upstream.close(r));
  await new Promise((r) => core.close(r));
});

const call = (body: any) => fetch(`${coreUrl}/v1/messages`, { method: "POST", headers: { "content-type": "application/json", "anthropic-version": "2023-06-01" }, body: JSON.stringify(body) });
const settle = () => new Promise((r) => setTimeout(r, 30));

describe("AI proxy for the coding agent", () => {
  beforeEach(() => {
    keys.length = 0; usage.length = 0; runs.length = 0; seenKeys.length = 0;
    keys.push({ _id: "k1", provider: "claude", is_active: true, key_value: encryptSecret("sk-ant-one") }, { _id: "k2", provider: "claude", is_active: true, key_value: encryptSecret("sk-ant-two") });
    runs.push({ _id: "r1", device_id: "dev1", project_id: "p1", task: { work_issue_id: "i1" }, budget_usd: 1, status: "RUNNING" });
  });

  it("streams SSE through unchanged and records usage against the run", async () => {
    upstreamBehaviour = (_k, body, res) => sse(res, body.model);
    const r = await call({ model: "claude-sonnet-5-5", max_tokens: 100, stream: true, messages: [{ role: "user", content: "hi" }] });
    expect(r.status).toBe(200);
    const text = await r.text();
    expect(text).toContain("Xin chào");
    expect(text).toContain("message_stop");
    await settle();
    expect(usage).toHaveLength(1);
    expect(usage[0]).toMatchObject({ feature: "agent", run_id: "r1", task_id: "i1", device_id: "dev1", prompt_tokens: 1000, completion_tokens: 250, cache_read_tokens: 4000, status: "success" });
    expect(usage[0].cost_usd).toBeGreaterThan(0);
  });

  it("disables a key with bad credentials and retries with the next", async () => {
    upstreamBehaviour = (key, body, res) => {
      if (key === "sk-ant-one") { res.writeHead(401, { "content-type": "application/json" }); res.end('{"type":"error","error":{"type":"authentication_error"}}'); return; }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ model: body.model, content: [{ type: "text", text: "ok" }], usage: { input_tokens: 10, output_tokens: 5 } }));
    };
    for (let i = 0; i < 2; i++) expect((await call({ model: "claude-opus-5-5", max_tokens: 10, messages: [{ role: "user", content: "a" }] })).status).toBe(200);
    expect(keys.find((k) => k._id === "k1").is_active).toBe(false);
    expect(seenKeys).toContain("sk-ant-two");
  });

  it("passes request errors through without trying other keys", async () => {
    upstreamBehaviour = (_k, _b, res) => { res.writeHead(400, { "content-type": "application/json" }); res.end('{"type":"error","error":{"type":"invalid_request_error","message":"bad"}}'); };
    const r = await call({ model: "claude-opus-5-5", max_tokens: 10, messages: [] });
    expect(r.status).toBe(400);
    expect(seenKeys).toHaveLength(1);
  });

  it("stops the run once its budget is spent", async () => {
    usage.push({ run_id: "r1", status: "success", cost_usd: 1.2 });
    upstreamBehaviour = () => { throw new Error("must not be called"); };
    const r = await call({ model: "claude-opus-5-5", max_tokens: 10, messages: [{ role: "user", content: "a" }] });
    expect(r.status).toBe(429);
    expect((await r.json()).error.message).toContain("ngân sách");
  });

  it("maps model names to supported Claude models", () => {
    expect(agentModel("claude-sonnet-5-5", null)).toBe("claude-sonnet-5-5");
    expect(agentModel("claude-3-5-haiku-latest", null)).toBe("claude-haiku-5-5");
    expect(agentModel("gpt-4o", "claude-sonnet-5-5")).toBe("claude-sonnet-5-5");
  });

  it("reads cumulative usage from split SSE chunks", () => {
    const t = new UsageTracker();
    t.feed('data: {"type":"message_start","message":{"model":"m","usage":{"input_tokens":7,"output_tok');
    t.feed('ens":1}}}\n\ndata: {"type":"message_delta","usage":{"output_tokens":9},"delta":{"stop_reason":"tool_use"}}\n');
    expect(t.usage).toEqual({ input: 7, output: 9, cacheRead: 0, cacheWrite: 0 });
    expect(t.stopReason).toBe("tool_use");
    expect(t.model).toBe("m");
  });
});
