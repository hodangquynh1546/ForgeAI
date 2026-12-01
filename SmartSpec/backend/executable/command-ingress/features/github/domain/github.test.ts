import { describe, expect, it } from "@jest/globals";
import crypto from "crypto";
import jwt from "jsonwebtoken";

const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs1", format: "pem" }).toString();
process.env.GITHUB_APP_ID = "12345";
process.env.GITHUB_APP_PRIVATE_KEY = pem.replace(/\n/g, "\\n"); // dạng một dòng như trong .env

import { appJwt, parsePrivateKey, verifyWebhookSignature } from "./app";
import { runPatchFromEvent } from "./webhook";
import { branchName, canTransition } from "../../ai_runs/domain/states";

describe("GitHub App", () => {
  it("signs a 9-minute RS256 app JWT from a one-line or base64 key", () => {
    const token = appJwt(1_800_000_000);
    const claims = jwt.verify(token, publicKey.export({ type: "spki", format: "pem" }).toString(), { algorithms: ["RS256"], clockTimestamp: 1_800_000_000 }) as any;
    expect(claims).toMatchObject({ iss: "12345", iat: 1_800_000_000 - 60, exp: 1_800_000_000 + 540 });
    expect(parsePrivateKey(Buffer.from(pem).toString("base64"))).toBe(pem);
  });

  it("verifies webhook signatures on the exact raw body", () => {
    const body = Buffer.from('{"action":"opened"}');
    const sig = "sha256=" + crypto.createHmac("sha256", "s3cret").update(body).digest("hex");
    expect(verifyWebhookSignature(body, sig, "s3cret")).toBe(true);
    expect(verifyWebhookSignature(Buffer.from('{"action":"closed"}'), sig, "s3cret")).toBe(false);
    expect(verifyWebhookSignature(body, sig, "other")).toBe(false);
    expect(verifyWebhookSignature(body, undefined, "s3cret")).toBe(false);
    expect(verifyWebhookSignature(undefined, sig, "s3cret")).toBe(false);
  });

  const repository = { full_name: "acme/shop" };
  const pr = { number: 7, html_url: "https://github.com/acme/shop/pull/7", head: { ref: "ai/WP-12-dang-nhap", sha: "abc1234def" } };

  it("maps pull request events to run updates", () => {
    expect(runPatchFromEvent("pull_request", { action: "opened", repository, pull_request: pr })).toMatchObject({
      repo: "acme/shop", branch: "ai/WP-12-dang-nhap", prNumber: 7, status: "PR_OPEN", set: { "pr.state": "open", "pr.number": 7 },
    });
    expect(runPatchFromEvent("pull_request", { action: "closed", repository, pull_request: { ...pr, merged: true, merged_by: { login: "lan" } } })).toMatchObject({ status: "MERGED", set: { "pr.state": "merged" } });
    expect(runPatchFromEvent("pull_request", { action: "closed", repository, pull_request: { ...pr, merged: false } })).toMatchObject({ status: "CLOSED" });
    expect(runPatchFromEvent("pull_request", { action: "labeled", repository, pull_request: pr })).toBeNull();
    expect(runPatchFromEvent("pull_request", { action: "opened", pull_request: pr })).toBeNull();
  });

  it("flags review change requests and completed CI for follow-up", () => {
    const review = runPatchFromEvent("pull_request_review", { action: "submitted", repository, pull_request: pr, review: { state: "CHANGES_REQUESTED", body: "Thiếu test", user: { login: "lan" } } });
    expect(review).toMatchObject({ set: { "pr.review_state": "changes_requested" }, followUp: "review_changes_requested" });
    expect(review!.status).toBeUndefined();
    const ci = runPatchFromEvent("workflow_run", { action: "completed", repository, workflow_run: { id: 99, name: "CI", head_branch: pr.head.ref, head_sha: "abc", status: "completed", conclusion: "failure", html_url: "u", pull_requests: [{ number: 7 }] } });
    expect(ci).toMatchObject({ prNumber: 7, set: { "ci.conclusion": "failure", "ci.status": "completed" }, followUp: "ci_completed" });
    expect(runPatchFromEvent("workflow_run", { repository, workflow_run: { status: "in_progress", head_branch: "x" } })!.followUp).toBeUndefined();
  });
});

describe("AI Run lifecycle", () => {
  it("allows only the documented transitions", () => {
    expect(canTransition("QUEUED", "CLAIMED")).toBe(true);
    expect(canTransition("RUNNING", "NEEDS_INFO")).toBe(true);
    expect(canTransition("NEEDS_INFO", "RUNNING")).toBe(true);
    expect(canTransition("PR_OPEN", "MERGED")).toBe(true);
    expect(canTransition("ERROR", "QUEUED")).toBe(true);
    expect(canTransition("QUEUED", "PR_OPEN")).toBe(false);
    expect(canTransition("MERGED", "QUEUED")).toBe(false);
    expect(canTransition("CANCELLED", "RUNNING")).toBe(false);
    expect(canTransition("PR_OPEN", "CANCELLED")).toBe(false); // PR đã mở: đóng PR trên GitHub
  });

  it("builds deterministic branch names without diacritics", () => {
    expect(branchName("WP-12", "Đăng nhập bằng Google & email")).toBe("ai/WP-12-dang-nhap-bang-google-email");
    expect(branchName("WP-3", "x".repeat(80), "r2")).toBe(`ai/WP-3-${"x".repeat(40)}-r2`);
    expect(branchName(null, "")).toBe("ai/task");
  });
});

import { prBody } from "./pr";

describe("PR body", () => {
  it("summarises the task, tests and files, and says a person must merge", () => {
    const body = prBody({ _id: "r1", attempt: 2, task: { key: "WP-12", title: "Đăng nhập", usecase_id: "L1", spec_version: "2.0" },
      result: { summary: "Thêm API đăng nhập", files_changed: ["src/a.ts", "src/a.test.ts"], tests: { ok: false, command: "npm test", passed: 3, failed: 1 } } }, "https://forge/x");
    expect(body).toContain("**Task:** WP-12 Đăng nhập — https://forge/x");
    expect(body).toContain("`L1` (đặc tả 2.0)");
    expect(body).toContain("❌ Không đạt — `npm test` (3 đạt, 1 hỏng)");
    expect(body).toContain("### File thay đổi (2)");
    expect(body).toContain("AI không merge");
    expect(prBody({ _id: "r2", task: {}, result: {} }, null)).toContain("Chưa chạy test");
  });
});
