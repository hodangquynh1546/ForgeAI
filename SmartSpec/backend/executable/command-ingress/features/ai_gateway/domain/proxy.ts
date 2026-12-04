import { Response } from "express";
import AiRun from "../../../../../internal/model/ai_run";
import ApiKey from "../../../../../internal/model/api_key";
import ApiUsage from "../../../../../internal/model/api_usage";
import logger from "../../../../../lib/logger";
import { allocate, record, rotate } from "./gateway";
import { costOf, prices, resolveModel, TokenUsage } from "./pricing";
import { checkQuota } from "./quota";
import { checkUserPolicy } from "./userPolicy";

/**
 * Proxy tương thích Messages API cho AI coding agent (sprint 11). Claude Agent SDK / Claude Code trên máy lập trình viên
 * đặt `ANTHROPIC_BASE_URL=<Lõi>/api/ai/proxy` và `ANTHROPIC_AUTH_TOKEN=<token thiết bị>`; Lõi chọn key theo nhóm tài
 * nguyên, kiểm tra quota tháng và ngân sách của lượt chạy, chuyển tiếp nguyên văn (kể cả stream SSE), đọc `usage` để
 * ghi chi phí theo người/dự án/task/lượt chạy/thiết bị. Key Claude không bao giờ rời máy chủ.
 */
const API_URL = () => (process.env.ANTHROPIC_API_URL || "https://api.anthropic.com").replace(/\/$/, "");
const ACTIVE_RUN = ["CLAIMED", "RUNNING", "PUSHING"];

export interface ProxyCaller { userId: string; deviceId: string; runHeader?: string | null }

/** Lỗi theo định dạng Anthropic để Claude Code hiển thị đúng. */
export function anthropicError(res: Response, status: number, type: string, message: string): void {
  res.status(status).json({ type: "error", error: { type, message } });
}

/** Model agent xin → model được phép (bảng giá); tên lạ quy về họ gần nhất rồi tới model mặc định của nhóm. */
export function agentModel(requested: unknown, groupDefault: string | null): string {
  const m = String(requested ?? "");
  if (prices()[m]) return m;
  if (/haiku/i.test(m)) return "claude-haiku-5-5";
  if (/sonnet/i.test(m)) return "claude-sonnet-5-5";
  if (/opus/i.test(m)) return "claude-opus-5-5";
  return resolveModel(null, groupDefault);
}

/** Đọc `usage` từ luồng SSE (dữ liệu tới từng mảnh, dòng có thể bị cắt giữa chừng). */
export class UsageTracker {
  private buf = "";
  usage: TokenUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  model: string | null = null;
  stopReason: string | null = null;
  error: string | null = null;

  feed(chunk: string): void {
    this.buf += chunk;
    let nl: number;
    while ((nl = this.buf.indexOf("\n")) >= 0) {
      const line = this.buf.slice(0, nl).trim();
      this.buf = this.buf.slice(nl + 1);
      if (line.startsWith("data:")) this.event(line.slice(5).trim());
    }
  }

  private event(json: string): void {
    let e: any;
    try { e = JSON.parse(json); } catch { return; }
    if (e.type === "message_start") {
      this.model = e.message?.model ?? this.model;
      this.take(e.message?.usage);
    } else if (e.type === "message_delta") {
      this.take(e.usage);
      this.stopReason = e.delta?.stop_reason ?? this.stopReason;
    } else if (e.type === "error") {
      this.error = e.error?.message ?? "error";
    }
  }

  /** Số trong message_delta là luỹ kế: lấy giá trị lớn nhất đã thấy. */
  take(u: any): void {
    if (!u) return;
    this.usage = {
      input: Math.max(this.usage.input, u.input_tokens ?? 0),
      output: Math.max(this.usage.output, u.output_tokens ?? 0),
      cacheRead: Math.max(this.usage.cacheRead, u.cache_read_input_tokens ?? 0),
      cacheWrite: Math.max(this.usage.cacheWrite, u.cache_creation_input_tokens ?? 0),
    };
  }
}

