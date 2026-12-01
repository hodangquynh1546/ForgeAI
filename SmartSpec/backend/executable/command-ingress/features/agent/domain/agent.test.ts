import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const runs: any[] = [];
let group: any = null;
const transitions: Array<{ id: string; to: string }> = [];
const q = (v: any) => ({ lean: async () => v, select: () => ({ lean: async () => v }) });

jest.mock("../../../../../internal/model/ai_run", () => ({
  __esModule: true,
  default: {
    countDocuments: async (f: any) => runs.filter((r) => r.runner_id === f.runner_id && f.status.$in.includes(r.status)).length,
    findOneAndUpdate: (f: any, u: any) => {
      const r = runs.filter((x) => x.runner_id === f.runner_id && x.status === f.status).sort((a, b) => a.created_at - b.created_at)[0];
      if (r) Object.assign(r, u.$set);
      return q(r ?? null);
    },
    findById: (id: string) => q(runs.find((r) => r._id === id) ?? null),
    find: (f: any) => q(runs.filter((r) => f.status.$in.includes(r.status) && r.heartbeat_at < f.heartbeat_at.$lt)),
  },
}));
jest.mock("../../../../../internal/model/ai_resource_group", () => ({ __esModule: true, default: { findOne: () => q(group) } }));
jest.mock("../../../../../internal/model/usecase", () => ({ __esModule: true, default: { find: () => q([]) } }));
jest.mock("../../work/domain/requirements", () => ({ latestSpecVersion: async () => null, lineageOf: (u: any) => u._id, usecaseLines: () => [] }));
jest.mock("../../ai_runs/domain/service", () => {
  class RunError extends Error { constructor(public status: number, public code: string, m: string) { super(m); } }
  return {
    RunError,
    view: (r: any) => ({ id: r._id, status: r.status }),
    addEvent: async () => undefined,
    transition: async (id: string, to: string) => { transitions.push({ id, to }); const r = runs.find((x) => x._id === id); r.status = to; return r; },
  };
});

import { claimNext, ownRun, sweepStale } from "./service";

const A = "a".repeat(24);
const B = "b".repeat(24);

describe("Agent device API", () => {
  beforeEach(() => {
    runs.length = 0; transitions.length = 0; group = null;
    runs.push(
      { _id: A, runner_id: "u1", status: "QUEUED", created_at: 2, events: [] },
      { _id: B, runner_id: "u1", status: "QUEUED", created_at: 1, events: [] },
      { _id: "c".repeat(24), runner_id: "u2", status: "QUEUED", created_at: 0, events: [] },
    );
  });

  it("claims the oldest of my queued runs, one at a time by default", async () => {
    const first = await claimNext("u1", "dev1");
    expect(first.run).toEqual({ id: B, status: "CLAIMED" });
    expect(runs.find((r) => r._id === B).device_id).toBe("dev1");
    expect(await claimNext("u1", "dev1")).toBeNull(); // đã có 1 lượt đang chạy
    group = { max_concurrent_runs: 2 };
    expect((await claimNext("u1", "dev2")).run.id).toBe(A);
  });

  it("only the claiming device of the runner may touch a run", async () => {
    await claimNext("u1", "dev1");
    await expect(ownRun("u2", "dev9", B)).rejects.toMatchObject({ code: "RUN_NOT_FOUND" });
    await expect(ownRun("u1", "dev2", B)).rejects.toMatchObject({ code: "RUN_ON_OTHER_DEVICE" });
    expect((await ownRun("u1", "dev1", B))._id).toBe(B);
    await expect(ownRun("u1", "dev1", "not-an-id")).rejects.toMatchObject({ code: "RUN_NOT_FOUND" });
  });

  it("marks runs without a heartbeat for 10 minutes as errors", async () => {
    const now = Date.now();
    runs[0].status = "RUNNING"; runs[0].heartbeat_at = new Date(now - 11 * 60_000);
    runs[1].status = "RUNNING"; runs[1].heartbeat_at = new Date(now - 60_000);
    expect(await sweepStale(now)).toBe(1);
    expect(transitions).toEqual([{ id: A, to: "ERROR" }]);
  });
});
