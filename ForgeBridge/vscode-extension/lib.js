// Pure helpers (no vscode API) so they can be unit-tested with node.
const STATUS_LABEL = { TO_DO: 'Cần làm', IN_PROGRESS: 'Đang làm', CODE_REVIEW: 'Review', TESTING: 'Kiểm thử', DONE: 'Hoàn thành' };

function slug(title) {
  return String(title).normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
}

/** feature/SHOP-12-dang-nhap */
function branchName(task) {
  const type = task.type === 'BUG' ? 'fix' : 'feature';
  return `${type}/${task.key}-${slug(task.title)}`.replace(/-$/, '');
}

function specMarkdown(task) {
  const out = [`# ${task.key}: ${task.title}`,
    `**Trạng thái:** ${STATUS_LABEL[task.status] || task.status} · **Ưu tiên:** ${task.priority} · **Dự án:** ${task.project}` +
      (task.epic ? ` · **Epic:** ${task.epic.title}` : '') + (task.assignee ? ` · **Người làm:** ${task.assignee}` : '')];
  if (task.specRemoved) out.push('> ⚠️ Use case này đã bị xoá khỏi đặc tả SmartSpec. Hãy xác nhận với PO trước khi làm tiếp.');
  if (task.description) out.push(task.description);
  if (task.acceptanceCriteria) out.push('## Tiêu chí chấp nhận\n' + task.acceptanceCriteria);
  const uc = task.spec;
  if (uc) {
    out.push(`## Đặc tả SmartSpec: ${uc.name}`);
    if (uc.main_flow && uc.main_flow.length) out.push('**Luồng chính**\n' + uc.main_flow.map((s, i) => `${s.step || i + 1}. ${s.actor || ''}: ${s.action || ''}${s.expected_result ? ' → ' + s.expected_result : ''}`).join('\n'));
    if (uc.alternative_flows && uc.alternative_flows.length) out.push('**Luồng thay thế**\n' + uc.alternative_flows.map((a) => `- (bước ${a.at_step}) ${a.condition} → ${a.system_response}`).join('\n'));
    if (uc.exceptions && uc.exceptions.length) out.push('**Ngoại lệ**\n' + uc.exceptions.map((e) => `- (bước ${e.at_step}) ${e.type}: ${e.description} → ${e.system_response}`).join('\n'));
    if (uc.rules && uc.rules.length) out.push('**Quy tắc**\n' + uc.rules.map((r) => `- ${r.id || ''} ${r.description}`).join('\n'));
  }
  return out.join('\n\n');
}

/** Task keys mentioned in text such as a branch name or commit message. */
function keysIn(text) {
  return [...new Set((String(text).match(/\b[A-Z][A-Z0-9]{1,9}-\d+\b/g) || []))];
}


/**
 * Brief cho AI: task + đặc tả SmartSpec + tài liệu thiết kế (mỗi tài liệu cắt ở `maxChars`) + quy ước làm việc.
 * Ghi ra .forge/tasks/<KEY>.md trong repo để Claude Code đọc.
 */
function taskBrief(task, designDocs = [], branch = '', maxChars = 12000) {
  const out = [specMarkdown(task)];
  const docs = designDocs.filter((d) => d && d.content);
  if (docs.length) {
    out.push('## Tài liệu thiết kế');
    for (const d of docs) {
      const body = d.content.length > maxChars ? d.content.slice(0, maxChars) + '\n\n_(đã cắt bớt)_' : d.content;
      out.push(`### ${d.title}${d.scope === 'use-case' ? ' (của use case này)' : ' (toàn dự án)'}\n\n${body}`);
    }
  }
  out.push([
    '## Cách làm',
    `- Làm trên branch \`${branch || branchName(task)}\`; commit nhỏ, message có mã ${task.key} (ví dụ "${task.key}: …").`,
    '- Bám đúng luồng chính, luồng thay thế, ngoại lệ và quy tắc ở trên; chỗ nào đặc tả mơ hồ thì hỏi lại thay vì đoán.',
    '- Viết hoặc cập nhật test cho phần vừa làm và chạy test trước khi báo xong.',
    '- Không sửa file trong .forge/ và không commit thư mục này.',
    '- Xong thì tóm tắt: đã đổi gì, cách kiểm thử, việc còn lại. Người làm sẽ chạy "Forge: Nộp kết quả" để chuyển task sang Review.',
  ].join('\n'));
  return out.join('\n\n');
}

/** Đề bài một dòng cho Claude Code, trỏ vào file brief. */
function aiPrompt(task, briefPath) {
  return `Thực hiện task ${task.key} "${task.title}". Đọc kỹ ${briefPath} (đặc tả, thiết kế và quy ước) rồi lên kế hoạch ngắn, viết code và test theo đúng đặc tả.`;
}

/** Bọc một chuỗi thành một tham số shell POSIX an toàn. */
function shellQuote(s) {
  return `'${String(s).replace(/'/g, `'\\''`)}'`;
}

/** Bình luận nộp kết quả: danh sách commit (mới nhất trước) + branch. */
function submitComment(branch, commits, note = '') {
  const lines = [`Đã nộp kết quả trên branch \`${branch}\` (${commits.length} commit):`, ...commits.slice(0, 30).map((c) => `- ${c}`)];
  if (commits.length > 30) lines.push(`- … và ${commits.length - 30} commit khác`);
  if (note) lines.push('', note);
  return lines.join('\n');
}

module.exports = { STATUS_LABEL, slug, branchName, specMarkdown, keysIn, taskBrief, aiPrompt, shellQuote, submitComment };
