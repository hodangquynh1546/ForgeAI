import { Types } from "mongoose";
import AiRun from "../../../../../internal/model/ai_run";
import CiReport from "../../../../../internal/model/ci_report";
import Project from "../../../../../internal/model/project";
import Testcase from "../../../../../internal/model/testcase";
import Usecase from "../../../../../internal/model/usecase";
import Version from "../../../../../internal/model/version";
import { addEvent } from "../../ai_runs/domain/service";
import { lineageOf } from "../../work/domain/requirements";
import { extractCodes, lineageOfTestcase, testcaseCode } from "./codes";
import { JunitCase, parseJunit, summarize } from "./junit";

/**
 * Kết quả test từ CI (sprint 13): đọc JUnit, khớp mã test case (`TC-XXXXXX`) với test case của đặc tả, ghi kết quả tự
 * động vào `testcase.automation` (không đụng kết quả chạy tay `status`/`execution_history`), tính độ phủ theo use case.
 */
export interface ReportMeta { source: "github_actions" | "upload"; repo?: string | null; branch?: string | null; sha?: string | null; workflowRunId?: number | null; url?: string | null; runId?: string | null; uploadedBy?: string | null }

/** Phiên bản dùng để khớp: phiên bản hiện tại của dự án, không có thì bản hoàn tất mới nhất. */
async function specVersionId(projectId: string): Promise<string | null> {
  const p: any = await Project.findById(projectId).select("current_version").lean();
  if (p?.current_version) return String(p.current_version);
  const v: any = await Version.findOne({ project_id: projectId }).sort({ created_at: -1 }).select("_id").lean();
  return v ? String(v._id) : null;
}

export async function testcasesWithCodes(projectId: string): Promise<Array<{ id: string; lineage: string; code: string; title: string; usecaseIds: string[]; automation: any; status: string }>> {
  const versionId = await specVersionId(projectId);
  if (!versionId) return [];
  const rows: any[] = await Testcase.find({ project_id: projectId, version_id: versionId }).select("title lineage_id source_requirement_ids automation status").lean();
  return rows.map((t) => ({ id: String(t._id), lineage: lineageOfTestcase(t), code: testcaseCode(t), title: t.title, usecaseIds: (t.source_requirement_ids ?? []).map(String), automation: t.automation ?? null, status: t.status }));
}

/** Kết quả gộp cho mỗi mã: hỏng nếu có test mang mã đó hỏng, đạt nếu có test đạt, bỏ qua nếu chỉ toàn bỏ qua. */
export function resultsByCode(cases: Array<JunitCase & { codes?: string[] }>): Map<string, { status: "passed" | "failed" | "skipped"; time: number; count: number }> {
  const out = new Map<string, { status: "passed" | "failed" | "skipped"; time: number; count: number }>();
  for (const c of cases) {
    for (const code of c.codes ?? extractCodes(`${c.classname} ${c.name}`)) {
      const prev = out.get(code) ?? { status: "skipped" as const, time: 0, count: 0 };
      const status = c.status === "failed" || c.status === "error" ? "failed" : c.status === "passed" ? (prev.status === "failed" ? "failed" : "passed") : prev.status;
      out.set(code, { status, time: prev.time + c.time, count: prev.count + 1 });
    }
  }
  return out;
}

