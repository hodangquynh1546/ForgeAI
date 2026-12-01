import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const testcases: any[] = [];
const usecases: any[] = [];
const reports: any[] = [];
const runUpdates: any[] = [];
const events: any[] = [];
const q = (v: any) => ({ lean: async () => v, select: () => ({ lean: async () => v }), sort: () => ({ select: () => ({ lean: async () => v }) }) });

jest.mock("../../../../../internal/model/project", () => ({ __esModule: true, default: { findById: () => q({ current_version: "v2" }) } }));
jest.mock("../../../../../internal/model/version", () => ({ __esModule: true, default: { findOne: () => q(null) } }));
jest.mock("../../../../../internal/model/testcase", () => ({
  __esModule: true,
  default: {
    find: () => q(testcases),
    updateOne: async (f: any, u: any) => { const t = testcases.find((x) => x._id === f._id); for (const [k, v] of Object.entries(u.$set)) { const [, f2] = k.split("."); t.automation = { ...(t.automation ?? {}), [f2]: v }; } },
  },
}));
jest.mock("../../../../../internal/model/usecase", () => ({ __esModule: true, default: { find: () => q(usecases) } }));
jest.mock("../../../../../internal/model/ci_report", () => ({
  __esModule: true,
  default: {
    exists: async (f: any) => reports.some((r) => r.workflow_run_id === f.workflow_run_id),
    create: async (d: any) => { const r = { _id: `rep${reports.length + 1}`, ...d }; reports.push(r); return r; },
  },
}));
jest.mock("../../../../../internal/model/ai_run", () => ({ __esModule: true, default: { updateOne: async (f: any, u: any) => { runUpdates.push([f, u]); } } }));
jest.mock("../../ai_runs/domain/service", () => ({ addEvent: async (...a: any[]) => { events.push(a); } }));

import { extractCodes, testcaseCode } from "./codes";
import { parseJunit, summarize } from "./junit";
import { coverage, ingestReport, resultsByCode } from "./service";

const JUNIT = `<?xml version="1.0" encoding="UTF-8"?>
<testsuites name="jest tests" tests="5" failures="1">
  <testsuite name="login" tests="4">
    <testcase classname="Đăng nhập" name="TC-0000A1 sai mật khẩu &amp; bị từ chối" time="0.12"/>
    <testcase classname="Đăng nhập" name="TC_0000a1 khoá sau 5 lần" time="0.30">
      <failure message="expected 423 got 200"><![CDATA[Error: expected 423 got 200
    at login.test.ts:42]]></failure>
    </testcase>
    <testcase classname="Đăng nhập" name="TC-0000B2 đăng nhập đúng" time="0.05"></testcase>
    <testcase classname="Đăng nhập" name="chưa có mã" time="0.01"><skipped/></testcase>
    <!-- <testcase name="TC-FFFFFF bị chú thích"/> -->
  </testsuite>
  <testsuite name="surefire"><testcase classname="com.shop.OrderTest" name="TC-ABCDEF đơn hàng" time="1.5"><error type="NPE">boom</error></testcase></testsuite>
</testsuites>`;

describe("CI test reports", () => {
  beforeEach(() => {
    testcases.length = 0; usecases.length = 0; reports.length = 0; runUpdates.length = 0; events.length = 0;
    usecases.push({ _id: "uc-v2-1", lineage_id: "L-login", name: "Đăng nhập" }, { _id: "uc-v2-2", lineage_id: "L-report", name: "Báo cáo" });
    testcases.push(
      { _id: "t1", lineage_id: "665000000000000000a0a0a1", title: "Sai mật khẩu", source_requirement_ids: ["uc-v2-1"], status: "not_executed" },
      { _id: "t2", lineage_id: "665000000000000000b0b0b2", title: "Đăng nhập đúng", source_requirement_ids: ["L-login"], status: "passed" },
      { _id: "t3", lineage_id: "665000000000000000c0c0c3", title: "Khoá tài khoản", source_requirement_ids: ["uc-v2-1"], status: "not_executed" },
    );
  });

  it("parses JUnit from common tools, ignoring comments", () => {
    const cases = parseJunit(JUNIT);
    expect(cases.map((c) => c.status)).toEqual(["passed", "failed", "passed", "skipped", "error"]);
    expect(cases[0].name).toBe("TC-0000A1 sai mật khẩu & bị từ chối");
    expect(cases[1].message).toBe("expected 423 got 200");
    expect(cases[4].message).toBe("boom");
    expect(summarize(cases)).toEqual({ total: 5, passed: 2, failed: 2, skipped: 1, durationSec: 1.98 });
  });

  it("derives stable test case codes and finds them in test names", () => {
    expect(testcaseCode({ _id: "x", lineage_id: "665000000000000000a0a0a1" })).toBe("TC-A0A0A1");
    expect(testcaseCode({ _id: "665000000000000000123abc" })).toBe("TC-123ABC");
    expect(extractCodes("TC_0000a1 khoá, tc 0000B2 và TC-0000A1")).toEqual(["TC-0000A1", "TC-0000B2"]);
    expect(extractCodes("TC-12345 quá ngắn, XTC-ABCDEF không phải")).toEqual([]);
  });

  it("a code fails if any of its tests fail", () => {
    const r = resultsByCode(parseJunit(JUNIT) as any);
    expect(r.get("TC-0000A1")).toMatchObject({ status: "failed", count: 2 });
    expect(r.get("TC-0000B2")).toMatchObject({ status: "passed" });
    expect(r.get("TC-ABCDEF")).toMatchObject({ status: "failed" });
  });

  it("ingests a report: updates automation results, records unknown codes, links the AI run, and never twice", async () => {
    const xml = JUNIT.replace(/0000A1/gi, "A0A0A1").replace(/0000B2/g, "B0B0B2");
    const r = await ingestReport("p1", [{ name: "junit.xml", content: xml }], { source: "github_actions", workflowRunId: 99, url: "https://ci/99", runId: "run1", branch: "ai/WP-1-x" });
    expect(r).toMatchObject({ matched: 2, unknownCodes: ["TC-ABCDEF"], totals: { total: 5, failed: 2 } });
    expect(testcases[0].automation).toMatchObject({ is_automated: true, last_run_status: "failed", ci_job_url: "https://ci/99", ci_pipeline_id: "99" });
    expect(testcases[1].automation).toMatchObject({ last_run_status: "passed" });
    expect(testcases[0].status).toBe("not_executed"); // kết quả chạy tay không bị đụng
    expect(runUpdates[0][1].$set["ci.tests"]).toMatchObject({ matched: 2, failedCodes: ["TC-A0A0A1"] });
    expect(events[0][1]).toBe("ci_tests");
    expect(await ingestReport("p1", [{ name: "junit.xml", content: xml }], { source: "github_actions", workflowRunId: 99 })).toBeNull();
  });

  it("computes coverage per use case, listing use cases without tests", async () => {
    testcases[0].automation = { is_automated: true, last_run_status: "passed" };
    testcases[1].automation = { is_automated: true, last_run_status: "failed" };
    const c = await coverage("p1");
    const login = c.usecases.find((u) => u.usecaseId === "L-login")!;
    expect(login).toMatchObject({ testcases: 3, automated: 2, passing: 1, failing: 1, coverage: 33 });
    expect(c.usecases.find((u) => u.usecaseId === "L-report")).toMatchObject({ testcases: 0, coverage: 0 });
    expect(c.totals).toMatchObject({ usecases: 2, covered: 1, testcases: 3, automated: 2 });
  });
});
