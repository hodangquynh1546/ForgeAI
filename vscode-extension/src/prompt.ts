import type { RunContext } from "./core";

/**
 * Prompt cho agent từ ngữ cảnh lượt chạy (hàm thuần, có test). Agent nhận: task + tiêu chí chấp nhận, đặc tả use case
 * hiện hành, việc con, yêu cầu thêm, góp ý review (chạy tiếp) và câu trả lời cho câu hỏi trước (NEEDS_INFO).
 */
export const QUESTION_MARK = "CẦN THÔNG TIN:";

export const SYSTEM_APPEND = [
  "Bạn là AI coding agent của ForgeAI, làm một task cụ thể trong một git worktree riêng của kho mã.",
  "Quy tắc:",
  "- Trước khi sửa: đọc README/CLAUDE.md/CONTRIBUTING.md (nếu có) và code liên quan; theo đúng quy ước sẵn có của kho.",
  "- Chỉ làm đúng phạm vi task; không sửa file không liên quan, không đổi cấu hình CI/bí mật.",
  "- Viết hoặc cập nhật test cho thay đổi; chạy test liên quan và sửa tới khi đạt.",
  "- Không push, không tạo PR, không merge: ForgeAI làm việc đó sau khi bạn xong. Có thể commit cục bộ.",
  "- Không bao giờ đánh dấu task là xong.",
  `- Nếu thiếu thông tin quan trọng không thể tự suy ra từ code/đặc tả: dừng lại, KHÔNG đoán; câu cuối cùng viết đúng một dòng "${QUESTION_MARK} <câu hỏi>".`,
  "- Kết thúc bằng tóm tắt ngắn bằng tiếng Việt: đã đổi gì, ở đâu, đã kiểm thử thế nào, còn rủi ro gì.",
].join("\n");

const section = (title: string, body: string | null | undefined) => (body && body.trim() ? `## ${title}\n${body.trim()}` : "");

export function buildPrompt(ctx: RunContext): string {
  const t = ctx.run.task;
  const parts = [
    `# Task ${t.key ?? ""}: ${t.title}`.trim(),
    section("Mô tả", t.description),
    section("Tiêu chí chấp nhận", t.acceptance_criteria),
    section("Việc con", t.subtasks?.length ? t.subtasks.map((s) => `- ${s}`).join("\n") : ""),
    ctx.usecase ? section(`Đặc tả use case "${ctx.usecase.name}" (phiên bản ${ctx.usecase.version ?? "?"})`, ctx.usecase.text) : "",
    ctx.testcases?.length
      ? section("Test case trong đặc tả (viết test tự động cho các test case này; ĐẶT MÃ vào tên test, ví dụ it(\"TC-3F2A9C …\"), để CI nối kết quả về đặc tả)", ctx.testcases.map((t) => `- ${t.code}: ${t.title}`).join("\n"))
      : "",
    section("Yêu cầu thêm của người giao", ctx.run.instructions),
    ctx.review.length
      ? section(`Góp ý review trên PR${ctx.run.pr?.number ? ` #${ctx.run.pr.number}` : ""} (sửa theo các góp ý này, trên cùng nhánh)`, ctx.review.map((r) => `- ${r.author}: ${r.body}`).join("\n"))
      : "",
    ctx.answers.length ? section("Trả lời cho câu hỏi trước của bạn", ctx.answers.map((a) => `- ${a}`).join("\n")) : "",
    `## Kho\n${ctx.run.repo.full_name}, nhánh làm việc \`${ctx.run.branch}\` (tạo từ \`${ctx.run.repo.base_branch}\`).`,
  ];
  return parts.filter(Boolean).join("\n\n");
}

/** Câu hỏi agent để lại (dòng cuối bắt đầu bằng QUESTION_MARK), hoặc null. */
export function extractQuestion(text: string): string | null {
  const lines = String(text ?? "").trim().split("\n").map((l) => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= Math.max(0, lines.length - 3); i--) {
    const l = lines[i].replace(/^[*_>\-\s]+/, "");
    if (l.toUpperCase().startsWith(QUESTION_MARK.toUpperCase())) return l.slice(QUESTION_MARK.length).trim() || null;
  }
  return null;
}

export const commitMessage = (ctx: RunContext) => `${ctx.run.task.key ?? "task"}: ${ctx.run.task.title}`.slice(0, 72) + "\n\nTạo bởi ForgeAI Agent (lượt chạy " + ctx.run.id + ")";
