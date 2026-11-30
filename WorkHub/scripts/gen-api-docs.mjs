#!/usr/bin/env node
// Sinh docs/api.md (tài liệu REST API của module Công việc) từ chính các controller Java, để tài liệu không lệch với code.
//   node scripts/gen-api-docs.mjs          → ghi docs/api.md
//   node scripts/gen-api-docs.mjs --check  → exit 1 nếu docs/api.md cũ (dùng trong CI)
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync } from "node:fs";
import { join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const srcRoot = join(root, "backend/src/main/java/com/workhub");
const out = join(root, "docs/api.md");

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith("Controller.java") ? [p] : [];
  });
}

const VERBS = { GetMapping: "GET", PostMapping: "POST", PutMapping: "PUT", DeleteMapping: "DELETE", PatchMapping: "PATCH" };

/** First string literal of an annotation argument list: @GetMapping("/x"), (value = "/x"), (path = {"/x"}). */
function pathOf(args) {
  const m = /"([^"]*)"/.exec(args ?? "");
  return m ? m[1] : "";
}

function cleanDoc(doc) {
  return doc
    .replace(/^\/\*\*|\*\/$/g, "")
    .split("\n")
    .map((l) => l.replace(/^\s*\*\s?/, "").trim())
    .filter(Boolean)
    .join(" ")
    .replace(/\{@(?:code|link) ([^}]*)\}/g, "`$1`");
}

/** Splits a Java parameter list on top-level commas (generics contain commas). */
function splitParams(s) {
  const parts = [];
  let depth = 0, cur = "";
  for (const ch of s) {
    if (ch === "<" || ch === "(") depth++;
    if (ch === ">" || ch === ")") depth--;
    if (ch === "," && depth === 0) { parts.push(cur); cur = ""; } else cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  return parts.map((p) => p.trim());
}

function describeParams(paramList) {
  const query = [], body = [];
  let multipart = false;
  for (const p of splitParams(paramList)) {
    const name = p.split(/\s+/).pop();
    const type = p.replace(/@\w+(\([^)]*\))?\s*/g, "").trim().split(/\s+/).slice(0, -1).join(" ");
    if (p.includes("@RequestParam")) {
      const required = !/required\s*=\s*false/.test(p) && !/defaultValue/.test(p);
      if (/MultipartFile/.test(type)) multipart = true;
      query.push(`\`${name}\`${required ? "" : "?"}`);
    } else if (p.includes("@RequestBody")) {
      body.push(`\`${type}\``);
    } else if (p.includes("@RequestPart") || /MultipartFile/.test(type)) {
      multipart = true;
    }
  }
  return { query, body, multipart };
}

function parseController(file) {
  const src = readFileSync(file, "utf8");
  const classBase = (() => {
    const m = /@RequestMapping\(([^)]*)\)\s*(?:@\w+(?:\([^)]*\))?\s*)*public\s+(?:final\s+)?class/.exec(src);
    return m ? pathOf(m[1]) : "";
  })();
  const endpoints = [];
  // annotation block (javadoc + annotations) then the method signature up to "{"
  const re = /(\/\*\*(?:(?!\*\/)[\s\S])*\*\/\s*)?((?:@\w+(?:\((?:[^()]|\([^()]*\))*\))?\s*)+)(?:public\s+)?([\w<>,.?\[\]\s]+?)\s+(\w+)\s*\(((?:[^()]|\([^()]*\))*)\)\s*(?:throws [\w., ]+)?\{/g;
  let m;
  while ((m = re.exec(src))) {
    const [, doc, annotations, returnType, method, params] = m;
    for (const [ann, verb] of Object.entries(VERBS)) {
      const a = new RegExp(`@${ann}(?:\\(((?:[^()]|\\([^()]*\\))*)\\))?`).exec(annotations);
      if (!a) continue;
      const status = /@ResponseStatus\(HttpStatus\.(\w+)\)/.exec(annotations)?.[1];
      endpoints.push({
        verb,
        path: (classBase + pathOf(a[1])) || "/",
        method,
        returns: returnType.trim().replace(/^ResponseEntity<(.*)>$/, "$1"),
        status,
        doc: doc ? cleanDoc(doc) : "",
        ...describeParams(params),
      });
    }
  }
  return endpoints;
}

