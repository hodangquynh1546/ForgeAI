import { describe, expect, it, jest } from "@jest/globals";

jest.mock("../../../../../internal/model/user", () => ({ __esModule: true, default: {} }));
jest.mock("../../../../../internal/model/project", () => ({ __esModule: true, default: {} }));

import { matchRule } from "./workProxy";

const P = "0b6c3f1e-1111-4a2b-9c3d-123456789abc";
const I = "1d2e3f40-2222-4b3c-8d4e-abcdefabcdef";

describe("workProxy.matchRule", () => {
  it("allows sprint/task paths and returns the owning id", () => {
    expect(matchRule("POST", `/api/projects/${P}/sprints`)).toMatchObject({ id: P, rule: { owner: "project" } });
    expect(matchRule("GET", `/api/projects/${P}/issues?q=SHOP-1&size=50`)).toMatchObject({ id: P });
    expect(matchRule("PUT", `/api/issues/${I}/status`)).toMatchObject({ id: I, rule: { owner: "issue" } });
    expect(matchRule("POST", `/api/sprints/${I}/start`)).toMatchObject({ id: I, rule: { owner: "sprint" } });
    expect(matchRule("DELETE", `/api/sprints/${I}/issues/${P}`)).toMatchObject({ id: I, rule: { owner: "sprint" } });
  });

  it("refuses everything else (members changes, project settings, other modules, wrong method)", () => {
    expect(matchRule("POST", `/api/projects/${P}/members`)).toBeNull();
    expect(matchRule("PUT", `/api/projects/${P}`)).toBeNull();
    expect(matchRule("DELETE", `/api/projects/${P}`)).toBeNull();
    expect(matchRule("GET", `/api/workspaces/${P}`)).toBeNull();
    expect(matchRule("DELETE", `/api/sprints/${I}`)).toBeNull();
    expect(matchRule("GET", `/api/projects/${P}/../../admin`)).toBeNull();
    expect(matchRule("GET", `/api/projects/not-a-uuid/issues`)).toBeNull();
  });
});
