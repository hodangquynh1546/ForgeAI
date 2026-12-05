// API smoke: hỗ trợ người dùng (bot hướng dẫn, nhắn tin với quản trị viên). Chạy trên backend riêng với DB thử:
// SELF_REGISTRATION=true AUTH_RATE_LIMIT=1000 WORKHUB_ENABLED=false MONGO_URI=…/smartspec_e2e AI_GATEWAY_FAKE=true
// SS_URL=http://localhost:8001 node scripts/api-smoke-support.cjs
// Cần tài khoản quản trị e2e-admin@example.test (SS_ADMIN_EMAIL / SS_ADMIN_PASSWORD) trong DB thử.
const SS = process.env.SS_URL || "http://localhost:8000";
const ADMIN = { email: process.env.SS_ADMIN_EMAIL || "e2e-admin@example.test", password: process.env.SS_ADMIN_PASSWORD || "correct-horse-battery" };
let pass = 0, fail = 0;
const t = (n, c, x = "") => { if (c) { pass++; console.log("✓ " + n); } else { fail++; console.log("✗ " + n + (x ? "  → " + x : "")); } };
const call = async (tok, m, p, b) => { const r = await fetch(SS + p, { method: m, headers: { "Content-Type": "application/json", ...(tok ? { Authorization: "Bearer " + tok } : {}) }, body: b === undefined ? undefined : JSON.stringify(b) }); const x = await r.text(); let d; try { d = JSON.parse(x) } catch { d = x } return { s: r.status, d }; };
const sh = (r) => `${r.s} ${typeof r.d === "string" ? r.d.slice(0, 90) : JSON.stringify(r.d).slice(0, 190)}`;

