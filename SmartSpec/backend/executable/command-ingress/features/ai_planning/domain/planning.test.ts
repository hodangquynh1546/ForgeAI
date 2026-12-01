import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const usecases: any[] = [
  { _id: "uc1", lineage_id: "L1", project_id: "p1", version_id: "v2", name: "Đăng nhập", goal: "Vào hệ thống", main_flow: [{ step: 1, actor: "Người dùng", action: "Nhập email" }] },
  { _id: "uc2", lineage_id: "L2", project_id: "p1", version_id: "v2", name: "Đặt hàng" },
];
let workIssues: any[] = [];
let aiText = "";
const calls: Array<{ method: string; path: string; body: any }> = [];
let workReply: (method: string, path: string, body: any) => { ok: boolean; status: number; body?: any };

jest.mock("../../../../../internal/model/project", () => ({
  __esModule: true,
  default: { findById: () => ({ select: () => ({ lean: async () => ({ work_link: { project_id: "wp1" } }) }) }) },
}));
jest.mock("../../../../../internal/model/usecase", () => ({
  __esModule: true,
  default: {
    find: (f: any) => {
      const rows = usecases.filter((u) => (!f.version_id || u.version_id === f.version_id) && (!f.project_id || u.project_id === f.project_id));
      return { lean: async () => rows, select: () => ({ lean: async () => rows }) };
    },
  },
}));
jest.mock("../../work/domain/requirements", () => {
  const real: any = jest.requireActual("../../work/domain/requirements");
  return { ...real, latestSpecVersion: async () => ({ id: "v2", number: "2.0" }) };
});
jest.mock("../../work/domain/progress", () => ({ usecaseIssues: async () => workIssues }));
jest.mock("../../ai_gateway/domain/gateway", () => ({
  complete: async (call: any) => ({ text: aiText, costUsd: 0.01, prompt: call.prompt }),
  AiGatewayError: class extends Error {},
}));
jest.mock("../../core/workClient", () => ({
  callWorkAs: async (_b: string, method: string, path: string, body: any) => { calls.push({ method, path, body }); return workReply(method, path, body); },
}));

import { extractJson, parseBreakdown, parseSprintPlan, toPoints } from "./parse";
import { applyBreakdown, applySprint, proposeBreakdown, proposeSprint } from "./service";

let seq = 0;
const created = (_m: string, path: string, body: any) => {
  seq++;
  return { ok: true, status: 201, body: { id: `i${seq}`, key: `WP-${seq}`, type: body?.type } };
};

describe("AI planning — parsing", () => {
  it("extracts JSON wrapped in fences or prose", () => {
    expect(extractJson('Đây:\n```json\n{"items":[]}\n```')).toEqual({ items: [] });
    expect(() => extractJson("không có gì")).toThrow();
  });

  it("drops unknown or duplicate use cases and clamps numbers", () => {
    const known = new Map([["L1", "Đăng nhập"]]);
    const items = parseBreakdown({ items: [
      { usecaseId: "L1", story: { title: "", storyPoints: 6 }, tasks: [{ title: "API", area: "be", estimateHours: 99 }, { title: "" }, { title: "Form", area: "??", estimateHours: -1 }] },
      { usecaseId: "L1", story: { title: "trùng" } },
      { usecaseId: "LX", story: { title: "lạ" } },
    ] }, known);
    expect(items).toHaveLength(1);
    expect(items[0].story).toMatchObject({ title: "Đăng nhập", storyPoints: 5 });
    expect(items[0].tasks).toEqual([
      expect.objectContaining({ title: "API", area: "BE", estimateHours: 40 }),
      expect.objectContaining({ title: "Form", area: "BE", estimateHours: 2 }),
    ]);
    expect(toPoints(0)).toBe(1);
    expect(toPoints(11)).toBe(13);
  });

  it("keeps only backlog issues, valid assignees, and trims over capacity", () => {
    const backlog = [
      { id: "a", key: "WP-1", type: "USER_STORY", title: "A", storyPoints: 8, priority: "HIGH", blocked: false, assigneeId: null },
      { id: "b", key: "WP-2", type: "TASK", title: "B", storyPoints: 5, priority: "MEDIUM", blocked: true, assigneeId: null },
      { id: "c", key: "WP-3", type: "BUG", title: "C", storyPoints: 5, priority: "LOW", blocked: false, assigneeId: "m2" },
      { id: "d", key: "WP-4", type: "TASK", title: "D", storyPoints: 8, priority: "LOW", blocked: false, assigneeId: null },
    ];
    const members = [{ userId: "m1", email: "an@x.vn", name: "An", openPoints: 0 }, { userId: "m2", email: "binh@x.vn", name: "Bình", openPoints: 3 }];
    const plan = parseSprintPlan({ name: "Sprint 5", goal: "Đăng nhập chạy", issues: [
      { key: "wp-1", assignee: "AN@x.vn" }, { key: "WP-2" }, { key: "WP-9" }, { key: "WP-3", assignee: "ai@ngoai.vn" }, { key: "WP-4" },
    ] }, backlog, members, 13);
    expect(plan.issues.map((i) => i.key)).toEqual(["WP-1", "WP-3"]);
    expect(plan.issues[0].assigneeId).toBe("m1");
    expect(plan.issues[1].assigneeId).toBe("m2"); // người lạ → giữ người đang được giao
    expect(plan.trimmed).toEqual(["WP-4"]);
    expect(plan.totalPoints).toBe(13);
  });
});

