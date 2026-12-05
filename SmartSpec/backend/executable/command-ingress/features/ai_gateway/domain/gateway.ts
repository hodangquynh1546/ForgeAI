import { currentUserId } from "../../../shared/requestContext";
import Anthropic from "@anthropic-ai/sdk";
import ApiKey from "../../../../../internal/model/api_key";
import AiGroup from "../../../../../internal/model/ai_resource_group";
import ApiUsage from "../../../../../internal/model/api_usage";
import logger from "../../../../../lib/logger";
import { decryptSecret } from "../../../../../lib/secrets";
import { checkUserPolicy } from "./userPolicy";
import { costOf, resolveModel, TokenUsage } from "./pricing";
import { checkQuota, QuotaDecision } from "./quota";

/**
 * Cổng AI của Lõi: MỌI lệnh gọi Claude (phân tích đặc tả, UML, CSDL, test case, Copilot, AI chia task, agent qua
 * proxy) đi qua đây.
 *   1. Tìm phân bổ: nhóm của người dùng → nhóm của dự án → nhóm mặc định → mọi key Claude đang bật.
 *   2. Kiểm tra quota tháng của người và của nhóm (chặn hoặc cảnh báo, theo cấu hình nhóm).
 *   3. Gọi Claude bằng SDK chính thức (stream + finalMessage: không bị timeout với đầu ra dài), chuyển sang key khác
 *      trong nhóm khi key lỗi xác thực/hết hạn mức/quá tải; key sai xác thực bị tắt.
 *   4. Ghi mức dùng: token vào/ra/cache, chi phí theo giá model, người, dự án, task, lượt chạy, thiết bị.
 * Key không bao giờ rời máy chủ.
 */
export interface AiCall {
  feature: string;
  userId?: string | null;
  projectId?: string | null;
  taskId?: string | null;
  runId?: string | null;
  deviceId?: string | null;
  model?: string | null;
  system?: string;
  prompt?: string;
  messages?: Anthropic.MessageParam[];
  maxTokens?: number;
  effort?: "low" | "medium" | "high" | "xhigh" | "max";
  /** nhận từng đoạn chữ khi đang sinh (Copilot) */
  onText?: (delta: string) => void;
  /**
   * Lệnh gọi của hệ thống, không tính cho người dùng (bot hỗ trợ): không áp giới hạn AI của tài khoản, không ghi
   * user_id vào mức dùng. Quota của nhóm tài nguyên vẫn áp dụng; nơi gọi tự giới hạn tần suất.
   */
  exemptUser?: boolean;
}

export interface AiResult {
  text: string;
  model: string;
  usage: TokenUsage;
  costUsd: number;
  keyId: string | null;
  groupId: string | null;
  quota: QuotaDecision;
}

export class AiGatewayError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    Object.setPrototypeOf(this, AiGatewayError.prototype);
  }
}

export const DEFAULT_SYSTEM =
  "Bạn là kỹ sư phân tích nghiệp vụ và thiết kế phần mềm. Làm đúng định dạng đầu ra mà yêu cầu chỉ định " +
  "(khi yêu cầu JSON thì chỉ trả JSON hợp lệ, không thêm lời dẫn, không bọc markdown). Không bịa thông tin không có trong dữ liệu đầu vào.";

// ---------------------------------------------------------------- phân bổ

export interface Allocation {
  groupId: string | null;
  defaultModel: string | null;
  keys: Array<{ id: string; value: string }>;
}

export async function allocate(userId?: string | null, projectId?: string | null): Promise<Allocation> {
  const group: any =
    (userId ? await AiGroup.findOne({ user_ids: userId }).lean() : null)
    ?? (projectId ? await AiGroup.findOne({ project_ids: projectId }).lean() : null)
    ?? (await AiGroup.findOne({ is_default: true }).lean());
  const filter: any = { provider: "claude", is_active: true };
  if (group?.key_ids?.length) filter._id = { $in: group.key_ids };
  const keys: any[] = await ApiKey.find(filter).sort({ updatedAt: -1 }).lean();
  return {
    groupId: group ? String(group._id) : null,
    defaultModel: group?.default_model ?? null,
    keys: keys.map((k) => ({ id: String(k._id), value: decryptSecret(k.key_value) })),
  };
}

// ---------------------------------------------------------------- vận chuyển (thay được trong test)

export interface TransportResult { text: string; model: string; stopReason: string | null; usage: TokenUsage }
export type Transport = (apiKey: string, params: Anthropic.MessageCreateParamsNonStreaming, onText?: (d: string) => void) => Promise<TransportResult>;

