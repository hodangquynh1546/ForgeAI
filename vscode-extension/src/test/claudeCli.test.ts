import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { bashRules, cliArgs, cliEnv, cliErrorMessage, runClaudeCli } from "../claudeCli";

test("allowed Bash rules mirror the policy allow-list", () => {
  const r = bashRules();
  for (const s of ["Bash(npm test:*)", "Bash(npm run:*)", "Bash(git commit:*)", "Bash(pytest:*)", "Bash(./mvnw:*)"]) assert.ok(r.includes(s), s);
  assert.ok(!r.some((x) => x.startsWith("Bash(git push")));
});

test("cli args: headless, no prompts, no personal MCP, resume and model when given", () => {
  const a = cliArgs({ model: "sonnet", systemAppend: "Quy tắc", resume: "sess-1" });
  assert.deepEqual(a.slice(0, 4), ["-p", "--output-format", "stream-json", "--verbose"]);
  assert.equal(a[a.indexOf("--permission-mode") + 1], "dontAsk");
  assert.ok(a.includes("--strict-mcp-config"));
  assert.ok(!a.includes("--bare"), "--bare would ignore the user's Pro/Max login");
  assert.equal(a[a.indexOf("--model") + 1], "sonnet");
  assert.equal(a[a.indexOf("--resume") + 1], "sess-1");
  assert.ok(a[a.indexOf("--disallowedTools") + 1].includes("Bash(git push:*)"));
  assert.ok(!cliArgs({}).includes("--model"));
});

test("cli env drops ForgeAI gateway variables but keeps the user's own", () => {
  const e = cliEnv({ ANTHROPIC_BASE_URL: "http://core/api/ai/proxy", ANTHROPIC_AUTH_TOKEN: "fda_x", PATH: "/bin", HOME: "/h" });
  assert.equal(e.ANTHROPIC_BASE_URL, undefined);
  assert.equal(e.ANTHROPIC_AUTH_TOKEN, undefined);
  assert.equal(e.PATH, "/bin");
});

test("error messages explain how to fix", () => {
  assert.match(cliErrorMessage(-1, "spawn claude ENOENT"), /cài Claude Code/);
  assert.match(cliErrorMessage(9009, "'claude' is not recognized as an internal or external command,"), /cài Claude Code/);
  assert.match(cliErrorMessage(1, "The system cannot find the path specified."), /cài Claude Code/);
  assert.match(cliErrorMessage(1, "Invalid API key · Please run /login"), /chưa đăng nhập/);
  assert.match(cliErrorMessage(1, "Claude usage limit reached"), /giới hạn sử dụng/);
});

test("runs a stream-json CLI: session, logs, result; prompt via stdin", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fa-cli-"));
  let bin = path.join(dir, "fake-claude.js");
  fs.writeFileSync(bin, `#!/usr/bin/env node
let input = "";
process.stdin.on("data", (c) => (input += c)).on("end", () => {
  const out = (o) => process.stdout.write(JSON.stringify(o) + "\\n");
  out({ type: "system", subtype: "init", session_id: "s-42", model: "claude-test" });
  out({ type: "assistant", message: { content: [{ type: "text", text: "Đã nhận: " + input.trim() }, { type: "tool_use", name: "Edit", input: { file_path: "src/a.ts" } }] } });
  out({ type: "result", subtype: "success", is_error: false, result: "Xong" + (process.argv.includes("--resume") ? " (tiếp)" : ""), num_turns: 3, total_cost_usd: 0, session_id: "s-42", usage: { input_tokens: 10, output_tokens: 5 } });
});
`, { mode: 0o755 });
  // Windows không chạy được file .js có shebang: bọc bằng .cmd như npm làm với lệnh `claude` thật
  if (process.platform === "win32") {
    const cmd = path.join(dir, "fake-claude.cmd");
    fs.writeFileSync(cmd, `@node "%~dp0fake-claude.js" %*\r\n`);
    bin = cmd;
  }
  const logs: string[] = [];
  let session = "";
  const r = await runClaudeCli({ bin, cwd: dir, prompt: "làm task A", onLog: (l) => logs.push(l), onSession: (s) => (session = s) });
  assert.equal(r.ok, true);
  assert.equal(r.text, "Xong");
  assert.equal(r.turns, 3);
  assert.equal(r.sessionId, "s-42");
  assert.equal(session, "s-42");
  assert.ok(logs.some((l) => l.includes("Đã nhận: làm task A")));
  assert.ok(logs.some((l) => l.includes("🔧 Edit src/a.ts")));
  const again = await runClaudeCli({ bin, cwd: dir, prompt: "trả lời", resume: "s-42" });
  assert.equal(again.text, "Xong (tiếp)");
});

test("missing binary → readable error, not a crash", async () => {
  const r = await runClaudeCli({ bin: "/nonexistent/claude-xyz", cwd: os.tmpdir(), prompt: "x" });
  assert.equal(r.ok, false);
  assert.match(r.text, /cài Claude Code/);
});
