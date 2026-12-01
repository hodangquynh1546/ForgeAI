import { beforeEach, describe, expect, it, jest } from "@jest/globals";

type Doc = { _id: string; name: string; owner_id: string; members: any[]; status?: any; work_link?: any };
const projects: Doc[] = [];
let bridgeCalls = 0;

const matches = (p: Doc, q: any): boolean => {
  if (q["work_link.project_id"] && p.work_link?.project_id !== q["work_link.project_id"]) return false;
  const userId = q.$or?.[0]?.owner_id;
  return p.owner_id === userId || p.members.some((m) => m.user_id === userId && m.status === "accepted");
};

jest.mock("../../../../../internal/model/project", () => ({
  __esModule: true,
  default: {
    find: (q: any) => ({ select: () => ({ lean: async () => projects.filter((p) => matches(p, q)).map((p) => ({ ...p })) }) }),
    findOne: (q: any) => ({ select: () => ({ lean: async () => projects.find((p) => matches(p, q)) ?? null }) }),
    updateOne: async (q: any, u: any) => {
      const p = projects.find((x) => x._id === q._id);
      if (p) p.work_link = u.$set.work_link;
    },
  },
}));
jest.mock("../../workhub/domain/bridge.client", () => ({
  bridgeClient: {
    projectLinks: async () => {
      bridgeCalls++;
      return [{ ssProjectId: "p2", whProjectId: "wh-2", whProjectKey: "TWO", whWorkspaceId: "ws", whTeamId: "t" }];
    },
  },
}));

import { projectOfWorkProject, workProjectsOf } from "./service";

describe("work project links", () => {
  beforeEach(() => {
    projects.length = 0;
    projects.push(
      { _id: "p1", name: "Một", owner_id: "u1", members: [], work_link: { project_id: "wh-1", project_key: "ONE" } },
      { _id: "p2", name: "Hai", owner_id: "u9", members: [{ user_id: "u1", status: "accepted" }] },
      { _id: "p3", name: "Người khác", owner_id: "u9", members: [{ user_id: "u1", status: "pending" }] },
    );
  });

  it("lists my projects with their Work project, filling missing links from the Bridge once", async () => {
    const rows = await workProjectsOf("u1");
    expect(rows).toEqual([
      { projectId: "p1", name: "Một", workProjectId: "wh-1", workProjectKey: "ONE" },
      { projectId: "p2", name: "Hai", workProjectId: "wh-2", workProjectKey: "TWO" },
    ]);
    // remembered on the project: no Bridge call needed for it any more
    expect(projects.find((p) => p._id === "p2")!.work_link.project_id).toBe("wh-2");
  });

  it("finds the Core project of a Work project only for people who can see it", async () => {
    expect(await projectOfWorkProject("u1", "wh-1")).toMatchObject({ projectId: "p1" });
    expect(await projectOfWorkProject("u7", "wh-1")).toBeNull();
  });

  it("asks the Bridge again for a link it has not stored yet", async () => {
    const before = bridgeCalls;
    expect(await projectOfWorkProject("u1", "wh-2")).toMatchObject({ projectId: "p2", workProjectKey: "TWO" });
    expect(bridgeCalls).toBe(before + 1);
  });
});