const sdkTransport: Transport = async (apiKey, params, onText) => {
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: 10 * 60 * 1000 });
  const stream = client.messages.stream(params);
  if (onText) stream.on("text", onText);
  const msg = await stream.finalMessage();
  return {
    text: msg.content.filter((b) => b.type === "text").map((b: any) => b.text).join(""),
    model: msg.model,
    stopReason: msg.stop_reason,
    usage: {
      input: msg.usage.input_tokens ?? 0,
      output: msg.usage.output_tokens ?? 0,
      cacheRead: msg.usage.cache_read_input_tokens ?? 0,
      cacheWrite: msg.usage.cache_creation_input_tokens ?? 0,
    },
  };
};

/** Giả lập khi chưa có credit Claude (AI_GATEWAY_FAKE=true): trả AI_GATEWAY_FAKE_TEXT, không tốn tiền. */
const fakeTransport: Transport = async (_key, params, onText) => {
  const text = process.env.AI_GATEWAY_FAKE_TEXT ?? "{}";
  onText?.(text);
  const input = JSON.stringify(params.messages).length / 4;
  return { text, model: String(params.model), stopReason: "end_turn", usage: { input: Math.round(input), output: Math.round(text.length / 4), cacheRead: 0, cacheWrite: 0 } };
};

let transport: Transport | null = null;

export function setTransport(t: Transport | null): void {
  transport = t;
}

const activeTransport = (): Transport => transport ?? (process.env.AI_GATEWAY_FAKE === "true" ? fakeTransport : sdkTransport);

// ---------------------------------------------------------------- gọi

/** Lỗi do key (xác thực, quyền, hạn mức, quá tải, mạng) → thử key khác; lỗi do yêu cầu (400) → dừng. */
export function classify(e: any): "disable" | "next" | "fatal" {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return "disable";
  // 402: tài khoản của key hết credit; 408: quá thời gian — key khác có thể vẫn chạy
  if (e instanceof Anthropic.RateLimitError || e instanceof Anthropic.InternalServerError || e instanceof Anthropic.APIConnectionError
    || e instanceof Anthropic.PaymentRequiredError || e instanceof Anthropic.RequestTimeoutError) return "next";
  if (e instanceof Anthropic.APIError && (e.status === 529 || (e.status ?? 0) >= 500)) return "next";
  if (e instanceof Anthropic.APIError) return "fatal";
  return e?.retryable === false ? "fatal" : "next";
}

export async function record(call: AiCall, a: { keyId: string | null; groupId: string | null; model: string; usage: TokenUsage; cost: number; status: "success" | "failed"; error?: string; ms: number; code?: number }) {
  try {
    await ApiUsage.create({
      api_key_id: a.keyId, provider: "claude", model_name: a.model, user_id: call.userId || null, project_id: call.projectId || null,
      group_id: a.groupId, task_id: call.taskId ?? null, run_id: call.runId ?? null, device_id: call.deviceId ?? null, feature: call.feature,
      endpoint: call.feature, request_type: "text",
      prompt_tokens: a.usage.input, completion_tokens: a.usage.output, total_tokens: a.usage.input + a.usage.output,
      cache_read_tokens: a.usage.cacheRead, cache_write_tokens: a.usage.cacheWrite, cost_usd: a.cost,
      status: a.status, status_code: a.code ?? null, error_message: a.error ?? null, response_time: a.ms,
    });
  } catch (e) {
    logger.warn(`[ai-gateway] cannot record usage: ${(e as Error).message}`);
  }
}

