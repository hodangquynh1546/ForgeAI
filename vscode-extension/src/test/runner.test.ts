import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { execFileSync } from "child_process";
import { buildPrompt, extractQuestion } from "../prompt";
import { detectTestCommand, parseCounts, runTests } from "../tests";
import { commitAll, changedSince, parseRemote, prepareWorktree, pushBranch, remoteFor } from "../git";
import { EventBuffer, RunContext } from "../core";

const ctx = (over: Partial<RunContext> = {}): RunContext => ({
  run: {
    id: "665000000000000000000abc", projectId: "p1", status: "CLAIMED", branch: "ai/WP-12-dang-nhap", attempt: 1, instructions: "Dùng bcrypt", parentRunId: null,
    repo: { full_name: "acme/shop", installation_id: 1, base_branch: "main" },
    task: { work_issue_id: "i1", key: "WP-12", title: "Đăng nhập", type: "USER_STORY", usecase_id: "L1", spec_version: "2.0", description: "Cho phép đăng nhập", acceptance_criteria: "Given … When … Then …", subtasks: ["WP-13 API", "WP-14 Form"] },
    pr: null,
  },
  usecase: { name: "Đăng nhập", version: "2.0", text: "Tên: Đăng nhập\nBước 1: Người dùng: Nhập email" },
  review: [], answers: [], limits: { maxTurns: 80, timeoutMin: 45, maxBudgetUsd: 5, testTimeoutMin: 15 }, resumeSessionId: null,
  ...over,
});

test("prompt carries task, criteria, spec, instructions, review and answers", () => {
  const p = buildPrompt(ctx({ review: [{ author: "lan", body: "Thiếu test khoá tài khoản", url: null }], answers: ["Khoá sau 5 lần"], testcases: [{ code: "TC-3F2A9C", title: "Sai mật khẩu bị từ chối" }] }));
  assert.ok(p.includes("- TC-3F2A9C: Sai mật khẩu bị từ chối"));
  for (const s of ["# Task WP-12: Đăng nhập", "Given … When … Then …", "- WP-13 API", "phiên bản 2.0", "Bước 1: Người dùng", "Dùng bcrypt", "lan: Thiếu test khoá tài khoản", "Khoá sau 5 lần", "`ai/WP-12-dang-nhap`"]) {
    assert.ok(p.includes(s), s);
  }
  assert.ok(!buildPrompt(ctx({ usecase: null })).includes("Đặc tả use case"));
});

test("finds the agent's question on its last lines only", () => {
  assert.equal(extractQuestion("Đã đọc code.\n\nCẦN THÔNG TIN: khoá tài khoản sau mấy lần sai?"), "khoá tài khoản sau mấy lần sai?");
  assert.equal(extractQuestion("**CẦN THÔNG TIN:** dùng OAuth nào?".replace(/\*\*/g, "")), "dùng OAuth nào?");
  assert.equal(extractQuestion("CẦN THÔNG TIN: cũ\nrồi làm tiếp\nxong\nhết\ntóm tắt"), null);
  assert.equal(extractQuestion("Đã xong, test đạt."), null);
});

test("reads pass/fail counts from common test runners", () => {
  assert.deepEqual(parseCounts("Tests:       2 failed, 1 skipped, 40 passed, 43 total"), { failed: 2, skipped: 1, passed: 40 });
  assert.deepEqual(parseCounts("Tests:       12 passed, 12 total"), { failed: 0, skipped: 0, passed: 12 });
  assert.deepEqual(parseCounts("[INFO] Tests run: 3, Failures: 0, Errors: 0, Skipped: 0\n[INFO] Tests run: 256, Failures: 1, Errors: 1, Skipped: 4"), { passed: 250, failed: 2, skipped: 4 });
  assert.deepEqual(parseCounts("===== 3 failed, 97 passed, 2 skipped in 4.20s ====="), { failed: 3, passed: 97, skipped: 2 });
  assert.deepEqual(parseCounts("test result: ok. 8 passed; 0 failed; 1 ignored; 0 measured"), { passed: 8, failed: 0, skipped: 1 });
  assert.deepEqual(parseCounts("ok  \tgithub.com/a/b\t0.1s\nFAIL\tgithub.com/a/c\t0.2s"), { passed: 1, failed: 1, skipped: null });
  assert.deepEqual(parseCounts("nothing here"), { passed: null, failed: null, skipped: null });
});

