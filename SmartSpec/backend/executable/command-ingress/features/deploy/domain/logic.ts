import crypto from "crypto";

/**
 * Cổng 5 – phát hành, deploy thử, lỗi từ bản deploy: phần tính toán thuần (có test), không đụng CSDL/mạng.
 */

// ---------- phiên bản ----------

/** "1.4.2" → [1,4,2]; không hợp lệ → null. Chấp nhận tiền tố "v". */
export function parseSemver(v: string | null | undefined): [number, number, number] | null {
  const m = /^v?(\d+)\.(\d+)(?:\.(\d+))?$/.exec(String(v ?? "").trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)] : null;
}

/** Phiên bản kế tiếp sau các bản đã có: tăng minor (mỗi sprint một bản), bản đầu là 0.1.0. */
export function nextVersion(existing: string[], bump: "major" | "minor" | "patch" = "minor"): string {
  const all = existing.map(parseSemver).filter((x): x is [number, number, number] => !!x)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const last = all[all.length - 1];
  if (!last) return bump === "major" ? "1.0.0" : bump === "patch" ? "0.0.1" : "0.1.0";
  if (bump === "major") return `${last[0] + 1}.0.0`;
  if (bump === "patch") return `${last[0]}.${last[1]}.${last[2] + 1}`;
  return `${last[0]}.${last[1] + 1}.0`;
}

// ---------- ghi chú phát hành ----------

export interface NoteIssue { id: string; key: string | null; title: string; type: string | null; usecaseId: string | null }

const SECTION: Array<[string, (t: string) => boolean]> = [
  ["Tính năng mới", (t) => t === "USER_STORY" || t === "EPIC"],
  ["Sửa lỗi", (t) => t === "BUG"],
  ["Cải tiến và việc kỹ thuật", () => true],
];

/**
 * Ghi chú phát hành dạng Markdown, tất định: theo nhóm (tính năng/sửa lỗi/khác), rồi danh sách use case được đáp ứng.
 * Việc con (SUBTASK) không liệt kê riêng.
 */
export function releaseNotes(input: {
  version: string; sprintName?: string | null; specVersion?: string | null; issues: NoteIssue[]; usecaseNames?: Record<string, string>;
}): string {
  const issues = input.issues.filter((i) => i.type !== "SUBTASK")
    .slice().sort((a, b) => String(a.key ?? "").localeCompare(String(b.key ?? ""), undefined, { numeric: true }));
  const lines: string[] = [`# Phiên bản ${input.version}`, ""];
  const meta = [input.sprintName ? `Sprint: ${input.sprintName}` : null, input.specVersion ? `Đặc tả: phiên bản ${input.specVersion}` : null, `${issues.length} việc đã xong`].filter(Boolean);
  lines.push(meta.join(" · "), "");
  const used = new Set<string>();
  for (const [title, match] of SECTION) {
    const rows = issues.filter((i) => !used.has(i.id) && match(String(i.type ?? "")));
    if (!rows.length) continue;
    rows.forEach((r) => used.add(r.id));
    lines.push(`## ${title}`, "", ...rows.map((r) => `- ${r.key ? `**${r.key}** ` : ""}${r.title}`), "");
  }
  const ucs = Array.from(new Set(issues.map((i) => i.usecaseId).filter((x): x is string => !!x)))
    .map((id) => input.usecaseNames?.[id] ?? null).filter((x): x is string => !!x).sort((a, b) => a.localeCompare(b));
  if (ucs.length) lines.push("## Use case đáp ứng", "", ...ucs.map((n) => `- ${n}`), "");
  if (!issues.length) lines.push("_Chưa có việc nào hoàn thành trong sprint này._", "");
  return lines.join("\n").trimEnd() + "\n";
}

// ---------- lỗi từ bản deploy ----------

export interface IncomingError {
  message?: unknown; type?: unknown; stack?: unknown; environment?: unknown; release?: unknown; url?: unknown; userAgent?: unknown;
}
export interface CleanError { message: string; type: string | null; stack: string | null; environment: string | null; release: string | null; url: string | null; userAgent: string | null }

const str = (v: unknown, max: number): string | null => {
  const s = typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim();
  return s ? s.slice(0, max) : null;
};

/** Kiểm tra + cắt độ dài dữ liệu do client gửi; thiếu message → null (bỏ qua). */
export function cleanError(e: IncomingError): CleanError | null {
  const message = str(e?.message, 1000);
  if (!message) return null;
  return {
    message, type: str(e.type, 100), stack: str(e.stack, 8000), environment: str(e.environment, 50),
    release: str(e.release, 50), url: str(e.url, 500), userAgent: str(e.userAgent, 300),
  };
}