(async () => {
  const id = Math.random().toString(36).slice(2, 7);
  const reg = async (n) => { const r = await call(null, "POST", "/api/auth/register", { email: `${n}-${id}@example.com`, password: "correct-horse-battery", confirmPassword: "correct-horse-battery" }); return { tok: r.d.data.accessToken, id: r.d.data.sub }; };
  const U = await reg("sup"), V = await reg("sup2");
  const a = await call(null, "POST", "/api/auth/login", ADMIN);
  const A = { tok: a.d?.data?.accessToken };
  t("admin login", !!A.tok, sh(a));

  let r = await call(null, "GET", "/api/support/help");
  t("help needs login", r.s === 401, sh(r));
  r = await call(U.tok, "GET", "/api/support/help");
  t("help articles", r.s === 200 && r.d.data.length >= 10 && r.d.data.every((x) => x.id && x.title && x.body), sh(r));

  r = await call(U.tok, "POST", "/api/support/bot", { question: "Làm sao tạo dự án mới?", page: "/dashboard" });
  t("bot answers a usage question", r.s === 200 && r.d.data.answer && r.d.data.sources[0]?.id === "create-project", sh(r));
  t("bot reports remaining quota", typeof r.d.data?.left === "number", sh(r));
  r = await call(U.tok, "POST", "/api/support/bot", { question: "   " });
  t("bot rejects an empty question", r.s === 400, sh(r));
  r = await call(U.tok, "POST", "/api/support/bot/handoff", { question: `Câu hỏi lạ ${id}`, page: "/dashboard" });
  t("handoff recorded", r.s === 200, sh(r));

  r = await call(U.tok, "GET", "/api/support/thread");
  t("no thread before the first message", r.s === 200 && r.d.data.thread === null && r.d.data.messages.length === 0, sh(r));
  r = await call(U.tok, "POST", "/api/support/messages", { body: "" });
  t("empty message rejected", r.s === 400, sh(r));
  r = await call(U.tok, "POST", "/api/support/messages", { body: "x".repeat(4001) });
  t("too long message rejected", r.s === 400, sh(r));
  r = await call(U.tok, "POST", "/api/support/messages", { body: `Xin chào admin <b>${id}</b>`, context: { page: "/project/abc/editor", project_id: "abc", agent: "test" } });
  t("user sends a message", r.s === 201 && r.d.data.thread.unreadAdmin === 1 && r.d.data.message.from === "user", sh(r));
  const threadId = r.d.data?.thread?.id;

  r = await call(U.tok, "GET", "/api/support/admin/threads");
  t("non-admin cannot open the inbox", r.s === 403, sh(r));
  r = await call(A.tok, "GET", "/api/support/admin/summary");
  t("admin summary counts unread threads", r.s === 200 && r.d.data.unreadThreads >= 1, sh(r));
  r = await call(A.tok, "GET", `/api/support/admin/threads?q=sup-${id}`);
  t("admin finds the thread by email", r.s === 200 && r.d.data.threads.length === 1 && r.d.data.threads[0].id === threadId && r.d.data.threads[0].user?.email === `sup-${id}@example.com`, sh(r));
  r = await call(A.tok, "GET", `/api/support/admin/threads/${threadId}`);
  t("admin opens the thread with context and stored text as-is", r.s === 200 && r.d.data.messages[0].context?.page === "/project/abc/editor" && r.d.data.messages[0].body.includes("<b>"), sh(r));
  r = await call(A.tok, "GET", "/api/support/admin/threads/not-an-id");
  t("bad thread id → 400", r.s === 400, sh(r));
  r = await call(A.tok, "GET", "/api/support/admin/threads/6a0000000000000000000000");
  t("missing thread → 404", r.s === 404, sh(r));
  r = await call(A.tok, "POST", `/api/support/admin/threads/${threadId}/read`);
  t("admin marks read", r.s === 200 && r.d.data.unreadAdmin === 0, sh(r));

  r = await call(A.tok, "POST", `/api/support/admin/threads/${threadId}/reply`, { body: "Ghi chú: người này hỏi lần 2", note: true });
  t("internal note saved", r.s === 201 && r.d.data.message.from === "note", sh(r));
  r = await call(A.tok, "POST", `/api/support/admin/threads/${threadId}/reply`, { body: "Chào bạn, mình xem ngay." });
  t("admin replies", r.s === 201 && r.d.data.thread.status === "pending" && r.d.data.thread.unreadUser === 1, sh(r));
  r = await call(U.tok, "GET", "/api/support/unread");
  t("user sees 1 unread", r.s === 200 && r.d.data.unread === 1, sh(r));
  r = await call(U.tok, "GET", "/api/support/thread");
  t("user sees the reply but never the internal note", r.s === 200 && r.d.data.messages.some((m) => m.from === "admin") && !r.d.data.messages.some((m) => m.from === "note" || m.body.includes("Ghi chú")), sh(r));
  r = await call(U.tok, "POST", "/api/support/read");
  r = await call(U.tok, "GET", "/api/support/unread");
  t("user read → 0 unread", r.d.data?.unread === 0, sh(r));
  r = await call(U.tok, "GET", "/api/notifications/me");
  t("user got a SUPPORT notification", JSON.stringify(r.d).includes("SUPPORT") || JSON.stringify(r.d).includes("Quản trị viên đã trả lời"), sh(r));

  r = await call(V.tok, "GET", "/api/support/thread");
  t("another user does not see this thread", r.s === 200 && r.d.data.thread === null, sh(r));

  r = await call(A.tok, "PATCH", `/api/support/admin/threads/${threadId}`, { status: "nope" });
  t("bad status rejected", r.s === 400, sh(r));
  r = await call(A.tok, "PATCH", `/api/support/admin/threads/${threadId}`, { status: "closed" });
  t("admin closes the thread", r.s === 200 && r.d.data.status === "closed", sh(r));
  r = await call(U.tok, "POST", "/api/support/messages", { body: "Mình hỏi thêm" });
  t("user writing again reopens it", r.s === 201 && r.d.data.thread.status === "open", sh(r));

  r = await call(A.tok, "GET", "/api/support/admin/questions");
  const q = r.d.data?.find((x) => x.text === `Câu hỏi lạ ${id}`);
  t("handed-off question listed (anonymous)", r.s === 200 && q && q.reason === "handoff" && !("user" in q), sh(r));
  r = await call(A.tok, "DELETE", `/api/support/admin/questions/${q?.id}`);
  t("admin dismisses a question", r.s === 200, sh(r));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
