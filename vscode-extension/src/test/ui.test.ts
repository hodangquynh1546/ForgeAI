import { test } from "node:test";
import assert from "node:assert/strict";
import { consumeMessage, emptyResult } from "../agent";
import { compactDiff, LiveEvent, lineDiff, toolEvent, toolResultEvent } from "../liveEvents";
import { escapeHtml, renderMarkdown } from "../markdown";
import { LiveRuns } from "../ui/live";

test("line diff keeps common lines and marks changes", () => {
  assert.deepEqual(lineDiff("a\nb\nc", "a\nB\nc\nd"), [
    { op: " ", text: "a" }, { op: "-", text: "b" }, { op: "+", text: "B" }, { op: " ", text: "c" }, { op: "+", text: "d" },
  ]);
  assert.deepEqual(lineDiff("", "x"), [{ op: "+", text: "x" }]);
});

test("compact diff keeps 3 lines of context and counts the rest", () => {
  const before = Array.from({ length: 20 }, (_, i) => `l${i}`).join("\n");
  const after = before.replace("l10", "L10");
  const out = compactDiff(lineDiff(before, after));
  assert.equal(out[0].text, "⋯ 7 dòng không đổi");
  assert.deepEqual(out.filter((l) => l.op !== " ").map((l) => l.op + l.text), ["-l10", "+L10"]);
  assert.equal(out[out.length - 1].text, "l13");
});

test("tool events carry a relative path, a diff for edits and the command for Bash", () => {
  const edit = toolEvent({ id: "t1", name: "Edit", input: { file_path: "/w/src/a.ts", old_string: "x = 1", new_string: "x = 2" } }, "/w", 1) as Extract<LiveEvent, { kind: "tool" }>;
  assert.equal(edit.path, "src/a.ts");
  assert.equal(edit.title, "Sửa src/a.ts");
  assert.deepEqual(edit.diff, [{ op: "-", text: "x = 1" }, { op: "+", text: "x = 2" }]);
  const bash = toolEvent({ id: "t2", name: "Bash", input: { command: "npm test" } }, "/w", 1) as Extract<LiveEvent, { kind: "tool" }>;
  assert.equal(bash.command, "npm test");
  assert.equal(bash.diff, null);
  const big = toolEvent({ id: "t3", name: "Write", input: { file_path: "/w/b.txt", content: "x\n".repeat(1000) } }, "/w", 1) as Extract<LiveEvent, { kind: "tool" }>;
  assert.equal(big.diff!.length, 400);
  assert.equal(big.truncated, true);
  // ngoài worktree: giữ đường dẫn tuyệt đối để thấy rõ
  assert.equal((toolEvent({ name: "Read", input: { file_path: "/etc/hosts" } }, "/w") as any).path, "/etc/hosts");
  const r = toolResultEvent({ tool_use_id: "t2", is_error: true, content: [{ type: "text", text: "boom" }] }, 1);
  assert.deepEqual(r, { kind: "tool_result", at: 1, id: "t2", error: true, text: "boom" });
});

test("consumeMessage emits structured events alongside the log", () => {
  const events: LiveEvent[] = [];
  const logs: string[] = [];
  const res = emptyResult();
  const o = { cwd: "/w", onLog: (l: string) => logs.push(l), onEvent: (e: LiveEvent) => events.push(e) };
  consumeMessage({ type: "system", subtype: "init", session_id: "s1", model: "m" }, res, o);
  consumeMessage({ type: "assistant", message: { content: [{ type: "text", text: "Đọc code" }, { type: "tool_use", id: "u1", name: "Read", input: { file_path: "/w/a.ts" } }] } }, res, o);
  consumeMessage({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "u1", content: "ok" }] } }, res, o);
  consumeMessage({ type: "result", subtype: "success", result: "xong", num_turns: 3, total_cost_usd: 0.5, session_id: "s1" }, res, o);
  assert.deepEqual(events.map((e) => e.kind), ["session", "text", "tool", "tool_result", "result"]);
  assert.equal((events[4] as any).costUsd, 0.5);
  assert.equal(logs.length, 3);
});

test("markdown escapes everything before formatting", () => {
  const html = renderMarkdown('<img src=x onerror=alert(1)> **đậm** `<b>` [x](javascript:alert(1)) [ok](https://a.b/c?d=1&e="2")');
  assert.ok(!html.includes("<img"));
  assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;"));
  assert.ok(html.includes("<strong>đậm</strong>"));
  assert.ok(html.includes("<code>&lt;b&gt;</code>"));
  assert.ok(!html.includes('href="javascript'));
  assert.ok(!/href="[^"]*"[^>]*"/.test(html.replace(/data-link="[^"]*"/g, "")), "quote cannot break out of href");
  assert.equal(escapeHtml(`"'&`), "&quot;&#39;&amp;");
});

test("markdown blocks: headings, lists, checkboxes, code fences, quotes", () => {
  const html = renderMarkdown("# Tiêu đề\n- a\n- [x] xong\n1. một\n\n```js\nconst x = '<y>';\n```\n> trích\ndòng 1\ndòng 2");
  assert.ok(html.startsWith("<h3>Tiêu đề</h3><ul><li>a</li><li class=\"check done\">☑ xong</li></ul><ol><li>một</li></ol>"));
  assert.ok(html.includes("<pre><code>const x = &#39;&lt;y&gt;&#39;;</code></pre>"));
  assert.ok(html.includes("<blockquote>trích</blockquote><p>dòng 1<br>dòng 2</p>"));
  assert.ok(renderMarkdown("xem https://github.com/a/b/pull/1.").includes('data-link="https://github.com/a/b/pull/1"'));
});

test("live runs: events, stop, and continuing the same run keeps history", () => {
  const live = new LiveRuns();
  const seen: string[] = [];
  live.onEvent((id) => seen.push(id));
  const r = live.begin("r1", "K-1", "t");
  live.push("r1", { kind: "text", at: 1, text: "a" });
  live.push("nope", { kind: "text", at: 1, text: "b" });
  assert.deepEqual(seen, ["r1"]);
  assert.equal(live.running()?.runId, "r1");
  assert.equal(live.stop("r1"), true);
  assert.equal(r.abort.signal.aborted, true);
  live.end("r1");
  assert.equal(live.stop("r1"), false);
  assert.equal(live.running(), undefined);
  assert.equal(live.begin("r1", "K-1", "t").events.length, 1);
});
