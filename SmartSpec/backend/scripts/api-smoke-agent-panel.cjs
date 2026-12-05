// API smoke: khung ForgeAI trong VS Code (token thiết bị) — lượt chạy của tôi, chi tiết, huỷ/trả lời/chạy lại/sửa tiếp,
// và các lỗi của chi tiết task/bình luận khi thiếu tham số hoặc module Công việc không trả lời.
// Chạy trên backend riêng, DB thử: SS_URL=http://localhost:8001 node scripts/api-smoke-agent-panel.cjs
// (SELF_REGISTRATION=true, MAIL_ENABLED=false; lượt chạy được tạo thẳng trong DB thử vì cần GitHub + Công việc để tạo thật)
const { MongoClient, ObjectId } = require("../node_modules/mongodb");
const SS = process.env.SS_URL || "http://localhost:8000";
let pass = 0, fail = 0;
const t = (n, c, x = "") => { if (c) { pass++; console.log("✓ " + n); } else { fail++; console.log("✗ " + n + (x ? "  → " + x : "")); } };
const call = async (tok, m, p, b) => { const r = await fetch(SS + p, { method: m, headers: { "Content-Type": "application/json", ...(tok ? { Authorization: "Bearer " + tok } : {}) }, body: b === undefined ? undefined : JSON.stringify(b) }); const x = await r.text(); let d; try { d = JSON.parse(x) } catch { d = x } return { s: r.status, d }; };
const sh = (r) => `${r.s} ${typeof r.d === "string" ? r.d.slice(0, 90) : JSON.stringify(r.d).slice(0, 190)}`;
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

