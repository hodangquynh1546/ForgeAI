import { LiveEvent, toolEvent, toolResultEvent } from "./liveEvents";
import { toolDecision } from "./policy";

/**
 * Chạy Claude Agent SDK trong một thư mục (dùng chung cho bản thử S9 và agent thật S11).
 * - Claude được gọi qua **Cổng AI của ForgeAI** (ANTHROPIC_BASE_URL = proxy của Lõi, ANTHROPIC_AUTH_TOKEN = token thiết
 *   bị ngắn hạn): key Claude không bao giờ nằm trên máy lập trình viên, mức dùng ghi vào task/người/lượt chạy.
 * - Mọi công cụ qua `canUseTool` → `toolDecision` (chỉ trong workspace, lệnh trong danh sách cho phép).
 * - SDK là ESM: nạp bằng import() động (extension là CommonJS).
 */
export interface AgentRunOptions {
  cwd: string;
  prompt: string;
  systemAppend?: string;
  model?: string;
  maxTurns?: number;
  maxBudgetUsd?: number;
  gateway?: { baseUrl: string; token: string } | null;
  abort?: AbortController;
  onLog?: (line: string) => void;
  onDenied?: (tool: string, reason: string) => void;
  /** phiên Agent SDK để chạy tiếp (sau khi người dùng trả lời câu hỏi) */
  resume?: string;
  onSession?: (sessionId: string) => void;
  /** sự kiện có cấu trúc cho khung theo dõi trực tiếp (công cụ, diff, kết quả) */
  onEvent?: (e: LiveEvent) => void;
}

export interface AgentRunResult {
  ok: boolean;
  subtype: string;
  text: string;
  turns: number;
  costUsd: number;
  sessionId: string | null;
  denied: Array<{ tool: string; reason: string }>;
  usage: { input: number; output: number; cacheRead: number; cacheWrite: number };
}

type Sdk = typeof import("@anthropic-ai/claude-agent-sdk", { with: { "resolution-mode": "import" } });
let sdk: Promise<Sdk> | null = null;
const loadSdk = () => (sdk ??= import("@anthropic-ai/claude-agent-sdk"));

/** Biến môi trường cho tiến trình agent: bỏ mọi key Claude cục bộ khi đi qua Cổng AI. */
export function agentEnv(base: NodeJS.ProcessEnv, gateway: AgentRunOptions["gateway"]): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = { ...base, CLAUDE_AGENT_SDK_CLIENT_APP: "forgeai-agent/0.1.0" };
  if (gateway) {
    delete env.ANTHROPIC_API_KEY;
    delete env.CLAUDE_CODE_OAUTH_TOKEN;
    env.ANTHROPIC_BASE_URL = gateway.baseUrl.replace(/\/$/, "");
    env.ANTHROPIC_AUTH_TOKEN = gateway.token;
  }
  return env;
}

export async function runAgent(o: AgentRunOptions): Promise<AgentRunResult> {
  const { query } = await loadSdk();
  const denied: AgentRunResult["denied"] = [];
  const log = o.onLog ?? (() => undefined);
  const q = query({
    prompt: o.prompt,
    options: {
      cwd: o.cwd,
      model: o.model,
      maxTurns: o.maxTurns ?? 40,
      maxBudgetUsd: o.maxBudgetUsd ?? 3,
      abortController: o.abort,
      resume: o.resume,
      env: agentEnv(process.env, o.gateway ?? null),
      permissionMode: "default",
      // không nạp cấu hình/hook Claude Code cá nhân của máy: hành vi agent giống nhau trên mọi máy
      settingSources: [],
      systemPrompt: { type: "preset", preset: "claude_code", append: o.systemAppend },
      canUseTool: async (tool, input) => {
        const d = toolDecision(o.cwd, tool, input);
        if (d.allow) return { behavior: "allow", updatedInput: input };
        denied.push({ tool, reason: d.reason });
        o.onDenied?.(tool, d.reason);
        o.onEvent?.({ kind: "denied", at: Date.now(), tool, reason: d.reason });
        log(`⛔ ${tool}: ${d.reason}`);
        return { behavior: "deny", message: d.reason };
      },
    },
  });

  const result = emptyResult(denied);
  for await (const m of q) consumeMessage(m, result, o);
  return result;
}

export const emptyResult = (denied: AgentRunResult["denied"] = []): AgentRunResult =>
  ({ ok: false, subtype: "unknown", text: "", turns: 0, costUsd: 0, sessionId: null, denied, usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } });

/**
 * Một message của agent (Agent SDK hoặc `claude -p --output-format stream-json`: cùng định dạng) → log + kết quả.
 * Hàm thuần trừ các callback log/onSession (có test).
 */
export function consumeMessage(m: any, result: AgentRunResult, o: Partial<Pick<AgentRunOptions, "onLog" | "onSession" | "model" | "onEvent" | "cwd">>): void {
  const log = o.onLog ?? (() => undefined);
  const emit = o.onEvent ?? (() => undefined);
  if (m.type === "system" && m.subtype === "init") {
    result.sessionId = m.session_id ?? null;
    if (result.sessionId) o.onSession?.(result.sessionId);
    log(`▶ phiên ${result.sessionId} · model ${m.model ?? o.model ?? "?"}`);
    emit({ kind: "session", at: Date.now(), sessionId: result.sessionId, model: m.model ?? o.model ?? null });
  } else if (m.type === "assistant") {
    for (const block of m.message?.content ?? []) {
      if (block.type === "text" && block.text?.trim()) { log(block.text.trim()); emit({ kind: "text", at: Date.now(), text: block.text.trim() }); }
      if (block.type === "tool_use") { log(`🔧 ${block.name} ${summarize(block.input)}`); emit(toolEvent(block, o.cwd)); }
    }
    if (m.error) { log(`⚠ ${m.error}`); emit({ kind: "log", at: Date.now(), level: "warning", text: String(m.error) }); }
  } else if (m.type === "user") {
    for (const block of m.message?.content ?? []) {
      if (block.type !== "tool_result") continue;
      emit(toolResultEvent(block));
      // CLI: công cụ bị từ chối hiện thành tool_result lỗi kèm lý do
      if (block.is_error && /permission|not allowed|denied|quyền/i.test(String(block.content ?? ""))) {
        log(`⛔ ${String(typeof block.content === "string" ? block.content : JSON.stringify(block.content)).slice(0, 200)}`);
      }
    }
  } else if (m.type === "result") {
    result.subtype = m.subtype;
    result.ok = m.subtype === "success" && !m.is_error;
    result.text = m.result ?? (m.errors ?? []).join("\n");
    result.turns = m.num_turns ?? 0;
    result.costUsd = m.total_cost_usd ?? 0;
    result.sessionId = m.session_id ?? result.sessionId;
    result.usage = {
      input: m.usage?.input_tokens ?? 0, output: m.usage?.output_tokens ?? 0,
      cacheRead: m.usage?.cache_read_input_tokens ?? 0, cacheWrite: m.usage?.cache_creation_input_tokens ?? 0,
    };
    emit({ kind: "result", at: Date.now(), ok: result.ok, subtype: result.subtype, turns: result.turns, costUsd: result.costUsd });
  }
}

function summarize(input: any): string {
  const v = input?.command ?? input?.file_path ?? input?.pattern ?? input?.path ?? "";
  return String(v).slice(0, 160);
}