export async function complete(input: AiCall): Promise<AiResult> {
  // nơi gọi không truyền userId (đường cũ của đặc tả/UML/CSDL…) → lấy người gọi của request hiện tại
  const call: AiCall = input.exemptUser ? { ...input, userId: null } : input.userId ? input : { ...input, userId: currentUserId() };
  const allocation = await allocate(call.userId, call.projectId);
  const policy = await checkUserPolicy(call.userId, call.projectId, "call");
  if (!policy.allowed) {
    await record(call, { keyId: null, groupId: allocation.groupId, model: resolveModel(call.model, allocation.defaultModel), usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, cost: 0, status: "failed", error: policy.reason, ms: 0, code: 403 });
    throw new AiGatewayError(403, policy.code!, policy.reason!);
  }
  const quota = await checkQuota(call.userId ?? null, allocation.groupId);
  if (!quota.allowed) {
    await record(call, { keyId: null, groupId: allocation.groupId, model: resolveModel(call.model, allocation.defaultModel), usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, cost: 0, status: "failed", error: quota.reason, ms: 0, code: 429 });
    throw new AiGatewayError(429, "AI_QUOTA_EXCEEDED", quota.reason ?? "Đã hết hạn mức AI của tháng này");
  }
  const fake = !transport && process.env.AI_GATEWAY_FAKE === "true";
  if (!allocation.keys.length && !fake) {
    throw new AiGatewayError(502, "AI_NO_KEY", "Chưa có API key Claude nào đang bật cho nhóm tài nguyên này");
  }
  const model = resolveModel(call.model, allocation.defaultModel);
  const params: Anthropic.MessageCreateParamsNonStreaming = {
    model,
    max_tokens: call.maxTokens ?? 32000,
    system: call.system ?? DEFAULT_SYSTEM,
    messages: call.messages ?? [{ role: "user", content: call.prompt ?? "" }],
    ...(call.effort ? { output_config: { effort: call.effort } } : {}),
  } as Anthropic.MessageCreateParamsNonStreaming;

  const keys = fake && !allocation.keys.length ? [{ id: "", value: "" }] : rotate(allocation);
  let last: any = null;
  for (const key of keys) {
    const started = Date.now();
    try {
      const r = await activeTransport()(key.value, params, call.onText);
      const cost = costOf(r.model || model, r.usage);
      if (r.stopReason === "refusal") {
        await record(call, { keyId: key.id || null, groupId: allocation.groupId, model: r.model || model, usage: r.usage, cost, status: "failed", error: "refusal", ms: Date.now() - started });
        throw Object.assign(new AiGatewayError(422, "AI_REFUSED", "Claude từ chối yêu cầu này"), { retryable: false });
      }
      if (r.stopReason === "max_tokens") {
        await record(call, { keyId: key.id || null, groupId: allocation.groupId, model: r.model || model, usage: r.usage, cost, status: "failed", error: "max_tokens", ms: Date.now() - started });
        throw Object.assign(new AiGatewayError(422, "AI_TRUNCATED", "Claude trả lời bị cắt cụt (đạt giới hạn đầu ra); hãy chia nhỏ đầu vào"), { retryable: false });
      }
      if (!r.text) throw Object.assign(new AiGatewayError(502, "AI_EMPTY", `Claude không trả nội dung (${r.stopReason ?? "không rõ"})`), { retryable: false });
      await record(call, { keyId: key.id || null, groupId: allocation.groupId, model: r.model || model, usage: r.usage, cost, status: "success", ms: Date.now() - started, code: 200 });
      if (key.id) ApiKey.updateOne({ _id: key.id }, { $inc: { usage_count: 1 }, $set: { last_used: new Date() } }).catch(() => undefined);
      return { text: r.text, model: r.model || model, usage: r.usage, costUsd: cost, keyId: key.id || null, groupId: allocation.groupId, quota };
    } catch (e: any) {
      if (e instanceof AiGatewayError) throw e;
      last = e;
      const kind = classify(e);
      await record(call, { keyId: key.id || null, groupId: allocation.groupId, model, usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, cost: 0, status: "failed", error: String(e?.message ?? e).slice(0, 500), ms: Date.now() - started, code: e?.status });
      logger.warn(`[ai-gateway] ${call.feature}: key ${key.id || "-"} ${kind}: ${e?.message ?? e}`);
      if (kind === "disable" && key.id) await ApiKey.updateOne({ _id: key.id }, { $set: { is_active: false } }).catch(() => undefined);
      if (kind === "fatal") throw new AiGatewayError(400, "AI_BAD_REQUEST", String(e?.message ?? e));
    }
  }
  // lỗi của nhà cung cấp, không phải của người dùng: 502 (web đăng xuất khi gặp 401)
  throw new AiGatewayError(502, "AI_UNAVAILABLE", `Không gọi được Claude: ${last?.message ?? "mọi key đều lỗi"}`);
}

/** Xoay vòng key trong nhóm để chia tải. */
const counters = new Map<string, number>();
export function rotate(a: Allocation) {
  const id = a.groupId ?? "all";
  const n = counters.get(id) ?? 0;
  counters.set(id, n + 1);
  const start = a.keys.length ? n % a.keys.length : 0;
  return [...a.keys.slice(start), ...a.keys.slice(0, start)];
}
