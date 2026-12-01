import * as path from "path";

/**
 * Giới hạn của agent trên máy lập trình viên (hàm thuần, có test). Agent chỉ được:
 *   - đọc/sửa file **bên trong** thư mục workspace (không ra ngoài, không đụng .git, .env, khoá, chứng chỉ);
 *   - chạy lệnh nằm trong danh sách cho phép (test, build, lint, git chỉ đọc/nhánh/commit của chính nó);
 * mọi thứ khác bị từ chối kèm lý do để agent tự đổi cách làm. Không bao giờ: push --force, xoá đệ quy ngoài
 * workspace, tải và chạy script từ mạng, đọc biến môi trường bí mật.
 */
export type Decision = { allow: true } | { allow: false; reason: string };

const READ_TOOLS = new Set(["Read", "Glob", "Grep", "LS", "NotebookRead"]);
const WRITE_TOOLS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
const ALWAYS_OK = new Set(["TodoWrite", "Task", "TaskOutput"]);

const SECRET_FILE = /(^|[\\/])(\.env(\..*)?|id_rsa.*|id_ed25519.*|.*\.pem|.*\.key|.*\.p12|.*\.pfx|credentials(\.json)?|\.npmrc|\.netrc)$/i;
const GIT_DIR = /(^|[\\/])\.git([\\/]|$)/;

export function insideWorkspace(root: string, target: string): boolean {
  const abs = path.resolve(root, target);
  const rel = path.relative(path.resolve(root), abs);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

function fileDecision(root: string, file: unknown, write: boolean): Decision {
  if (typeof file !== "string" || !file) return write ? { allow: false, reason: "Thiếu đường dẫn file" } : { allow: true };
  if (!insideWorkspace(root, file)) return { allow: false, reason: `Chỉ được làm việc trong thư mục dự án (${root})` };
  if (SECRET_FILE.test(file)) return { allow: false, reason: "Không đọc/sửa file bí mật (.env, khoá, chứng chỉ, credentials)" };
  if (write && GIT_DIR.test(file)) return { allow: false, reason: "Không sửa trực tiếp thư mục .git" };
  return { allow: true };
}

/** Lệnh được phép: chương trình + (tuỳ chọn) lệnh con đầu tiên. */
export const ALLOWED_COMMANDS: Array<[string, RegExp?]> = [
  ["npm", /^(test|t|run|ci|install|i|exec|ls|view)$/],
  ["npx", /^(jest|vitest|tsc|eslint|prettier|playwright|mocha|ts-node|tsx)$/],
  ["pnpm"], ["yarn"], ["node"], ["tsc"], ["jest"], ["vitest"], ["eslint"], ["prettier"],
  ["mvn"], ["./mvnw"], ["mvnw"], ["mvnw.cmd"], ["gradle"], ["./gradlew"], ["gradlew"], ["gradlew.bat"],
  ["python"], ["python3"], ["pytest"], ["pip", /^(install|list|show)$/], ["go", /^(test|build|vet|run|mod)$/],
  ["cargo", /^(test|build|check|clippy|fmt)$/], ["dotnet", /^(test|build|restore)$/],
  ["git", /^(status|diff|log|show|branch|checkout|switch|add|commit|restore|stash|rev-parse|ls-files|blame|fetch)$/],
  ["ls"], ["dir"], ["cat"], ["head"], ["tail"], ["wc"], ["grep"], ["rg"], ["find"], ["echo"], ["pwd"], ["mkdir"], ["touch"], ["cp"], ["mv"],
];

const FORBIDDEN = [
  { re: /\bgit\s+push\b/, reason: "Agent không tự push: ForgeAI đẩy nhánh và mở PR sau khi chạy xong" },
  { re: /\bgit\s+(reset\s+--hard|clean\s+-[a-z]*f|filter-branch|rebase)\b/, reason: "Không dùng lệnh git viết lại lịch sử/xoá thay đổi" },
  { re: /\b(curl|wget|Invoke-WebRequest|iwr|irm)\b.*\|\s*(sh|bash|pwsh|powershell|iex|node|python)/i, reason: "Không tải và chạy script từ mạng" },
  { re: /\brm\s+-[a-z]*r[a-z]*f?\s+(\/|~|\.\.|[A-Za-z]:\\)/i, reason: "Không xoá đệ quy ngoài thư mục dự án" },
  { re: /\b(sudo|su|chmod\s+777|chown)\b/, reason: "Không dùng quyền quản trị" },
  { re: /\b(printenv|env)\b\s*$|\$\{?(ANTHROPIC|GITHUB|AWS|FORGEAI)_[A-Z_]*/i, reason: "Không đọc biến môi trường bí mật" },
  { re: /\bnpm\s+(publish|login|adduser|token)\b/, reason: "Không phát hành gói hay đăng nhập registry" },
];

/** Tách chuỗi lệnh thành từng lệnh (&&, ||, ;, |) và kiểm tra từng cái. */
export function commandDecision(command: string): Decision {
  const cmd = String(command ?? "").trim();
  if (!cmd) return { allow: false, reason: "Lệnh trống" };
  for (const f of FORBIDDEN) if (f.re.test(cmd)) return { allow: false, reason: f.reason };
  if (/[`]|\$\(/.test(cmd)) return { allow: false, reason: "Không dùng thay thế lệnh ($(...) hoặc `...`)" };
  for (const part of cmd.split(/&&|\|\||;|\|/)) {
    const words = part.trim().replace(/^(\w+=\S+\s+)+/, "").split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    const [prog, sub] = words;
    const rule = ALLOWED_COMMANDS.find(([p]) => p === prog || p === prog.replace(/\.(exe|cmd|bat)$/i, ""));
    if (!rule) return { allow: false, reason: `Lệnh "${prog}" không nằm trong danh sách cho phép (test/build/lint/git cục bộ)` };
    if (rule[1] && !rule[1].test(sub ?? "")) return { allow: false, reason: `"${prog} ${sub ?? ""}" không được phép` };
  }
  return { allow: true };
}

/** Quyết định cho một lần dùng công cụ của agent. */
export function toolDecision(root: string, tool: string, input: Record<string, unknown>): Decision {
  if (ALWAYS_OK.has(tool)) return { allow: true };
  if (READ_TOOLS.has(tool)) return fileDecision(root, input.file_path ?? input.path ?? input.notebook_path, false);
  if (WRITE_TOOLS.has(tool)) return fileDecision(root, input.file_path ?? input.notebook_path, true);
  if (tool === "Bash" || tool === "PowerShell") return commandDecision(String(input.command ?? ""));
  if (tool.startsWith("mcp__forgeai__")) return { allow: true };
  return { allow: false, reason: `Công cụ ${tool} không dùng trong agent ForgeAI` };
}