async function runOf(c: ProxyCaller): Promise<any | null> {
  const byHeader = c.runHeader && /^[a-f0-9]{24}$/i.test(c.runHeader)
    ? await AiRun.findOne({ _id: c.runHeader, runner_id: c.userId }).select("project_id task budget_usd status").lean()
    : null;
  return byHeader ?? (await AiRun.findOne({ device_id: c.deviceId, status: { $in: ACTIVE_RUN } }).sort({ claimed_at: -1 }).select("project_id task budget_usd status").lean());
}

async function runSpent(runId: string): Promise<number> {
  const rows = await ApiUsage.aggregate([{ $match: { run_id: runId, status: "success" } }, { $group: { _id: null, cost: { $sum: "$cost_usd" } } }]);
  return rows[0]?.cost ?? 0;
}

const passHeaders = (h: Record<string, unknown>, apiKey: string): Record<string, string> => {
  const out: Record<string, string> = { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": String(h["anthropic-version"] ?? "2023-06-01") };
  if (h["anthropic-beta"]) out["anthropic-beta"] = String(h["anthropic-beta"]);
  return out;
};

/** Thử lỗi nào thì đổi key: xác thực/quyền (tắt key), hết hạn mức/quá tải/5xx/mạng (key khác). */
const keyFault = (status: number): "disable" | "next" | null => (status === 401 || status === 403 ? "disable" : status === 429 || status === 402 || status >= 500 ? "next" : null);

export async function proxyMessages(c: ProxyCaller, headers: Record<string, unknown>, body: any, res: Response, path = "/v1/messages"): Promise<void> {
  if (!body || typeof body !== "object" || !Array.isArray(body.messages)) return anthropicError(res, 400, "invalid_request_error", "Thiếu messages");
  const countOnly = path.endsWith("/count_tokens");
  const run = await runOf(c);
  const projectId = run ? String(run.project_id) : null;
  const allocation = await allocate(c.userId, projectId);

  if (!countOnly) {
    const policy = await checkUserPolicy(c.userId, projectId, "call");
    if (!policy.allowed) return anthropicError(res, 403, "permission_error", `ForgeAI: ${policy.reason}`);
    const quota = await checkQuota(c.userId, allocation.groupId);
    if (!quota.allowed) return anthropicError(res, 429, "rate_limit_error", `ForgeAI: ${quota.reason ?? "đã hết hạn mức AI tháng này"}`);
    if (run?.budget_usd && (await runSpent(String(run._id))) >= run.budget_usd) {
      return anthropicError(res, 429, "rate_limit_error", `ForgeAI: lượt chạy đã dùng hết ngân sách ${run.budget_usd} USD`);
    }
  }
  const model = agentModel(body.model, allocation.defaultModel);
  const payload = { ...body, model };
  const call = { feature: "agent", userId: c.userId, projectId, taskId: run?.task?.work_issue_id ?? null, runId: run ? String(run._id) : null, deviceId: c.deviceId };

  if (process.env.AI_GATEWAY_FAKE === "true") return fakeResponse(res, payload, countOnly, (usage) => record(call, { keyId: null, groupId: allocation.groupId, model, usage, cost: costOf(model, usage), status: "success", ms: 0, code: 200 }));
  if (!allocation.keys.length) return anthropicError(res, 503, "overloaded_error", "ForgeAI: chưa có API key Claude nào đang bật cho nhóm tài nguyên của bạn");

  let lastError = "mọi key đều lỗi";
  for (const key of rotate(allocation)) {
    const started = Date.now();
    let upstream: globalThis.Response;
    try {
      upstream = await fetch(API_URL() + path, { method: "POST", headers: passHeaders(headers, key.value), body: JSON.stringify(payload) });
    } catch (e) {
      lastError = (e as Error).message;
      await record(call, { keyId: key.id, groupId: allocation.groupId, model, usage: zero(), cost: 0, status: "failed", error: lastError, ms: Date.now() - started });
      continue;
    }
    const fault = keyFault(upstream.status);
    if (fault) {
      lastError = `HTTP ${upstream.status}`;
      const text = await upstream.text().catch(() => "");
      if (!countOnly) await record(call, { keyId: key.id, groupId: allocation.groupId, model, usage: zero(), cost: 0, status: "failed", error: text.slice(0, 300), ms: Date.now() - started, code: upstream.status });
      if (fault === "disable") await ApiKey.updateOne({ _id: key.id }, { $set: { is_active: false } }).catch(() => undefined);
      logger.warn(`[ai-proxy] key ${key.id} ${fault}: ${upstream.status}`);
      continue;
    }
    if (countOnly || !upstream.ok) {
      // lỗi của yêu cầu (400…) hoặc đếm token: trả nguyên văn
      res.status(upstream.status).type(upstream.headers.get("content-type") ?? "application/json").send(await upstream.text());
      return;
    }
    await relay(upstream, res, async (tracker) => {
      const usedModel = tracker.model || model;
      await record(call, { keyId: key.id, groupId: allocation.groupId, model: usedModel, usage: tracker.usage, cost: costOf(usedModel, tracker.usage), status: tracker.error ? "failed" : "success", error: tracker.error ?? undefined, ms: Date.now() - started, code: 200 });
      ApiKey.updateOne({ _id: key.id }, { $inc: { usage_count: 1 }, $set: { last_used: new Date() } }).catch(() => undefined);
    });
    return;
  }
  anthropicError(res, 529, "overloaded_error", `ForgeAI: không gọi được Claude (${lastError})`);
}

const zero = (): TokenUsage => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });

/** Chuyển tiếp thân trả lời (SSE hoặc JSON) và đọc usage trên đường đi. */
async function relay(upstream: globalThis.Response, res: Response, done: (t: UsageTracker) => Promise<void>): Promise<void> {
  const tracker = new UsageTracker();
  const type = upstream.headers.get("content-type") ?? "application/json";
  res.status(upstream.status);
  res.setHeader("content-type", type);
  const requestId = upstream.headers.get("request-id");
  if (requestId) res.setHeader("request-id", requestId);
  if (!type.includes("text/event-stream")) {
    const text = await upstream.text();
    try {
      const msg = JSON.parse(text);
      tracker.model = msg.model ?? null;
      tracker.take(msg.usage);
      tracker.stopReason = msg.stop_reason ?? null;
    } catch { /* trả nguyên văn */ }
    res.send(text);
    await done(tracker);
    return;
  }
  res.setHeader("cache-control", "no-cache");
  res.flushHeaders?.();
  const reader = upstream.body!.getReader();
  const decoder = new TextDecoder();
  let aborted = false;
  res.on("close", () => { if (!res.writableEnded) { aborted = true; reader.cancel().catch(() => undefined); } });
  try {
    for (;;) {
      const { done: end, value } = await reader.read();
      if (end) break;
      tracker.feed(decoder.decode(value, { stream: true }));
      res.write(Buffer.from(value));
    }
  } catch (e) {
    if (!aborted) tracker.error = (e as Error).message;
  } finally {
    if (!res.writableEnded) res.end();
    await done(tracker);
  }
}

/** Chế độ giả (AI_GATEWAY_FAKE): một câu trả lời ngắn, đúng định dạng, không gọi Claude. */
async function fakeResponse(res: Response, payload: any, countOnly: boolean, recordUsage: (u: TokenUsage) => Promise<void>): Promise<void> {
  const input = Math.round(JSON.stringify(payload.messages).length / 4);
  if (countOnly) return void res.json({ input_tokens: input });
  const text = process.env.AI_GATEWAY_FAKE_TEXT ?? "Đã xong (chế độ giả).";
  const usage = { input, output: Math.round(text.length / 4), cacheRead: 0, cacheWrite: 0 };
  const msg = { id: `msg_fake_${Date.now()}`, type: "message", role: "assistant", model: payload.model, content: [{ type: "text", text }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: usage.input, output_tokens: usage.output } };
  if (!payload.stream) {
    res.json(msg);
  } else {
    res.setHeader("content-type", "text/event-stream");
    const send = (event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    send("message_start", { type: "message_start", message: { ...msg, content: [], stop_reason: null, usage: { input_tokens: usage.input, output_tokens: 1 } } });
    send("content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } });
    send("content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } });
    send("content_block_stop", { type: "content_block_stop", index: 0 });
    send("message_delta", { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: usage.output } });
    send("message_stop", { type: "message_stop" });
    res.end();
  }
  await recordUsage(usage);
}
