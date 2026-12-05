import * as path from "path";

/**
 * Sự kiện trực tiếp của agent cho khung theo dõi (như Claude Code): agent nghĩ gì, đọc/sửa file nào, chạy lệnh gì,
 * kèm diff của từng lần sửa. Chỉ sống trong VS Code của máy đang chạy (Lõi nhận bản tóm tắt qua `EventBuffer`).
 * Các hàm ở đây là hàm thuần (có test).
 */
export type DiffLine = { op: " " | "+" | "-"; text: string };

export type LiveEvent =
  | { kind: "session"; at: number; sessionId: string | null; model: string | null }
  | { kind: "text"; at: number; text: string }
  | { kind: "tool"; at: number; id: string; name: string; title: string; path: string | null; command: string | null; diff: DiffLine[] | null; truncated: boolean }
  | { kind: "tool_result"; at: number; id: string; error: boolean; text: string }
  | { kind: "denied"; at: number; tool: string; reason: string }
  | { kind: "log"; at: number; level: string; text: string }
  | { kind: "result"; at: number; ok: boolean; subtype: string; turns: number; costUsd: number };

const MAX_DIFF_LINES = 400;

/** Diff theo dòng (LCS); văn bản quá dài thì coi như thay cả khối. */
export function lineDiff(before: string, after: string): DiffLine[] {
  const a = before === "" ? [] : before.split("\n");
  const b = after === "" ? [] : after.split("\n");
  if (a.length * b.length > 250_000) return [...a.map((text) => ({ op: "-" as const, text })), ...b.map((text) => ({ op: "+" as const, text }))];
  const n = a.length, m = b.length;
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  const out: DiffLine[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push({ op: " ", text: a[i] }); i++; j++; }
    else if (lcs[i + 1][j] >= lcs[i][j + 1]) out.push({ op: "-", text: a[i++] });
    else out.push({ op: "+", text: b[j++] });
  }
  while (i < n) out.push({ op: "-", text: a[i++] });
  while (j < m) out.push({ op: "+", text: b[j++] });
  return out;
}

/** Bỏ bớt dòng không đổi ở xa chỗ sửa (giữ 3 dòng ngữ cảnh), như `diff -U3`. */
export function compactDiff(lines: DiffLine[], context = 3): DiffLine[] {
  const keep = new Array<boolean>(lines.length).fill(false);
  lines.forEach((l, i) => {
    if (l.op === " ") return;
    for (let k = Math.max(0, i - context); k <= Math.min(lines.length - 1, i + context); k++) keep[k] = true;
  });
  const out: DiffLine[] = [];
  let skipped = 0;
  lines.forEach((l, i) => {
    if (keep[i]) {
      if (skipped) { out.push({ op: " ", text: `⋯ ${skipped} dòng không đổi` }); skipped = 0; }
      out.push(l);
    } else skipped++;
  });
  return out;
}

const rel = (cwd: string | undefined, p: unknown): string | null => {
  if (typeof p !== "string" || !p) return null;
  if (!cwd || !path.isAbsolute(p)) return p;
  const r = path.relative(cwd, p);
  return r && !r.startsWith("..") ? r.split(path.sep).join("/") : p;
};

const TOOL_TITLES: Record<string, string> = {
  Read: "Đọc", Edit: "Sửa", MultiEdit: "Sửa", Write: "Tạo/ghi", NotebookEdit: "Sửa notebook", Bash: "Chạy lệnh",
  Glob: "Tìm file", Grep: "Tìm trong code", LS: "Xem thư mục", TodoWrite: "Kế hoạch",
};

/** Một khối `tool_use` của agent → sự kiện hiển thị (đường dẫn tương đối với worktree, diff đã rút gọn). */
export function toolEvent(block: any, cwd?: string, at = Date.now()): LiveEvent {
  const name = String(block?.name ?? "?");
  const input = block?.input ?? {};
  const file = rel(cwd, input.file_path ?? input.notebook_path ?? input.path);
  let diff: DiffLine[] | null = null;
  if (name === "Edit") diff = compactDiff(lineDiff(String(input.old_string ?? ""), String(input.new_string ?? "")));
  else if (name === "MultiEdit" && Array.isArray(input.edits)) diff = input.edits.flatMap((e: any, k: number) => [
    ...(k ? [{ op: " " as const, text: "⋯" }] : []), ...compactDiff(lineDiff(String(e?.old_string ?? ""), String(e?.new_string ?? ""))),
  ]);
  else if (name === "Write") diff = String(input.content ?? "").split("\n").map((text) => ({ op: "+" as const, text }));
  const truncated = !!diff && diff.length > MAX_DIFF_LINES;
  if (diff && truncated) diff = diff.slice(0, MAX_DIFF_LINES);
  if (diff) diff = diff.map((l) => ({ op: l.op, text: l.text.length > 400 ? `${l.text.slice(0, 400)}…` : l.text }));
  const command = name === "Bash" ? String(input.command ?? "").slice(0, 2000) : null;
  const what = name === "TodoWrite" && Array.isArray(input.todos)
    ? input.todos.map((t: any) => `${t.status === "completed" ? "✓" : t.status === "in_progress" ? "▸" : "○"} ${t.content ?? ""}`).join("\n")
    : name === "Bash" ? String(input.description || String(input.command ?? "").split("\n")[0]).slice(0, 160)
    : file ?? (input.pattern ? String(input.pattern) : "");
  return { kind: "tool", at, id: String(block?.id ?? ""), name, title: `${TOOL_TITLES[name] ?? name}${what && name !== "TodoWrite" ? ` ${what}` : ""}`.slice(0, 300), path: file, command, diff: name === "TodoWrite" ? [{ op: " ", text: what }] : diff, truncated };
}

/** Kết quả công cụ: chỉ giữ phần đầu (lỗi thì giữ nhiều hơn). */
export function toolResultEvent(block: any, at = Date.now()): LiveEvent {
  const raw = block?.content;
  const text = typeof raw === "string" ? raw : Array.isArray(raw) ? raw.map((c: any) => (c?.type === "text" ? c.text : "")).join("\n") : JSON.stringify(raw ?? "");
  const error = !!block?.is_error;
  return { kind: "tool_result", at, id: String(block?.tool_use_id ?? ""), error, text: text.slice(0, error ? 3000 : 1500) };
}
