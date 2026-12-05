import { execFile } from "child_process";
import * as fs from "fs";
import * as path from "path";

/**
 * Git cho lượt chạy: agent làm trong một **worktree riêng** (không đụng thư mục làm việc của lập trình viên), tạo từ
 * `origin/<nhánh gốc>` hoặc từ nhánh của lượt trước (chạy tiếp từ review).
 */
/** Không bao giờ để git hỏi mật khẩu/tài khoản (treo lượt chạy): thiếu quyền thì lỗi ngay. */
export function git(cwd: string, args: string[], timeoutMs = 120_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile("git", args, { cwd, timeout: timeoutMs, maxBuffer: 20 * 1024 * 1024, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" } }, (err, stdout, stderr) => {
      if (err) reject(new Error(`git ${args[0]}: ${(stderr || err.message).trim()}`));
      else resolve(stdout.trim());
    });
  });
}

/** `owner/name` từ URL remote (https, ssh, git@). */
export function parseRemote(url: string): string | null {
  const m = String(url ?? "").trim().match(/github\.com[:/]+([^/]+)\/([^/]+?)(?:\.git)?\/?$/i);
  return m ? `${m[1]}/${m[2]}`.toLowerCase() : null;
}

/** Remote nào của thư mục trỏ tới kho của lượt chạy (thường là origin). */
export async function remoteFor(root: string, fullName: string): Promise<string | null> {
  const out = await git(root, ["remote", "-v"]).catch(() => "");
  for (const line of out.split("\n")) {
    const [name, url] = line.split(/\s+/);
    if (name && parseRemote(url) === fullName.toLowerCase()) return name;
  }
  return null;
}

export function worktreePath(root: string, runId: string): string {
  return path.join(path.dirname(root), ".forgeai-worktrees", `${path.basename(root)}-${runId.slice(-8)}`);
}

/**
 * Tạo worktree cho nhánh của lượt chạy. Nhánh đã có trên remote (chạy tiếp) → lấy nhánh đó; chưa có → tạo từ nhánh gốc.
 */
export async function prepareWorktree(root: string, remote: string, base: string, branch: string, runId: string): Promise<string> {
  const dir = worktreePath(root, runId);
  if (fs.existsSync(dir)) {
    // cùng lượt chạy quay lại (sau khi người dùng trả lời câu hỏi): giữ nguyên phần agent đã làm
    const head = await git(dir, ["rev-parse", "--abbrev-ref", "HEAD"]).catch(() => "");
    if (head === branch) return dir;
    await git(root, ["worktree", "remove", "--force", dir]).catch(() => fs.rmSync(dir, { recursive: true, force: true }));
  }
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  await git(root, ["fetch", remote, base], 300_000);
  const remoteBranch = await git(root, ["ls-remote", "--heads", remote, branch]).catch(() => "");
  if (remoteBranch) {
    await git(root, ["fetch", remote, `${branch}:refs/remotes/${remote}/${branch}`], 300_000);
    await git(root, ["worktree", "add", "-B", branch, dir, `${remote}/${branch}`]);
  } else {
    await git(root, ["worktree", "add", "-B", branch, dir, `${remote}/${base}`]);
  }
  return dir;
}

export async function removeWorktree(root: string, dir: string): Promise<void> {
  await git(root, ["worktree", "remove", "--force", dir]).catch(() => undefined);
}

/** Commit mọi thay đổi (nếu có); trả SHA và danh sách file đổi so với nhánh gốc. */
export async function commitAll(dir: string, message: string, author: { name: string; email: string }): Promise<{ sha: string | null; files: string[] }> {
  await git(dir, ["add", "-A"]);
  const staged = await git(dir, ["diff", "--cached", "--name-only"]);
  if (staged) {
    await git(dir, ["-c", `user.name=${author.name}`, "-c", `user.email=${author.email}`, "commit", "-m", message, "--no-verify"]);
  }
  const sha = await git(dir, ["rev-parse", "HEAD"]).catch(() => null);
  return { sha, files: staged ? staged.split("\n").filter(Boolean) : [] };
}

/** File đã đổi so với nhánh gốc (gồm cả commit agent tự tạo). */
export async function changedSince(dir: string, remote: string, base: string): Promise<string[]> {
  const out = await git(dir, ["diff", "--name-only", `${remote}/${base}...HEAD`]).catch(() => "");
  return out.split("\n").filter(Boolean);
}

/** Header Basic cho token cài đặt GitHub (không để token trong URL/remote). */
export const authHeader = (token: string) => `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}`;

/** Đẩy HEAD lên nhánh của lượt chạy bằng token thu hẹp do Lõi cấp; không bao giờ --force, không đẩy nhánh khác. */
export async function pushBranch(dir: string, pushUrl: string, branch: string, token: string): Promise<string> {
  if (!branch.startsWith("ai/")) throw new Error(`Không đẩy nhánh ngoài ai/*: ${branch}`);
  try {
    await git(dir, ["-c", `http.extraheader=${authHeader(token)}`, "push", pushUrl, `HEAD:refs/heads/${branch}`], 300_000);
  } catch (e) {
    throw new Error((e as Error).message.split(token).join("***"));
  }
  return git(dir, ["rev-parse", "HEAD"]);
}

/**
 * Diff của nhánh lượt chạy so với nhánh gốc, đọc trong kho đang mở (khung theo dõi → "Xem thay đổi"). Lấy nhánh từ
 * remote nếu máy chưa có (lượt chạy ở máy khác); chỉ nhận tên nhánh/tệp an toàn để không thành tham số git.
 */
export async function branchDiff(root: string, remote: string, base: string, branch: string, file?: string): Promise<string> {
  const safe = (s: string) => /^[A-Za-z0-9._/-]+$/.test(s) && !s.startsWith("-") && !s.includes("..");
  if (!safe(base) || !safe(branch) || (file && (file.startsWith("-") || file.includes("\0")))) throw new Error("Tên nhánh/tệp không hợp lệ");
  await git(root, ["fetch", remote, base], 300_000).catch(() => undefined);
  await git(root, ["fetch", remote, `${branch}:refs/remotes/${remote}/${branch}`], 300_000).catch(() => undefined);
  const head = (await git(root, ["rev-parse", "--verify", "--quiet", `refs/remotes/${remote}/${branch}`]).catch(() => ""))
    ? `${remote}/${branch}`
    : (await git(root, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`]).catch(() => "")) ? branch : null;
  if (!head) throw new Error(`Chưa có nhánh ${branch} (agent chưa đẩy nhánh lên)`);
  return git(root, ["diff", "--stat", "--patch", `${remote}/${base}...${head}`, ...(file ? ["--", file] : [])]);
}