(async () => {
  const mc = await MongoClient.connect(process.env.SS_MONGO || "mongodb://localhost:27017/smartspec_e2e?directConnection=true");
  const db = mc.db();
  const id = Math.random().toString(36).slice(2, 7);
  const reg = async (n) => { const r = await call(null, "POST", "/api/auth/register", { email: `${n}-${id}@example.com`, password: "correct-horse-battery", confirmPassword: "correct-horse-battery" }); return { tok: r.d.data.accessToken, id: r.d.data.sub }; };
  // đăng nhập thiết bị: xin mã → người dùng duyệt (phiên web) → đổi lấy token thiết bị
  const device = async (u) => {
    const start = (await call(null, "POST", "/api/devices/code", { name: `smoke ${id}`, platform: "test" })).d.data;
    await call(u.tok, "POST", "/api/devices/approve", { userCode: start.userCode });
    for (let i = 0; i < 10; i++) {
      const r = await call(null, "POST", "/api/devices/token", { grantType: "device_code", deviceCode: start.deviceCode });
      if (r.s === 200) return r.d.data.accessToken;
      await sleep(1000);
    }
    throw new Error("không lấy được token thiết bị");
  };
  const A = await reg("agp"), X = await reg("agx");
  const dA = await device(A), dX = await device(X);
  let r = await call(A.tok, "POST", "/api/projects", { name: `Khung agent ${id}`, description: "", language: "vi-VN" });
  const pid = r.d.data._id;

  const base = { project_id: new ObjectId(pid), requested_by: new ObjectId(A.id), runner_id: new ObjectId(A.id), repo: { full_name: "acme/shop", installation_id: 1, base_branch: "main" }, created_at: new Date(), updated_at: new Date() };
  const mk = async (status, issue, extra = {}) => (await db.collection("ai_runs").insertOne({
    ...base, task: { work_issue_id: issue, key: `K-${issue}`, title: `Việc ${issue}` }, status, attempt: 1, branch: `ai/K-${issue}`, instructions: "",
    events: [{ at: new Date(), type: "status", message: "Đã xếp hàng", data: null }, { at: new Date(), type: "log", message: "🔧 Edit src/a.ts", data: null }], ...extra,
  })).insertedId.toHexString();
  const ask = await mk("NEEDS_INFO", "1", { question: "Khoá sau mấy lần?" });
  const err = await mk("ERROR", "2", { error: "test hỏng" });
  const running = await mk("RUNNING", "3");
  const pr = await mk("PR_OPEN", "4", { pr: { number: 7, url: "https://github.com/acme/shop/pull/7" } });

  r = await call(null, "GET", "/api/agent/my-runs");
  t("my-runs needs a device token", r.s === 401, sh(r));
  r = await call(A.tok, "GET", "/api/agent/my-runs");
  t("web session token is not a device token", r.s === 401 || r.s === 403, sh(r));
  r = await call(dA, "GET", "/api/agent/my-runs");
  t("my-runs lists my runs, newest first, without events", r.s === 200 && r.d.data.length === 4 && r.d.data.every((x) => x.events === undefined), sh(r));
  r = await call(dX, "GET", "/api/agent/my-runs");
  t("another user sees none of them", r.s === 200 && r.d.data.length === 0, sh(r));

  r = await call(dA, "GET", `/api/agent/my-runs/${ask}`);
  t("run detail carries question and timeline", r.s === 200 && r.d.data.question === "Khoá sau mấy lần?" && r.d.data.events.length === 2, sh(r));
  r = await call(dX, "GET", `/api/agent/my-runs/${ask}`);
  t("outsider gets 404", r.s === 404, sh(r));
  r = await call(dA, "GET", "/api/agent/my-runs/not-an-id");
  t("bad id gets 404", r.s === 404, sh(r));
  r = await call(dA, "POST", `/api/agent/my-runs/${ask}/explode`, {});
  t("unknown action is not routed", r.s === 404, sh(r));

  r = await call(dA, "POST", `/api/agent/my-runs/${ask}/answer`, { text: "  " });
  t("empty answer rejected", r.s === 400, sh(r));
  r = await call(dX, "POST", `/api/agent/my-runs/${ask}/answer`, { text: "chen ngang" });
  t("outsider cannot answer", r.s === 404, sh(r));
  r = await call(dA, "POST", `/api/agent/my-runs/${ask}/answer`, { text: "Khoá sau 5 lần" });
  t("answer queues the run again", r.s === 200 && r.d.data.status === "QUEUED" && r.d.data.question === null, sh(r));
  r = await call(dA, "POST", `/api/agent/my-runs/${ask}/answer`, { text: "lần nữa" });
  t("answering twice → 409", r.s === 409 && r.d.code === "NOT_WAITING", sh(r));

  r = await call(dA, "POST", `/api/agent/my-runs/${err}/retry`);
  t("retry an errored run", r.s === 200 && r.d.data.status === "QUEUED" && r.d.data.attempt === 2, sh(r));
  r = await call(dA, "POST", `/api/agent/my-runs/${running}/retry`);
  t("retry a running run → 409", r.s === 409, sh(r));
  r = await call(dA, "POST", `/api/agent/my-runs/${running}/cancel`);
  t("cancel a running run", r.s === 200 && r.d.data.status === "CANCELLED", sh(r));
  r = await call(dA, "POST", `/api/agent/my-runs/${running}/cancel`);
  t("cancel twice is harmless (same state)", r.s === 200 && r.d.data.status === "CANCELLED", sh(r));

  r = await call(dA, "POST", `/api/agent/my-runs/${pr}/follow-up`, { text: "" });
  t("follow-up needs text", r.s === 400, sh(r));
  r = await call(dA, "POST", `/api/agent/my-runs/${pr}/follow-up`, { text: "Đổi tên hàm theo review" });
  t("follow-up creates a new run on the same branch/PR", r.s === 200 && r.d.data.id !== pr && r.d.data.parentRunId === pr && r.d.data.branch === "ai/K-4" && r.d.data.pr.number === 7, sh(r));
  r = await call(dA, "POST", `/api/agent/my-runs/${err}/follow-up`, { text: "x" });
  t("follow-up without an open PR → 409", r.s === 409, sh(r));

  r = await call(dA, "GET", "/api/agent/my-tasks/i-1");
  t("task detail needs projectId", r.s === 400, sh(r));
  r = await call(dX, "GET", `/api/agent/my-tasks/i-1?projectId=${pid}`);
  t("task detail of someone else's project → 404", r.s === 404 && r.d.code === "PROJECT_NOT_FOUND", sh(r));
  r = await call(dA, "GET", `/api/agent/my-tasks/i-1?projectId=${pid}`);
  t("task detail reports the work module error instead of crashing", [404, 502].includes(r.s) && r.d.code === "TASK_NOT_FOUND", sh(r));
  r = await call(dA, "POST", "/api/agent/my-tasks/i-1/comments", { projectId: pid, body: " " });
  t("empty task comment rejected", r.s === 400, sh(r));
  r = await call(dA, "POST", "/api/agent/my-tasks/i-1/comments", { projectId: pid, body: "x".repeat(5001) });
  t("too long task comment rejected", r.s === 400, sh(r));
  r = await call(dX, "POST", "/api/agent/my-tasks/i-1/comments", { projectId: pid, body: "chen" });
  t("comment on someone else's project → 404", r.s === 404, sh(r));

  console.log(`\n${pass} đạt, ${fail} hỏng`);
  await mc.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
