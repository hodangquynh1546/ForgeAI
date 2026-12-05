// Dùng chung cho mọi webview ForgeAI. Dựng DOM bằng h() (textContent), KHÔNG chèn HTML thô — ngoại lệ duy nhất là
// thuộc tính `html`, chỉ dùng cho Markdown do extension dựng sẵn (đã escape, xem src/markdown.ts).
/* eslint-disable no-unused-vars */
const vscode = acquireVsCodeApi();
const send = (type, data = {}) => vscode.postMessage({ type, ...data });

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k === "html") el.innerHTML = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, String(v));
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const TASK_STATUS = { TO_DO: "Cần làm", IN_PROGRESS: "Đang làm", CODE_REVIEW: "Code review", TESTING: "Kiểm thử", DONE: "Hoàn thành" };
const PRIORITY = { CRITICAL: "Khẩn cấp", HIGH: "Cao", MEDIUM: "Trung bình", LOW: "Thấp" };
const RUN_STATUS = {
  QUEUED: "Chờ nhận việc", CLAIMED: "Đã nhận việc", RUNNING: "Đang chạy", NEEDS_INFO: "Cần bạn trả lời", PUSHING: "Đang đẩy nhánh",
  PR_OPEN: "Chờ review PR", MERGED: "Đã merge", CLOSED: "PR đã đóng", ERROR: "Lỗi", CANCELLED: "Đã huỷ",
};
const ACTIVE = ["QUEUED", "CLAIMED", "RUNNING", "NEEDS_INFO", "PUSHING"];
const runDot = (s) => (s === "NEEDS_INFO" ? "ask" : ["CLAIMED", "RUNNING", "PUSHING"].includes(s) ? "run" : ["PR_OPEN", "MERGED"].includes(s) ? "ok" : s === "ERROR" ? "err" : "");
const runChipClass = (s) => (s === "NEEDS_INFO" ? "hot" : ["CLAIMED", "RUNNING", "PUSHING", "QUEUED"].includes(s) ? "info" : ["PR_OPEN", "MERGED"].includes(s) ? "ok" : s === "ERROR" ? "err" : "");

const pad = (n) => String(n).padStart(2, "0");
function fmtDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return isNaN(d) ? "" : `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fmtDay(ymd) { return ymd ? ymd.split("-").reverse().join("/") : ""; }
function fmtAgo(iso) {
  if (!iso) return "";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "vừa xong";
  if (s < 3600) return `${Math.floor(s / 60)} phút trước`;
  if (s < 86400) return `${Math.floor(s / 3600)} giờ trước`;
  return fmtDate(iso);
}
function fmtDuration(ms) {
  if (!(ms >= 0)) return "";
  const s = Math.floor(ms / 1000);
  return s >= 3600 ? `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
}
const money = (v) => (v ? `$${Number(v).toFixed(v < 1 ? 3 : 2)}` : "$0");
const isOverdue = (ymd) => !!ymd && ymd < new Date().toISOString().slice(0, 10);
const initials = (name) => String(name || "?").trim().split(/\s+/).slice(-1)[0].slice(0, 1).toUpperCase();

function notice(n) {
  return n ? h("div", { class: `notice ${n.kind === "error" ? "error" : "ok"}`, role: n.kind === "error" ? "alert" : "status", text: n.text }) : null;
}

/** Giữ chỗ cuộn + ô đang gõ khi dựng lại giao diện. */
function rerender(root, build) {
  const active = document.activeElement;
  const key = active && active.dataset ? active.dataset.keep : null;
  const caret = key && "selectionStart" in active ? [active.selectionStart, active.selectionEnd] : null;
  const scroll = window.scrollY;
  root.replaceChildren(build());
  if (key) {
    const again = root.querySelector(`[data-keep="${key}"]`);
    if (again) { again.focus(); if (caret && again.setSelectionRange) try { again.setSelectionRange(caret[0], caret[1]); } catch (e) { /* select */ } }
  }
  window.scrollTo(0, scroll);
}

/** Ô nhập giữ giá trị qua các lần dựng lại (lưu trong state của webview). */
const drafts = Object.assign({}, (vscode.getState() || {}).drafts);
function saveDrafts(extra) { vscode.setState(Object.assign({}, vscode.getState() || {}, extra || {}, { drafts })); }
function draftInput(tag, key, attrs) {
  return h(tag, Object.assign({}, attrs, {
    "data-keep": key, value: drafts[key] || "",
    oninput: (e) => { drafts[key] = e.target.type === "checkbox" ? e.target.checked : e.target.value; saveDrafts(); if (attrs && attrs.oninput) attrs.oninput(e); },
  }));
}
function clearDraft(key) { delete drafts[key]; saveDrafts(); }

// liên kết trong Markdown: mở bằng trình duyệt qua extension (webview không tự điều hướng)
document.addEventListener("click", (e) => {
  const a = e.target.closest && e.target.closest("a[data-link]");
  if (a) { e.preventDefault(); send("openLink", { url: a.dataset.link }); }
});