test("detects the test command and runs it with a timeout", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fa-t-"));
  assert.equal(detectTestCommand(dir), null);
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ scripts: { test: 'echo "Error: no test specified" && exit 1' } }));
  assert.equal(detectTestCommand(dir), null);
  fs.writeFileSync(path.join(dir, "pom.xml"), "<project/>");
  assert.equal(detectTestCommand(dir), "mvn -q test");
  assert.equal(detectTestCommand(dir, "make check"), "make check");
  const ok = await runTests(`node -e "console.log('Tests:       3 passed, 3 total')"`, dir, 20_000);
  assert.equal(ok.ok, true);
  assert.equal(ok.passed, 3);
  const bad = await runTests(`node -e "process.exit(2)"`, dir, 20_000);
  assert.equal(bad.ok, false);
  const slow = await runTests(`node -e "setTimeout(()=>{}, 10000)"`, dir, 300);
  assert.equal(slow.timedOut, true);
});

test("parses GitHub remotes", () => {
  assert.equal(parseRemote("https://github.com/Acme/Shop.git"), "acme/shop");
  assert.equal(parseRemote("git@github.com:acme/shop.git"), "acme/shop");
  assert.equal(parseRemote("ssh://git@github.com/acme/shop"), "acme/shop");
  assert.equal(parseRemote("https://gitlab.com/acme/shop.git"), null);
});

test("prepares an isolated worktree on the run branch and commits there", async () => {
  const g = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" }).toString().trim();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fa-git-"));
  const origin = path.join(tmp, "origin.git");
  const clone = path.join(tmp, "shop");
  g(tmp, "init", "--bare", "-b", "main", origin);
  g(tmp, "clone", origin, clone);
  g(clone, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "--allow-empty", "-m", "init");
  g(clone, "push", "origin", "main");
  g(clone, "remote", "add", "github", "https://github.com/acme/shop.git");

  assert.equal(await remoteFor(clone, "acme/shop"), "github");
  assert.equal(await remoteFor(clone, "acme/other"), null);

  const wt = await prepareWorktree(clone, "origin", "main", "ai/WP-12-dang-nhap", "665000000000000000000abc");
  assert.equal(g(wt, "rev-parse", "--abbrev-ref", "HEAD"), "ai/WP-12-dang-nhap");
  fs.writeFileSync(path.join(wt, "login.ts"), "export const x = 1;\n");
  const c = await commitAll(wt, "WP-12: Đăng nhập", { name: "ForgeAI Agent", email: "agent@forgeai.local" });
  assert.ok(c.sha);
  assert.deepEqual(c.files, ["login.ts"]);
  assert.deepEqual(await changedSince(wt, "origin", "main"), ["login.ts"]);
  assert.equal(fs.existsSync(path.join(clone, "login.ts")), false); // thư mục làm việc của dev không bị đụng

  // quay lại cùng lượt chạy (sau câu trả lời): giữ nguyên worktree
  fs.writeFileSync(path.join(wt, "draft.txt"), "chưa commit");
  assert.equal(await prepareWorktree(clone, "origin", "main", "ai/WP-12-dang-nhap", "665000000000000000000abc"), wt);
  assert.equal(fs.existsSync(path.join(wt, "draft.txt")), true);

  const sha = await pushBranch(wt, origin, "ai/WP-12-dang-nhap", "ghs_secret");
  assert.equal(g(origin, "rev-parse", "refs/heads/ai/WP-12-dang-nhap"), sha);
  await assert.rejects(pushBranch(wt, origin, "main", "ghs_secret"), /ngoài ai/);
  await assert.rejects(pushBranch(wt, path.join(tmp, "missing.git"), "ai/x", "ghs_secret"), (e: Error) => !e.message.includes("ghs_secret"));
});

test("event buffer batches and flushes", async () => {
  const sent: number[] = [];
  const b = new EventBuffer(async (batch) => { sent.push(batch.length); }, 10_000);
  for (let i = 0; i < 25; i++) b.push("log", `l${i}`);
  await new Promise((r) => setImmediate(r));
  await b.flush();
  assert.deepEqual(sent, [20, 5]);
});