describe("AI planning — flows", () => {
  beforeEach(() => { calls.length = 0; workIssues = []; seq = 0; workReply = created; });

  it("proposes stories and sub-tasks, skipping use cases that already have sub-tasks", async () => {
    workIssues = [{ id: "s0", key: "WP-0", type: "SUB_TASK", spec: { usecaseId: "L2" } }];
    aiText = JSON.stringify({ items: [{ usecaseId: "L1", story: { title: "Là người dùng, tôi muốn đăng nhập", storyPoints: 3 }, tasks: [{ title: "API đăng nhập", area: "BE", estimateHours: 4 }] }] });
    const p = await proposeBreakdown({ userId: "u1", projectId: "p1" });
    expect(p.specVersion).toBe("2.0");
    expect(p.items.map((i) => i.usecaseId)).toEqual(["L1"]);
    expect(p.skipped).toEqual([expect.objectContaining({ usecaseId: "L2", reason: "Đã có việc con" })]);
  });

  it("creates a story then sub-tasks linked to the use case and spec version, reusing an existing story", async () => {
    workIssues = [{ id: "story2", key: "WP-77", type: "USER_STORY", spec: { usecaseId: "L2" } }];
    const items: any[] = [
      { usecaseId: "L1", story: { title: "Story 1", storyPoints: 3 }, tasks: [{ title: "API", area: "BE", estimateHours: 4 }, { title: "Form", area: "FE", estimateHours: 3 }] },
      { usecaseId: "L2", story: { title: "Story 2" }, tasks: [{ title: "Bảng orders", area: "DB", estimateHours: 2 }] },
    ];
    const r = await applyBreakdown("Bearer t", "p1", "2.0", items);
    expect(r[0]).toMatchObject({ storyCreated: true, storyKey: "WP-1", tasks: ["WP-2", "WP-3"] });
    expect(r[1]).toMatchObject({ storyCreated: false, storyKey: "WP-77", tasks: ["WP-4"] });
    expect(calls[0].body).toMatchObject({ type: "USER_STORY", usecaseId: "L1", specVersion: "2.0", labels: ["ai"] });
    expect(calls[1].body).toMatchObject({ type: "SUB_TASK", parentId: "i1", originalEstimateMinutes: 240, labels: ["ai", "be"], usecaseId: "L1" });
    expect(calls[3].body).toMatchObject({ parentId: "story2", usecaseId: "L2" });
    expect(calls.every((c) => !c.path.includes("/status"))).toBe(true);
  });

  const sprintWork = (method: string, path: string, body: any) => {
    if (path.includes("/issues?")) return { ok: true, status: 200, body: { items: [
      { id: "a", key: "WP-1", type: "USER_STORY", title: "A", storyPoints: 5, priority: "HIGH", blocked: false },
      { id: "s", key: "WP-2", type: "SUB_TASK", title: "con", storyPoints: null, priority: "LOW", blocked: false },
      { id: "c", key: "WP-3", type: "BUG", title: "C", storyPoints: 3, priority: "LOW", blocked: false, assignee: { id: "m1" } },
    ] } };
    if (path.endsWith("/members")) return { ok: true, status: 200, body: [{ userId: "m1", email: "an@x.vn", fullName: "An" }, { userId: "m2", email: "binh@x.vn", fullName: "Bình" }] };
    if (path.endsWith("/workload")) return { ok: true, status: 200, body: { rows: [{ userId: "m1", openPoints: 8 }] } };
    if (path.endsWith("/velocity")) return { ok: true, status: 200, body: { average: 12.4 } };
    if (method === "POST" && path.endsWith("/sprints")) return { ok: true, status: 201, body: { id: "sp1" } };
    return { ok: true, status: 200, body: {} };
  };

  it("proposes a sprint with capacity defaulting to velocity, never offering sub-tasks", async () => {
    workReply = sprintWork;
    aiText = JSON.stringify({ name: "Sprint 1", goal: "Mục tiêu", issues: [{ key: "WP-1", assignee: "binh@x.vn" }, { key: "WP-2" }] });
    const p = await proposeSprint({ userId: "u1", bearer: "Bearer t", projectId: "p1" });
    expect(p.capacityPoints).toBe(12);
    expect(p.issues.map((i) => i.key)).toEqual(["WP-1"]);
    expect(p.issues[0].assigneeId).toBe("m2");
  });

  it("creates the sprint without starting it, adds issues with children, assigns only when it changes", async () => {
    workReply = sprintWork;
    const r = await applySprint("Bearer t", "p1", { name: "Sprint 1", goal: "G", startDate: "2026-12-07", issues: [
      { id: "a", assigneeId: "m2" }, { id: "c", assigneeId: "m1" }, { id: "zzz", assigneeId: "m1" },
    ] });
    expect(r).toMatchObject({ sprintId: "sp1", added: 2, assigned: 1 });
    const create = calls.find((c) => c.method === "POST" && c.path.endsWith("/sprints"))!;
    expect(create.body).toMatchObject({ name: "Sprint 1", startDate: "2026-12-07", endDate: "2026-12-20" });
    expect(calls.find((c) => c.path === "/api/sprints/sp1/issues")!.body).toEqual({ issueIds: ["a", "c"], includeChildren: true });
    expect(calls.filter((c) => c.path.endsWith("/assignee")).map((c) => c.path)).toEqual(["/api/issues/a/assignee"]);
    expect(calls.some((c) => c.path.endsWith("/start") || c.path.endsWith("/status"))).toBe(false);
  });
});