const files = walk(srcRoot).sort();
const groups = files
  .map((f) => ({ module: relative(srcRoot, dirname(f)).replace(/\\/g, "/"), controller: f.split(/[\\/]/).pop().replace(".java", ""), endpoints: parseController(f) }))
  .filter((g) => g.endpoints.length);

const PUBLIC = /^\/api\/(auth|public|integrations\/(connect|token|identity|sso-ticket))|^\/actuator|^\/ws/;
const total = groups.reduce((n, g) => n + g.endpoints.length, 0);
const lines = [
  "# API module Công việc (WorkHub)",
  "",
  "<!-- Sinh tự động bởi scripts/gen-api-docs.mjs từ các controller; đừng sửa tay. Chạy lại sau khi đổi controller. -->",
  "",
  `${total} endpoint trong ${groups.length} controller. Mọi endpoint cần \`Authorization: Bearer <access token>\` trừ`,
  "nhóm công khai (đánh dấu 🔓). Lỗi theo RFC 9457 (`application/problem+json`) với `code` ổn định; bảng mã lỗi tiếng Việt",
  "ở `frontend/src/api/errors.ts`. Quyền kiểm tra ở backend qua `AccessService`; người ngoài nhận 404 thay vì 403.",
  "",
  "Qua cổng chung của ForgeAI các đường dẫn này có tiền tố `/wh` (ví dụ `/wh/api/projects/{id}`); WebSocket là `/wh/ws`.",
  "",
  "## Mục lục",
  "",
  ...groups.map((g) => `- [${g.controller}](#${g.controller.toLowerCase()}) (\`${g.module}\`, ${g.endpoints.length})`),
  "",
];
for (const g of groups) {
  lines.push(`## ${g.controller}`, "", `Gói \`com.workhub.${g.module.replace(/\//g, ".")}\`.`, "");
  lines.push("| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |", "|---|---|---|---|---|---|");
  for (const e of g.endpoints.sort((a, b) => a.path.localeCompare(b.path) || a.verb.localeCompare(b.verb))) {
    const lock = PUBLIC.test(e.path) ? " 🔓" : "";
    const body = e.multipart ? "multipart" : e.body.join(", ");
    const returns = e.returns === "void" ? (e.status === "NO_CONTENT" ? "204" : "—") : `\`${e.returns}\`${e.status === "CREATED" ? " (201)" : ""}`;
    const note = e.doc.replace(/\|/g, "\\|");
    lines.push(`| ${e.verb} | \`${e.path}\`${lock} | ${e.query.join(", ")} | ${body} | ${returns} | ${note} |`);
  }
  lines.push("");
}
lines.push(
  "## WebSocket `/ws`",
  "",
  "Khung đầu tiên `{\"type\":\"auth\",\"token\":\"<access token>\"}` (10 giây), sau đó `subscribe`/`unsubscribe {projectId}`, `ping`.",
  "Sự kiện: `notification`, `project.changed {projectId, area, actorId}`, `structure.changed`, `invitations.changed`, `chat.*`, `doc.*`.",
  "Chi tiết ở `WorkHub/CLAUDE.md` (mục Realtime, Chat, Collaborative editing).",
  "",
);
const text = lines.join("\n");

if (process.argv.includes("--check")) {
  const current = existsSync(out) ? readFileSync(out, "utf8") : "";
  if (current !== text) {
    console.error("docs/api.md is out of date: run node WorkHub/scripts/gen-api-docs.mjs");
    process.exit(1);
  }
  console.log("docs/api.md is up to date");
} else {
  writeFileSync(out, text);
  console.log(`wrote ${relative(process.cwd(), out)}: ${total} endpoints`);
}
