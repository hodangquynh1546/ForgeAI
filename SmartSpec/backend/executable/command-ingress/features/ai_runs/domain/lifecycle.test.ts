import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const runs: any[] = [];
const events: Array<{ id: string; type: string; message: string }> = [];
const transitions: Array<{ id: string; to: string; set?: any }> = [];
const workCalls: any[] = [];
let prResult: any = { number: 7, url: "https://github.com/acme/shop/pull/7", headSha: "abc", created: true };
let inline: any[] = [];
const q = (v: any) => ({ lean: async () => v, select: () => ({ lean: async () => v }) });

jest.mock("../../../../../internal/model/ai_run", () => ({
  __esModule: true,
  default: {
    findById: (id: string) => q(runs.find((r) => String(r._id) === String(id)) ?? null),
    findOne: (f: any) => q(runs.find((r) => r.task.work_issue_id === f["task.work_issue_id"] && f.status.$in.includes(r.status)) ?? null),
    countDocuments: async (f: any) => runs.filter((r) => r.task.work_issue_id === f["task.work_issue_id"]).length,
    create: async (doc: any) => { const r = { _id: `r${runs.length + 1}`, status: "QUEUED", ...doc }; runs.push(r); return { toObject: () => r }; },
  },
}));
jest.mock("../../core/workClient", () => ({ callWork: async (...a: any[]) => { workCalls.push(a); return { ok: true, status: 200 }; } }));
jest.mock("../../github/domain/pr", () => ({
  openOrUpdatePr: async () => { if (prResult instanceof Error) throw prResult; return prResult; },
  reviewComments: async () => inline,
}));
jest.mock("../../github/domain/webhook", () => ({ onFollowUp: () => undefined }));
jest.mock("./service", () => {
  class RunError extends Error { constructor(public status: number, public code: string, m: string) { super(m); } }
  return {
    RunError,
    view: (r: any) => ({ id: r._id, status: r.status, branch: r.branch, pr: r.pr }),
    addEvent: async (id: string, type: string, message: string) => { events.push({ id, type, message }); },
    transition: async (id: string, to: string, o: any = {}) => {
      transitions.push({ id, to, set: o.set });
      const r = runs.find((x) => x._id === id);
      Object.assign(r, o.set ?? {}, { status: to });
      return r;
    },
  };
});

import { afterPush, answer, createFollowUp, onReviewChangesRequested, retry } from "./lifecycle";

const base = (over: any = {}) => ({
  _id: "r1", project_id: "p1", requested_by: "u1", runner_id: "u1", status: "PR_OPEN", attempt: 1, budget_usd: 2,
  task: { work_issue_id: "i1", key: "WP-12", title: "Đăng nhập" }, repo: { full_name: "acme/shop", installation_id: 1, base_branch: "main" },
  branch: "ai/WP-12-dang-nhap", pr: { number: 7, url: "u" }, result: { summary: "Thêm API", files_changed: ["a.ts"], tests: { ok: true, passed: 5, command: "npm test" } }, events: [],
  ...over,
});

describe("AI run lifecycle (sprint 12)", () => {
  beforeEach(() => {
    runs.length = 0; events.length = 0; transitions.length = 0; workCalls.length = 0; inline = [];
    prResult = { number: 7, url: "https://github.com/acme/shop/pull/7", headSha: "abc", created: true };
  });

  it("after the push opens the PR, moves to PR_OPEN and posts the result on the task", async () => {
    runs.push(base({ status: "PUSHING", pr: null }));
    const v = await afterPush("r1", "sha1");
    expect(v.status).toBe("PR_OPEN");
    expect(transitions[0].set).toMatchObject({ "pr.number": 7, "pr.state": "open", "pr.head_sha": "sha1" });
    await new Promise((r) => setImmediate(r));
    expect(workCalls[0][1]).toBe("/api/integrations/core/issues/i1/comments");
    expect(workCalls[0][2].body).toContain("PR #7");
    expect(workCalls[0][2].body).toContain("test đạt (5)");
    expect(workCalls[0][2].coreUserId).toBe("u1");
  });

  it("a failed PR leaves the run in ERROR with the reason", async () => {
    runs.push(base({ status: "PUSHING" }));
    prResult = new Error("Validation Failed");
    await expect(afterPush("r1", null)).rejects.toMatchObject({ code: "PR_FAILED" });
    expect(transitions.map((t) => t.to)).toEqual(["ERROR"]);
  });

  it("answering a question requeues the run; retry only from ERROR", async () => {
    runs.push(base({ status: "NEEDS_INFO", question: "Khoá sau mấy lần?" }));
    expect((await answer("r1", "u1", "5 lần")).status).toBe("QUEUED");
    expect(events).toEqual([{ id: "r1", type: "answer", message: "5 lần" }]);
    await expect(answer("r1", "u1", "x")).rejects.toMatchObject({ code: "NOT_WAITING" });
    await expect(retry("r1", "u1")).rejects.toMatchObject({ code: "NOT_FAILED" });
    runs[0].status = "ERROR";
    expect((await retry("r1", "u1")).status).toBe("QUEUED");
    expect(transitions[transitions.length - 1].set).toMatchObject({ attempt: 2, device_id: null, error: null });
  });

  it("a follow-up run continues on the same branch and PR", async () => {
    runs.push(base());
    const child = await createFollowUp("r1", { requestedBy: "u2", instructions: "Thêm test khoá tài khoản" });
    expect(child).toMatchObject({ status: "QUEUED", branch: "ai/WP-12-dang-nhap", pr: { number: 7 } });
    await expect(createFollowUp("r1", { requestedBy: "u2", instructions: "x" })).rejects.toMatchObject({ code: "RUN_ACTIVE" });
    runs[0].status = "MERGED";
    runs.pop();
    await expect(createFollowUp("r1", { requestedBy: "u2", instructions: "x" })).rejects.toMatchObject({ code: "NO_OPEN_PR" });
  });

  it("'request changes' on the agent's PR creates a follow-up with the review and inline comments", async () => {
    runs.push(base());
    inline = [{ path: "src/login.ts", line: 12, body: "Thiếu kiểm tra khoá" }];
    await onReviewChangesRequested("r1", { repo: "acme/shop", prNumber: 7, set: {}, event: { type: "review", message: "" } }, { review: { id: 5, body: "Chưa đủ test", user: { login: "lan", type: "User" } } });
    const child = runs[1];
    expect(child.parent_run_id).toBe("r1");
    expect(child.events.filter((e: any) => e.type === "review_comment").map((e: any) => e.data.body)).toEqual(["Chưa đủ test", "src/login.ts:12 — Thiếu kiểm tra khoá"]);
    expect(events.some((e) => e.type === "follow_up")).toBe(true);

    // bot hoặc đã có lượt chạy đang chạy: không tạo thêm
    await onReviewChangesRequested("r1", { repo: "acme/shop", prNumber: 7, set: {}, event: { type: "review", message: "" } }, { review: { id: 6, body: "x", user: { login: "lan" } } });
    await onReviewChangesRequested("r1", { repo: "acme/shop", prNumber: 7, set: {}, event: { type: "review", message: "" } }, { review: { id: 7, body: "x", user: { login: "ci[bot]", type: "Bot" } } });
    expect(runs).toHaveLength(2);
  });
});
