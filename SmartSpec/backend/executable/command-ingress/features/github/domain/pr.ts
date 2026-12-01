import Project from "../../../../../internal/model/project";
import env from "../../../utils/env";
import { gh, installationToken } from "./app";

/**
 * PR cho lượt chạy AI (sprint 12). Thiết bị đẩy nhánh bằng token cài đặt **thu hẹp** (một kho, chỉ contents:write,
 * 1 giờ); Lõi mở PR (hoặc bình luận vào PR đã có khi chạy tiếp từ review) bằng token của app. AI không merge.
 */
const split = (fullName: string) => {
  const [owner, repo] = String(fullName).split("/");
  return { owner, repo };
};

export async function pushToken(run: any): Promise<{ token: string; expiresAt: string; pushUrl: string }> {
  const project: any = await Project.findById(run.project_id).select("repo").lean();
  if (!project?.repo || project.repo.full_name !== run.repo.full_name) throw Object.assign(new Error("Kho của dự án đã đổi hoặc bị gỡ"), { status: 409 });
  const t = await installationToken(project.repo.installation_id, { repositoryIds: [project.repo.repo_id], permissions: { contents: "write" } });
  return { ...t, pushUrl: `${env.GITHUB_WEB_URL.replace(/\/$/, "")}/${run.repo.full_name}.git` };
}

const fmtTests = (t: any): string => {
  if (!t) return "Chưa chạy test (không nhận ra lệnh test của dự án).";
  const counts = [t.passed != null ? `${t.passed} đạt` : null, t.failed != null ? `${t.failed} hỏng` : null, t.skipped ? `${t.skipped} bỏ qua` : null].filter(Boolean).join(", ");
  return `${t.ok ? "✅ Đạt" : t.timedOut ? "⏱️ Quá thời gian" : "❌ Không đạt"} — \`${t.command}\`${counts ? ` (${counts})` : ""}`;
};

/** Nội dung PR (hàm thuần, có test). */
export function prBody(run: any, taskUrl: string | null): string {
  const t = run.task ?? {};
  const files: string[] = run.result?.files_changed ?? [];
  return [
    `**Task:** ${t.key ?? ""} ${t.title ?? ""}${taskUrl ? ` — ${taskUrl}` : ""}`.trim(),
    t.usecase_id ? `**Use case:** \`${t.usecase_id}\`${t.spec_version ? ` (đặc tả ${t.spec_version})` : ""}` : "",
    "",
    "### Tóm tắt của agent",
    String(run.result?.summary ?? "").trim() || "_(không có)_",
    "",
    "### Kiểm thử trên máy lập trình viên",
    fmtTests(run.result?.tests),
    "",
    files.length ? `### File thay đổi (${files.length})\n${files.slice(0, 50).map((f) => `- \`${f}\``).join("\n")}${files.length > 50 ? "\n- …" : ""}` : "",
    "",
    `---\nTạo bởi ForgeAI Agent · lượt chạy \`${run._id}\` · lần ${run.attempt ?? 1}. Cần người review và merge; AI không merge và không đánh dấu task xong.`,
  ].filter((l) => l !== null).join("\n").replace(/\n{3,}/g, "\n\n");
}

/** Mở PR cho nhánh của lượt chạy, hoặc bình luận vào PR đang mở của nhánh đó (lượt chạy tiếp). */
export async function openOrUpdatePr(run: any, taskUrl: string | null): Promise<{ number: number; url: string; headSha: string | null; created: boolean }> {
  const { owner, repo } = split(run.repo.full_name);
  const { token } = await installationToken(run.repo.installation_id);
  const open = await gh<any[]>(`/repos/${owner}/${repo}/pulls?state=open&head=${encodeURIComponent(`${owner}:${run.branch}`)}`, { token });
  if (open.length) {
    const pr = open[0];
    const tests = fmtTests(run.result?.tests);
    await gh(`/repos/${owner}/${repo}/issues/${pr.number}/comments`, { token, method: "POST", body: {
      body: `🤖 **ForgeAI Agent đã cập nhật PR** (lượt chạy \`${run._id}\`)\n\n${String(run.result?.summary ?? "").trim()}\n\n**Kiểm thử:** ${tests}`.slice(0, 60000),
    } });
    return { number: pr.number, url: pr.html_url, headSha: pr.head?.sha ?? null, created: false };
  }
  const title = `${run.task?.key ? `${run.task.key}: ` : ""}${run.task?.title ?? "Thay đổi do AI"}`.slice(0, 250);
  const pr = await gh<any>(`/repos/${owner}/${repo}/pulls`, { token, method: "POST", body: {
    title, head: run.branch, base: run.repo.base_branch, body: prBody(run, taskUrl).slice(0, 60000), maintainer_can_modify: true,
  } });
  return { number: pr.number, url: pr.html_url, headSha: pr.head?.sha ?? null, created: true };
}

/** Bình luận theo dòng của một review (để agent sửa đúng chỗ). */
export async function reviewComments(run: any, prNumber: number, reviewId: number): Promise<Array<{ path: string; line: number | null; body: string }>> {
  const { owner, repo } = split(run.repo.full_name);
  const { token } = await installationToken(run.repo.installation_id);
  const rows = await gh<any[]>(`/repos/${owner}/${repo}/pulls/${prNumber}/reviews/${reviewId}/comments?per_page=100`, { token });
  return rows.map((c) => ({ path: c.path, line: c.line ?? c.original_line ?? null, body: String(c.body ?? "") }));
}
