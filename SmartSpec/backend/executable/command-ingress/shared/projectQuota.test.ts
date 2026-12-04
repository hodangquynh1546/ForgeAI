import { describe, expect, it, jest } from "@jest/globals";

jest.mock("../../../internal/model/user", () => ({ __esModule: true, default: {} }));
jest.mock("../../../internal/model/project", () => ({ __esModule: true, default: {} }));

import { normalizeMaxProjects, quotaMessage } from "./projectQuota";

describe("projectQuota", () => {
  it("blocks only when the limit is reached", () => {
    expect(quotaMessage({ limit: null, used: 99 })).toBeNull();
    expect(quotaMessage({ limit: 3, used: 2 })).toBeNull();
    expect(quotaMessage({ limit: 3, used: 3 })).toContain("tối đa 3 dự án");
    expect(quotaMessage({ limit: 0, used: 0 })).not.toBeNull();
    expect(quotaMessage({ limit: 2, used: 2 }, false)).toContain("Tài khoản này");
  });

  it("normalizes the admin input", () => {
    expect(normalizeMaxProjects(undefined)).toEqual({});
    expect(normalizeMaxProjects("")).toEqual({ value: null });
    expect(normalizeMaxProjects(null)).toEqual({ value: null });
    expect(normalizeMaxProjects("5")).toEqual({ value: 5 });
    expect(normalizeMaxProjects(-1).error).toBeTruthy();
    expect(normalizeMaxProjects(2.5).error).toBeTruthy();
  });
});