export async function ingestReport(projectId: string, files: Array<{ name: string; content: string }>, meta: ReportMeta) {
  if (meta.workflowRunId && (await CiReport.exists({ workflow_run_id: meta.workflowRunId }))) return null; // đã nhận
  const cases = files.flatMap((f) => parseJunit(f.content)).map((c) => ({ ...c, codes: extractCodes(`${c.classname} ${c.name}`) }));
  if (!cases.length) return null;
  const totals = summarize(cases);
  const byCode = resultsByCode(cases);
  const tcs = await testcasesWithCodes(projectId);
  const known = new Map(tcs.map((t) => [t.code, t]));
  let matched = 0;
  const now = new Date();
  for (const [code, r] of Array.from(byCode.entries())) {
    const tc = known.get(code);
    if (!tc) continue;
    matched++;
    await Testcase.updateOne({ _id: tc.id }, { $set: {
      "automation.is_automated": true, "automation.last_run_status": r.status, "automation.last_run_duration": Math.round(r.time * 1000),
      "automation.ci_pipeline_id": meta.workflowRunId ? String(meta.workflowRunId) : (meta.sha ?? null), "automation.ci_job_url": meta.url ?? null,
      "automation.last_run_at": now,
    } });
  }
  const report = await CiReport.create({
    project_id: projectId, source: meta.source, repo: meta.repo ?? null, branch: meta.branch ?? null, sha: meta.sha ?? null,
    workflow_run_id: meta.workflowRunId ?? null, url: meta.url ?? null, run_id: meta.runId ?? null, totals, matched,
    unknown_codes: Array.from(byCode.keys()).filter((c) => !known.has(c)).slice(0, 200),
    cases: cases.slice(0, 5000).map((c) => ({ name: c.name.slice(0, 500), classname: c.classname.slice(0, 500), status: c.status, time: c.time, message: c.message, codes: c.codes })),
    uploaded_by: meta.uploadedBy ?? null,
  });
  if (meta.runId) {
    const failedCodes = Array.from(byCode.entries()).filter(([c, r]) => r.status === "failed" && known.has(c)).map(([c]) => c);
    await AiRun.updateOne({ _id: meta.runId }, { $set: { "ci.tests": { ...totals, matched, failedCodes, reportId: String(report._id) } } });
    await addEvent(meta.runId, "ci_tests", `CI: ${totals.passed} đạt, ${totals.failed} hỏng, ${totals.skipped} bỏ qua; khớp ${matched} test case${failedCodes.length ? `; hỏng: ${failedCodes.join(", ")}` : ""}`, { reportId: String(report._id) });
  }
  return { id: String(report._id), totals, matched, unknownCodes: report.unknown_codes };
}

/**
 * Độ phủ theo use case: số test case của use case, bao nhiêu đã tự động hoá (có test CI mang mã), đạt/hỏng ở lần chạy
 * gần nhất. Use case không có test case nào được liệt kê để thấy chỗ trống.
 */
export async function coverage(projectId: string) {
  const versionId = await specVersionId(projectId);
  if (!versionId) return { version: null, usecases: [], totals: { usecases: 0, covered: 0, testcases: 0, automated: 0, passing: 0, failing: 0 } };
  const ucs: any[] = await Usecase.find({ version_id: versionId }).select("name lineage_id").lean();
  const tcs = await testcasesWithCodes(projectId);
  const rows = ucs.map((u) => {
    const ids = new Set([String(u._id), lineageOf(u)]);
    const mine = tcs.filter((t) => t.usecaseIds.some((x) => ids.has(x)));
    const automated = mine.filter((t) => t.automation?.is_automated);
    const passing = automated.filter((t) => t.automation?.last_run_status === "passed").length;
    const failing = automated.filter((t) => ["failed", "error"].includes(t.automation?.last_run_status)).length;
    return {
      usecaseId: lineageOf(u), name: u.name, testcases: mine.length, automated: automated.length, passing, failing,
      coverage: mine.length ? Math.round((passing / mine.length) * 100) : 0,
      cases: mine.map((t) => ({ code: t.code, title: t.title, automated: !!t.automation?.is_automated, lastRun: t.automation?.last_run_status ?? null, manual: t.status })),
    };
  });
  const totals = {
    usecases: rows.length, covered: rows.filter((r) => r.passing > 0).length,
    testcases: tcs.length, automated: tcs.filter((t) => t.automation?.is_automated).length,
    passing: rows.reduce((s, r) => s + r.passing, 0), failing: rows.reduce((s, r) => s + r.failing, 0),
  };
  return { version: versionId, usecases: rows, totals };
}

export async function listReports(projectId: string, limit = 30) {
  const rows: any[] = await CiReport.find({ project_id: projectId }).select("-cases").sort({ created_at: -1 }).limit(Math.min(limit, 100)).lean();
  return rows.map((r) => ({ id: String(r._id), source: r.source, branch: r.branch, sha: r.sha, url: r.url, runId: r.run_id ? String(r.run_id) : null, totals: r.totals, matched: r.matched, unknownCodes: r.unknown_codes, createdAt: r.created_at }));
}

export async function getReport(id: string) {
  return Types.ObjectId.isValid(id) ? CiReport.findById(id).lean() : null;
}
