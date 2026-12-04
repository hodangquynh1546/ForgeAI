import { spawn } from "child_process";
import { AgentRunOptions, AgentRunResult, consumeMessage, emptyResult } from "./agent";
import { ALLOWED_COMMANDS } from "./policy";

/**
 * Engine "Claude Code trên máy này": giao task cho lệnh `claude` mà CHÍNH lập trình viên đã cài và đăng nhập (gói
 * Claude Pro/Max hoặc key của họ), chạy không giao diện (`claude -p`), như khi họ tự gõ `claude` trong thư mục dự án.
 * ForgeAI không đọc, không lưu, không chuyển tiếp thông tin đăng nhập Claude của họ; Cổng AI của Lõi không tham gia
 * (mức dùng tính vào gói Claude của người đó, không vào hạn mức ForgeAI).
 *
 * Giới hạn tương đương `policy.ts`: `--permission-mode dontAsk` (công cụ ngoài danh sách bị từ chối, không hỏi), danh
 * sách công cụ + lệnh được phép sinh từ `ALLOWED_COMMANDS`, cấm push/web/file bí mật; không nạp MCP cá nhân.
 */

/** "npm" + /^(test|run)$/ → ["Bash(npm test:*)", "Bash(npm run:*)"]; không có lệnh con → "Bash(prog:*)". */
export function bashRules(): string[] {
  const rules: string[] = [];
  for (const [prog, sub] of ALLOWED_COMMANDS) {
    const alts = sub ? /^\^\((.*)\)\$$/.exec(sub.source)?.[1]?.split("|") : null;
    if (alts?.length) for (const a of alts) rules.push(`Bash(${prog} ${a}:*)`);
    else rules.push(`Bash(${prog}:*)`);
  }
  return rules;
}

export const CLI_ALLOWED = ["Read", "Glob", "Grep", "LS", "Edit", "Write", "MultiEdit", "NotebookEdit", "TodoWrite"];
export const CLI_DISALLOWED = [
  "WebFetch", "WebSearch", "Bash(git push:*)", "Bash(git reset --hard:*)", "Bash(git clean:*)", "Bash(git rebase:*)",
  "Bash(npm publish:*)", "Bash(sudo:*)", "Bash(curl:*)", "Bash(wget:*)",
  "Read(**/.env*)", "Read(**/*.pem)", "Read(**/*.key)", "Read(**/id_rsa*)", "Read(**/id_ed25519*)", "Read(**/credentials*)",
  "Edit(**/.git/**)", "Write(**/.git/**)",
];

/** Tham số dòng lệnh (hàm thuần, có test). Prompt đi qua stdin để không lộ trong danh sách tiến trình và không giới hạn độ dài. */
export function cliArgs(o: Pick<AgentRunOptions, "systemAppend" | "model" | "resume">): string[] {
  const args = [
    "-p", "--output-format", "stream-json", "--verbose",
    "--permission-mode", "dontAsk", "--strict-mcp-config", "--setting-sources", "project",
    "--allowedTools", [...CLI_ALLOWED, ...bashRules()].join(","),
    "--disallowedTools", CLI_DISALLOWED.join(","),
  ];
  if (o.model) args.push("--model", o.model);
  if (o.systemAppend) args.push("--append-system-prompt", o.systemAppend);
  if (o.resume) args.push("--resume", o.resume);
  return args;
}

/** Môi trường cho `claude`: bỏ mọi biến trỏ về Cổng AI của ForgeAI để CLI dùng đăng nhập của chính người dùng. */
export function cliEnv(base: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env = { ...base };
  delete env.ANTHROPIC_BASE_URL;
  delete env.ANTHROPIC_AUTH_TOKEN;
  delete env.CLAUDE_CODE_SIMPLE;
  return env;
}

/** `claude --version` → "2.1.x (Claude Code)" hoặc null nếu chưa cài. */
export function claudeVersion(bin = "claude"): Promise<string | null> {
  return new Promise((resolve) => {
    const p = spawn(bin, ["--version"], { stdio: ["ignore", "pipe", "ignore"], shell: process.platform === "win32" });
    let out = "";
    p.stdout.on("data", (c) => (out += c));
    p.on("error", () => resolve(null));
    p.on("close", (code) => resolve(code === 0 ? out.trim() || null : null));
  });
}

export interface CliRunOptions extends AgentRunOptions { bin?: string }

export async function runClaudeCli(o: CliRunOptions): Promise<AgentRunResult> {
  const result = emptyResult();
  const log = o.onLog ?? (() => undefined);
  const child = spawn(o.bin ?? "claude", cliArgs(o), { cwd: o.cwd, env: cliEnv(process.env), stdio: ["pipe", "pipe", "pipe"], shell: process.platform === "win32" });
  const kill = () => { if (!child.killed) child.kill("SIGTERM"); };
  o.abort?.signal.addEventListener("abort", kill, { once: true });

  let buf = "";
  let stderr = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    buf += chunk;
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      try { consumeMessage(JSON.parse(line), result, o); } catch { log(line.slice(0, 300)); }
    }
  });
  child.stderr.on("data", (c) => { stderr = (stderr + c).slice(-4000); });
  child.stdin.end(o.prompt);

  const code: number | null = await new Promise((resolve) => {
    child.on("error", (e) => { stderr += e.message; resolve(-1); });
    child.on("close", resolve);
  });
  o.abort?.signal.removeEventListener("abort", kill);
  if (result.subtype === "unknown") {
    result.ok = false;
    result.subtype = o.abort?.signal.aborted ? "aborted" : "cli_error";
    result.text = cliErrorMessage(code, stderr);
  }
  return result;
}

/** Lỗi thường gặp → câu tiếng Việt chỉ cách sửa. */
export function cliErrorMessage(code: number | null, stderr: string): string {
  const s = stderr.trim();
  // Windows chạy qua cmd (shell): lệnh không có → mã 9009 "is not recognized…", đường dẫn sai → "cannot find the path…"
  const missing = /ENOENT|not found|không tìm thấy|not recognized as an internal or external command|cannot find the path specified|không được nhận dạng/i;
  if (code === -1 || code === 9009 || missing.test(s)) return "Không chạy được lệnh `claude`: cài Claude Code (npm i -g @anthropic-ai/claude-code) hoặc đặt forgeai.claudePath";
  if (/log ?in|auth|credential|unauthori[sz]ed|401/i.test(s)) return "Claude Code chưa đăng nhập: mở terminal, chạy `claude` rồi /login bằng tài khoản Claude Pro/Max của bạn";
  if (/usage limit|rate limit|quota/i.test(s)) return `Gói Claude của bạn đã chạm giới hạn sử dụng: ${s.slice(0, 300)}`;
  return `claude thoát với mã ${code}${s ? `: ${s.slice(0, 500)}` : ""}`;
}
