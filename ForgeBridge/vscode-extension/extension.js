const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { STATUS_LABEL, branchName, specMarkdown, keysIn, taskBrief, aiPrompt, shellQuote, submitComment } = require('./lib');

const TOKEN_KEY = 'forge.workhubToken';
let secrets;
let timer;

const cfg = () => vscode.workspace.getConfiguration('forge');
const bridge = () => String(cfg().get('bridgeUrl')).replace(/\/$/, '');

async function http(url, opts = {}) {
  const res = await fetch(url, opts);
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!res.ok) throw new Error((data && (data.message || data.detail || data.title)) || `HTTP ${res.status}`);
  return data;
}

async function ide(method, path, body) {
  const token = await secrets.get(TOKEN_KEY);
  if (!token) throw new Error('Chưa đăng nhập Forge');
  return http(bridge() + '/ide' + path, {
    method,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}


function repoRoot() {
  const f = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
  if (!f) throw new Error('Hãy mở thư mục repo của dự án trong VS Code trước');
  return f.uri.fsPath;
}

/** Chạy git trong repo, trả stdout (đã trim). */
function git(args, cwd = repoRoot()) {
  return new Promise((resolve, reject) => execFile('git', args, { cwd, maxBuffer: 4 * 1024 * 1024 }, (err, out, errOut) =>
    err ? reject(new Error((errOut || err.message).trim())) : resolve(String(out).trim())));
}

/** Không để thư mục .forge/ (brief cho AI) lọt vào commit: thêm vào .git/info/exclude của repo. */
function excludeForgeDir(root) {
  const file = path.join(root, '.git', 'info', 'exclude');
  try {
    const cur = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    if (!/^\.forge\/$/m.test(cur)) fs.appendFileSync(file, (cur && !cur.endsWith('\n') ? '\n' : '') + '.forge/\n');
  } catch { /* không phải repo git: bỏ qua */ }
}

/** Sang branch của task: tạo mới nếu chưa có, nếu đang ở branch có mã task thì giữ nguyên. */
async function ensureTaskBranch(detail) {
  const current = await git(['rev-parse', '--abbrev-ref', 'HEAD']).catch(() => '');
  if (keysIn(current).includes(detail.key)) return current;
  const name = branchName(detail);
  const exists = await git(['rev-parse', '--verify', '--quiet', 'refs/heads/' + name]).then(() => true, () => false);
  await git(exists ? ['checkout', name] : ['checkout', '-b', name]);
  return name;
}

class TaskProvider {
  constructor() { this._emitter = new vscode.EventEmitter(); this.onDidChangeTreeData = this._emitter.event; this.tasks = []; }
  refresh() { this._emitter.fire(); }
  async load() {
    const logged = !!(await secrets.get(TOKEN_KEY));
    await vscode.commands.executeCommand('setContext', 'forge.loggedIn', logged);
    if (!logged) { this.tasks = []; return; }
    try { this.tasks = await ide('GET', '/tasks'); } catch (e) { vscode.window.showWarningMessage('Forge: ' + e.message); }
  }
  getTreeItem(t) {
    const item = new vscode.TreeItem(`${t.key}  ${t.title}`, vscode.TreeItemCollapsibleState.None);
    item.description = (t.blocked ? '⛔ ' : '') + (STATUS_LABEL[t.status] || t.status);
    item.tooltip = `${t.project}${t.sprint ? ' · ' + t.sprint : ''}${t.specLinked ? ' · có đặc tả SmartSpec' : ''}`;
    item.iconPath = new vscode.ThemeIcon(t.status === 'IN_PROGRESS' ? 'play-circle' : t.status === 'TESTING' || t.status === 'CODE_REVIEW' ? 'eye' : 'circle-outline');
    item.contextValue = 'task';
    item.command = { command: 'forge.openTask', title: 'Xem task', arguments: [t] };
    return item;
  }
  async getChildren() { await this.load(); return this.tasks; }
}

async function pickTask(arg) {
  if (arg && arg.key) return arg;
  const key = await vscode.window.showInputBox({ prompt: 'Mã task (ví dụ SHOP-12)', value: guessKeyFromBranch() });
  return key ? { key: key.trim().toUpperCase() } : undefined;
}

function guessKeyFromBranch() {
  try {
    const git = vscode.extensions.getExtension('vscode.git');
    const repo = git && git.exports.getAPI(1).repositories[0];
    const name = repo && repo.state.HEAD && repo.state.HEAD.name;
    return name ? keysIn(name)[0] : undefined;
  } catch { return undefined; }
}

function activate(context) {
  secrets = context.secrets;
  const provider = new TaskProvider();
  context.subscriptions.push(vscode.window.registerTreeDataProvider('forge.tasks', provider));

  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 50);
  status.command = 'forge.refresh';
  context.subscriptions.push(status);
  const updateStatus = () => {
    const key = guessKeyFromBranch();
    if (key) { status.text = `$(checklist) ${key}`; status.tooltip = 'Forge: task của branch hiện tại'; status.show(); } else status.hide();
  };
  updateStatus();

  const reg = (id, fn) => context.subscriptions.push(vscode.commands.registerCommand(id, async (...a) => {
    try { await fn(...a); } catch (e) { vscode.window.showErrorMessage('Forge: ' + e.message); }
  }));

  reg('forge.login', async () => {
    const email = await vscode.window.showInputBox({ prompt: 'Email WorkHub' });
    if (!email) return;
    const password = await vscode.window.showInputBox({ prompt: 'Mật khẩu WorkHub', password: true });
    if (!password) return;
    const r = await http(String(cfg().get('workhubUrl')).replace(/\/$/, '') + '/api/integrations/connect', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, tokenName: 'VS Code' }),
    });
    await secrets.store(TOKEN_KEY, r.token); // chỉ lưu token tích hợp, không lưu mật khẩu
    vscode.window.showInformationMessage(`Forge: đã đăng nhập ${r.user.fullName || r.user.email}`);
    provider.refresh();
  });
  reg('forge.logout', async () => { await secrets.delete(TOKEN_KEY); provider.refresh(); });
  reg('forge.refresh', async () => { provider.refresh(); updateStatus(); });

  reg('forge.openTask', async (arg) => {
    const t = await pickTask(arg);
    if (!t) return;
    const detail = await ide('GET', '/issues/' + encodeURIComponent(t.key));
    const doc = await vscode.workspace.openTextDocument({ language: 'markdown', content: specMarkdown(detail) });
    await vscode.commands.executeCommand('markdown.showPreviewToSide', doc.uri).then(undefined, () => vscode.window.showTextDocument(doc, { preview: true }));
  });

  reg('forge.openDesign', async (arg) => {
    const t = await pickTask(arg);
    if (!t) return;
    const { documents } = await ide('GET', '/issues/' + encodeURIComponent(t.key) + '/design');
    if (!documents.length) { vscode.window.showInformationMessage(`Forge: ${t.key} chưa có tài liệu thiết kế từ SmartSpec.`); return; }
    const pick = documents.length === 1 ? documents[0] : (await vscode.window.showQuickPick(documents.map((d) => ({ label: d.title, description: d.scope === 'use-case' ? 'của use case này' : 'toàn dự án', d })), { placeHolder: 'Chọn tài liệu thiết kế' }) || {}).d;
    if (!pick) return;
    const doc = await vscode.workspace.openTextDocument({ language: 'markdown', content: pick.content });
    await vscode.window.showTextDocument(doc, { preview: true });
    vscode.window.showInformationMessage('Sơ đồ Mermaid hiển thị khi cài thêm extension "Markdown Preview Mermaid Support", hoặc mở trong WorkHub.', 'Mở trong WorkHub').then((c) => { if (c) vscode.env.openExternal(vscode.Uri.parse(pick.url)); });
  });

  reg('forge.setStatus', async (arg) => {
    const t = await pickTask(arg);
    if (!t) return;
    const pick = await vscode.window.showQuickPick(Object.entries(STATUS_LABEL).map(([value, label]) => ({ label, value })), { placeHolder: `Trạng thái mới cho ${t.key}` });
    if (!pick) return;
    await ide('PUT', `/issues/${encodeURIComponent(t.key)}/status`, { status: pick.value });
    provider.refresh();
  });

  reg('forge.startTask', async (arg) => {
    const t = await pickTask(arg);
    if (!t) return;
    const detail = await ide('GET', '/issues/' + encodeURIComponent(t.key));
    const name = branchName(detail);
    const term = vscode.window.createTerminal({ name: 'Forge' });
    term.show();
    term.sendText(`git checkout -b ${name}`);
    if (detail.status === 'TO_DO') await ide('PUT', `/issues/${encodeURIComponent(t.key)}/status`, { status: 'IN_PROGRESS' });
    provider.refresh();
    updateStatus();
  });

  reg('forge.aiTask', async (arg) => {
    const t = await pickTask(arg);
    if (!t) return;
    const root = repoRoot();
    const key = encodeURIComponent(t.key);
    const [detail, design] = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: `Forge: chuẩn bị ${t.key} cho AI…` },
      () => Promise.all([ide('GET', '/issues/' + key), ide('GET', '/issues/' + key + '/design').catch(() => ({ documents: [] }))]),
    );
    if (detail.specRemoved) {
      const go = await vscode.window.showWarningMessage(`${t.key}: use case đã bị xoá khỏi đặc tả. Vẫn giao cho AI?`, { modal: true }, 'Vẫn giao');
      if (go !== 'Vẫn giao') return;
    }
    const branch = await ensureTaskBranch(detail);
    excludeForgeDir(root);
    const rel = path.posix.join('.forge', 'tasks', `${detail.key}.md`);
    fs.mkdirSync(path.join(root, '.forge', 'tasks'), { recursive: true });
    fs.writeFileSync(path.join(root, rel), taskBrief(detail, design.documents || [], branch, Number(cfg().get('aiDesignMaxChars')) || 12000));
    if (detail.status === 'TO_DO') await ide('PUT', `/issues/${key}/status`, { status: 'IN_PROGRESS' });
    await ide('POST', `/issues/${key}/comments`, { body: `Đã giao cho AI (Claude Code) trên máy người làm, branch \`${branch}\`.` }).catch(() => {});

    const term = vscode.window.createTerminal({ name: `Forge AI · ${detail.key}`, cwd: root });
    term.show();
    term.sendText(`${cfg().get('aiCommand') || 'claude'} ${shellQuote(aiPrompt(detail, rel))}`);
    vscode.window.showInformationMessage(`Forge: Claude Code đang làm ${detail.key} trên branch ${branch}. Xong thì chạy "Forge: Nộp kết quả".`, 'Xem brief')
      .then((c) => { if (c) vscode.window.showTextDocument(vscode.Uri.file(path.join(root, rel)), { preview: true }); });
    provider.refresh();
    updateStatus();
  });

  reg('forge.submitTask', async (arg) => {
    const t = arg && arg.key ? arg : await pickTask();
    if (!t) return;
    const branch = await git(['rev-parse', '--abbrev-ref', 'HEAD']);
    if (!keysIn(branch).includes(t.key)) throw new Error(`Branch hiện tại (${branch}) không phải branch của ${t.key}`);
    if (await git(['status', '--porcelain', '--untracked-files=no'])) {
      throw new Error('Còn thay đổi chưa commit. Hãy commit (hoặc bỏ) trước khi nộp.');
    }
    const base = String(cfg().get('baseBranch') || 'main');
    const range = await git(['rev-parse', '--verify', '--quiet', base]).then(() => `${base}..HEAD`, () => 'HEAD~20..HEAD');
    const commits = (await git(['log', '--format=%h %s', range]).catch(() => '')).split('\n').filter(Boolean);
    if (!commits.length) throw new Error(`Branch ${branch} chưa có commit nào so với ${base}`);
    const note = await vscode.window.showInputBox({ prompt: `Ghi chú khi nộp ${t.key} (không bắt buộc): cách kiểm thử, việc còn lại…` });
    if (note === undefined) return;
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Forge: đẩy ${branch}…` },
      () => git(['push', '-u', 'origin', branch]));
    const key = encodeURIComponent(t.key);
    await ide('POST', `/issues/${key}/comments`, { body: submitComment(branch, commits, note) });
    await ide('PUT', `/issues/${key}/status`, { status: 'CODE_REVIEW' });
    vscode.window.showInformationMessage(`Forge: đã nộp ${t.key} (${commits.length} commit), task chuyển sang Review. Hãy mở pull request cho branch ${branch}.`);
    provider.refresh();
  });

  reg('forge.openInWorkHub', async (arg) => {
    const t = await pickTask(arg);
    if (t && t.url) vscode.env.openExternal(vscode.Uri.parse(t.url));
  });

  reg('forge.comment', async (arg) => {
    const t = await pickTask(arg);
    if (!t) return;
    const body = await vscode.window.showInputBox({ prompt: `Bình luận vào ${t.key}` });
    if (body) await ide('POST', `/issues/${encodeURIComponent(t.key)}/comments`, { body });
  });

  const every = Number(cfg().get('refreshSeconds')) || 0;
  if (every > 0) { timer = setInterval(() => { provider.refresh(); updateStatus(); }, every * 1000); context.subscriptions.push({ dispose: () => clearInterval(timer) }); }
}

function deactivate() { if (timer) clearInterval(timer); }

module.exports = { activate, deactivate };
