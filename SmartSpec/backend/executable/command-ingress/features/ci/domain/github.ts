import JSZip from "jszip";
import AiRun from "../../../../../internal/model/ai_run";
import Project from "../../../../../internal/model/project";
import logger from "../../../../../lib/logger";
import env from "../../../utils/env";
import { gh, installationToken } from "../../github/domain/app";
import { ingestReport } from "./service";

/**
 * Lấy báo cáo test từ GitHub Actions (sprint 13): khi một workflow của kho đã liên kết chạy xong, tải các artifact có
 * tên chứa `junit`, `test-results`, `test-report` hoặc `forgeai-tests`, giải nén, đọc mọi file `.xml`. Quy ước cho CI
 * của dự án: tải báo cáo JUnit lên bằng `actions/upload-artifact` với tên như trên (mẫu ở `docs/ops/ci-test-reports.md`).
 */
const ARTIFACT = /junit|test-results?|test-reports?|forgeai-tests/i;
const MAX_ZIP = 50 * 1024 * 1024;

export async function downloadArtifactXml(fullName: string, installationId: number, workflowRunId: number): Promise<Array<{ name: string; content: string }>> {
  const { token } = await installationToken(installationId);
  const list = await gh<{ artifacts: any[] }>(`/repos/${fullName}/actions/runs/${workflowRunId}/artifacts?per_page=100`, { token });
  const files: Array<{ name: string; content: string }> = [];
  for (const a of list.artifacts.filter((x) => ARTIFACT.test(x.name) && !x.expired && x.size_in_bytes <= MAX_ZIP)) {
    // trả 302 tới kho blob: fetch theo chuyển hướng và bỏ header Authorization khi sang origin khác
    const res = await fetch(`${env.GITHUB_API_URL.replace(/\/$/, "")}/repos/${fullName}/actions/artifacts/${a.id}/zip`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "forgeai-core" }, redirect: "follow",
    });
    if (!res.ok) { logger.warn(`[ci] artifact ${a.name}: HTTP ${res.status}`); continue; }
    const zip = await JSZip.loadAsync(Buffer.from(await res.arrayBuffer()));
    for (const entry of Object.values(zip.files)) {
      if (entry.dir || !/\.xml$/i.test(entry.name)) continue;
      files.push({ name: `${a.name}/${entry.name}`, content: await entry.async("string") });
      if (files.length >= 500) return files;
    }
  }
  return files;
}

/** Workflow chạy xong trên một kho đã liên kết → đọc báo cáo test, gắn với lượt chạy AI của nhánh đó nếu có. */
export async function onWorkflowCompleted(payload: any): Promise<void> {
  const w = payload?.workflow_run;
  const fullName = payload?.repository?.full_name;
  if (!w?.id || w.status !== "completed" || !fullName) return;
  const projects: any[] = await Project.find({ "repo.full_name": fullName }).select("_id repo").lean();
  if (!projects.length) return;
  const files = await downloadArtifactXml(fullName, projects[0].repo.installation_id, w.id);
  if (!files.length) return;
  for (const p of projects) {
    const run: any = w.head_branch ? await AiRun.findOne({ project_id: p._id, "repo.full_name": fullName, branch: w.head_branch }).sort({ created_at: -1 }).select("_id").lean() : null;
    const r = await ingestReport(String(p._id), files, {
      source: "github_actions", repo: fullName, branch: w.head_branch ?? null, sha: w.head_sha ?? null, workflowRunId: projects.length === 1 ? w.id : null,
      url: w.html_url ?? null, runId: run ? String(run._id) : null,
    });
    if (r) logger.info(`[ci] ${fullName}#${w.id} → dự án ${p._id}: ${r.totals.passed}/${r.totals.total} đạt, khớp ${r.matched} test case`);
  }
}