/** Thông điệp chuẩn hoá để gom lỗi giống nhau: bỏ số, id, chuỗi trong nháy, địa chỉ. */
export function normalizeMessage(message: string): string {
  return message
    .replace(/https?:\/\/\S+/g, "<url>")
    .replace(/(["'`]).*?\1/g, "<str>")
    .replace(/\b[0-9a-f]{8,}\b/gi, "<id>")
    .replace(/\d+/g, "<n>")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Khung stack đầu tiên có ích (bỏ dòng thông điệp, bỏ số dòng/cột và chuỗi băm trong tên file bundle). */
export function topFrame(stack: string | null): string {
  if (!stack) return "";
  const frame = stack.split("\n").map((l) => l.trim()).find((l) => /^at\s|@/.test(l)) ?? "";
  return frame.replace(/:\d+(:\d+)?\)?$/, "").replace(/[-.][0-9a-f]{6,}(?=\.\w+)/gi, "").replace(/\?.*$/, "");
}

export function fingerprint(e: Pick<CleanError, "message" | "type" | "stack">): string {
  return crypto.createHash("sha1").update(`${e.type ?? ""}|${normalizeMessage(e.message)}|${topFrame(e.stack)}`).digest("hex").slice(0, 20);
}

/** Mô tả Bug sinh từ một nhóm lỗi. */
export function errorBugDescription(g: { message: string; type?: string | null; stack?: string | null; environment?: string | null; release?: string | null; count: number; first_seen: Date | string; last_seen: Date | string; samples?: Array<{ url?: string | null }> }): string {
  const urls = Array.from(new Set((g.samples ?? []).map((s) => s.url).filter(Boolean))).slice(0, 3);
  return [
    "Lỗi do bản đã deploy gửi về ForgeAI.",
    "",
    `- Lỗi: \`${g.type ? `${g.type}: ` : ""}${g.message}\``,
    `- Số lần: ${g.count} (lần đầu ${new Date(g.first_seen).toISOString()}, gần nhất ${new Date(g.last_seen).toISOString()})`,
    g.environment ? `- Môi trường: ${g.environment}` : null,
    g.release ? `- Phiên bản: ${g.release}` : null,
    urls.length ? `- Trang: ${urls.join(", ")}` : null,
    g.stack ? `\n\`\`\`\n${g.stack.slice(0, 4000)}\n\`\`\`` : null,
  ].filter((l) => l !== null).join("\n");
}

// ---------- deploy qua GitHub Actions ----------

/** Lần chạy workflow deploy mang id lượt deploy trong tiêu đề (`run-name: forgeai-deploy <id>`). */
export function deploymentIdFromRun(run: { display_title?: string | null; name?: string | null } | null | undefined): string | null {
  const m = /forgeai-deploy\s+([a-f\d]{24})/i.exec(`${run?.display_title ?? ""} ${run?.name ?? ""}`);
  return m ? m[1].toLowerCase() : null;
}

/** workflow_run (action + status + conclusion) → trạng thái lượt deploy. */
export function statusFromRun(action: string, run: { status?: string | null; conclusion?: string | null }): "QUEUED" | "IN_PROGRESS" | "SUCCESS" | "FAILURE" | "CANCELLED" {
  if (action !== "completed" && run.status !== "completed") return run.status === "in_progress" ? "IN_PROGRESS" : "QUEUED";
  if (run.conclusion === "success") return "SUCCESS";
  if (run.conclusion === "cancelled" || run.conclusion === "skipped") return "CANCELLED";
  return "FAILURE";
}

/** Workflow mẫu đặt vào kho của dự án (`.github/workflows/forgeai-deploy.yml`). */
export function workflowTemplate(coreUrl: string): string {
  return `# ForgeAI: deploy thử theo yêu cầu từ ForgeAI (Công việc → Phát hành → Deploy).
# Cần: GitHub App ForgeAI có quyền "Actions: Read and write"; secret FORGEAI_KEY = khoá dự án (tab Lỗi bản deploy).
name: ForgeAI deploy
run-name: forgeai-deploy \${{ inputs.deployment_id }}
on:
  workflow_dispatch:
    inputs:
      environment: { description: "Môi trường", required: true, default: preview }
      release: { description: "Phiên bản", required: false }
      deployment_id: { description: "Mã lượt deploy của ForgeAI", required: true }
jobs:
  deploy:
    runs-on: ubuntu-latest
    environment: \${{ inputs.environment }}
    steps:
      - uses: actions/checkout@v4
      # TODO: thay bằng bước build + deploy thật của dự án (Vercel, Fly, Render, server riêng…)
      - name: Build
        run: echo "build \${{ inputs.release }}"
      - name: Deploy
        id: deploy
        run: echo "url=https://\${{ inputs.environment }}.example.com" >> "$GITHUB_OUTPUT"
      # báo địa chỉ bản đã deploy về ForgeAI (trạng thái thành công/thất bại ForgeAI tự đọc từ GitHub)
      - name: Báo ForgeAI
        if: always()
        run: |
          curl -fsS -X POST "${coreUrl.replace(/\/$/, "")}/api/deploy/ingest/deployments/\${{ inputs.deployment_id }}" \\
            -H "X-ForgeAI-Key: \${{ secrets.FORGEAI_KEY }}" -H "Content-Type: application/json" \\
            -d '{"url":"\${{ steps.deploy.outputs.url }}","sha":"\${{ github.sha }}"}' || true
`;
}
