// API smoke test (không cần AI): lời mời dự án sau đợt rà soát 12/2026 và áp dụng đề xuất của Trợ lý AI.
// Chạy trên backend khởi động với MAIL_ENABLED=false AUTH_RATE_LIMIT=1000 WORKHUB_ENABLED=false và MONGO_URI riêng
// (database smartspec_e2e): node scripts/api-smoke-sharing-copilot.cjs
const R = "../node_modules/";
const { MongoClient, ObjectId } = require(R + "mongodb");
const SS = process.env.SS_URL || "http://localhost:8000";
let pass = 0, fail = 0;
const t = (n, c, x = "") => { if (c) { pass++; console.log("✓ " + n); } else { fail++; console.log("✗ " + n + (x ? "  → " + x : "")); } };
const call = async (tok, m, p, b) => { const r = await fetch(SS + p, { method: m, redirect: "manual", headers: { "Content-Type": "application/json", ...(tok ? { Authorization: "Bearer " + tok } : {}) }, body: b === undefined ? undefined : JSON.stringify(b) }); const x = await r.text(); let d; try { d = JSON.parse(x) } catch { d = x } return { s: r.status, d, loc: r.headers.get("location") || "" }; };
const sh = (r) => `${r.s} ${typeof r.d === "string" ? r.d.slice(0, 90) : JSON.stringify(r.d).slice(0, 170)}`;
(async () => {
  const db = (await MongoClient.connect("mongodb://localhost:27017/smartspec_e2e?directConnection=true")).db();
  const id = Math.random().toString(36).slice(2, 7);
  const reg = async (n) => { const r = await call(null, "POST", "/api/auth/register", { email: `${n}-${id}@example.com`, password: "correct-horse-battery", confirmPassword: "correct-horse-battery" }); return { tok: r.d.data.accessToken, id: r.d.data.sub, email: `${n}-${id}@example.com` }; };
  const A = await reg("own"), B = await reg("mem"), V = await reg("view"), X = await reg("other");
  let r = await call(A.tok, "POST", "/api/projects", { name: "Chia sẻ " + id, language: "vi-VN" });
  const pid = r.d.data._id; const vid = String(r.d.data.current_version);
  const tokenFor = async (u) => JSON.stringify((await call(u.tok, "GET", "/api/projects/me/invites")).d).match(/"invite_token":"([^"]+)"/)?.[1];

  // ----- lời mời -----
  r = await call(A.tok, "POST", `/api/projects/${pid}/members/invite`, { email: "  " + B.email.toUpperCase() + " ", role: "editor" });
  t("mời: email có chữ HOA và dấu cách vẫn mời được", r.s === 200 && r.d.data?.status === "pending", sh(r));
  t("mời: báo email có gửi được hay không (emailSent)", typeof r.d.data?.emailSent === "boolean", sh(r));
  r = await call(A.tok, "POST", `/api/projects/${pid}/members/invite`, { email: `ghost-${id}@example.com`, role: "editor" });
  t("mời: email chưa có tài khoản báo cần quản trị viên cấp", r.s >= 400 && r.s < 500 && /Chưa có tài khoản/.test(JSON.stringify(r.d)), sh(r));
  r = await call(X.tok, "POST", `/api/projects/${pid}/members/invite`, { email: V.email, role: "viewer" });
  t("mời: người ngoài dự án không mời được", r.s === 403 || r.s === 404, sh(r));
  const n1 = await db.collection("notifications").countDocuments({ recipient_id: new ObjectId(B.id) });
  t("mời: người được mời nhận thông báo trong app", n1 >= 1, "count=" + n1);
  r = await call(A.tok, "GET", `/api/projects/${pid}/members/invites`);
  t("mời: danh sách lời mời của dự án không lộ invite_token", r.s === 200 && !/invite_token/.test(JSON.stringify(r.d)), sh(r));

  // link trong email (GET) → chuyển về trang chủ web
  const tokB = await tokenFor(B);
  r = await call(null, "GET", `/api/projects/${pid}/members/${B.id}/accept?token=${encodeURIComponent(tokB)}`);
  t("link email: chấp nhận → 303 về /dashboard?invite=accepted", r.s === 303 && /\/dashboard\?invite=accepted/.test(r.loc), `${r.s} ${r.loc}`);
  r = await call(null, "GET", `/api/projects/${pid}/members/${B.id}/accept?token=${encodeURIComponent(tokB)}`);
  t("link email: bấm lại lần hai báo đã là thành viên", r.s === 303 && /thành viên/.test(decodeURIComponent(r.loc)), `${r.s} ${decodeURIComponent(r.loc)}`);
  r = await call(null, "GET", `/api/projects/${pid}/members/${B.id}/accept`);
  t("link email: thiếu token → về trang chủ kèm lỗi, không trả JSON", r.s === 303 && /invite=error/.test(r.loc), `${r.s} ${r.loc}`);
  r = await call(B.tok, "GET", "/api/projects/" + pid);
  t("link email: người nhận vào được dự án", r.s === 200, sh(r));

  // vai trò
  await call(A.tok, "POST", `/api/projects/${pid}/members/invite`, { email: V.email, role: "editor" });
  await call(V.tok, "POST", `/api/projects/${pid}/members/${V.id}/accept`, { token: await tokenFor(V) });
  r = await call(B.tok, "PUT", `/api/projects/${pid}/members/${V.id}/role`, { role: "viewer" });
  t("vai trò: chỉ chủ dự án đổi được", r.s === 403, sh(r));
  r = await call(A.tok, "PUT", `/api/projects/${pid}/members/${V.id}/role`, { role: "owner" });
  t("vai trò: không đổi được thành chủ dự án", r.s >= 400 && r.s < 500, sh(r));
  r = await call(A.tok, "PUT", `/api/projects/${pid}/members/${V.id}/role`, { role: "viewer" });
  t("vai trò: chủ đổi V thành người xem", r.s === 200, sh(r));
  const prj = await db.collection("projects").findOne({ _id: new ObjectId(pid) });
  t("vai trò: lịch sử có role_changed", (prj.members.find((m) => String(m.user_id) === V.id)?.history ?? []).some((h) => h.action === "role_changed"), JSON.stringify(prj.members.map((m) => m.role)));
  r = await call(V.tok, "POST", `/api/usecaseManagement/versions/${vid}/usecases`, { name: "Không được", main_flow: [{ step: 1, action: "x" }] });
  t("vai trò: người xem không tạo được use case", r.s === 403, sh(r));
  r = await call(A.tok, "DELETE", `/api/projects/${pid}/members/${A.id}`);
  t("gỡ: không gỡ được chủ dự án", r.s >= 400 && r.s < 500, sh(r));
  r = await call(A.tok, "GET", `/api/projects/users/search?q=${encodeURIComponent("(.*")}`);
  t("tìm người dùng: ký tự regex không gây lỗi 500", r.s < 500, sh(r));

  // ----- Trợ lý AI: áp dụng đề xuất -----
  const apply = (u, action, versionId = vid) => call(u.tok, "POST", `/api/ai-copilot/projects/${pid}/apply-action`, { versionId, action });
  const ucData = { name: "Đăng xuất", actor: "Người dùng", goal: "Thoát", priority: "medium", main_flow: [{ step: 1, actor: "Người dùng", action: "Bấm Đăng xuất", expected_result: "Về trang đăng nhập" }] };
  r = await apply(V, { type: "create", target: "usecase", data: ucData });
  t("AI: người xem không áp dụng được đề xuất", r.s === 403, sh(r));
  r = await apply(A, { type: "create", target: "table", data: {} });
  t("AI: mục tiêu không hỗ trợ bị từ chối (400)", r.s === 400, sh(r));
  r = await apply(A, { type: "create", target: "usecase", data: { name: "Thiếu luồng" } });
  t("AI: use case thiếu luồng chính bị từ chối, có lý do", r.s === 400 && /luồng chính/.test(JSON.stringify(r.d)), sh(r));
  r = await apply(A, { type: "create", target: "usecase", data: ucData });
  t("AI: tạo use case trên bản nháp", r.s === 200 && r.d.data?.bumped === false, sh(r));
  const uc1 = await db.collection("usecases").findOne({ version_id: new ObjectId(vid), name: "Đăng xuất" });
  t("AI: use case nằm trong phiên bản, tác nhân là object", !!uc1 && uc1.actor?.name === "Người dùng", JSON.stringify(uc1?.actor));
  r = await apply(A, { type: "create", target: "usecase", data: ucData });
  t("AI: tạo trùng tên bị từ chối (409)", r.s === 409, sh(r));
  r = await apply(A, { type: "update", target: "usecase", targetId: String(uc1._id), data: { goal: "Kết thúc phiên an toàn", implementation: { status: "DONE" } } });
  const uc1b = await db.collection("usecases").findOne({ _id: uc1._id });
  t("AI: sửa use case chỉ đổi trường được gửi", r.s === 200 && uc1b.goal === "Kết thúc phiên an toàn" && uc1b.main_flow?.length === 1 && uc1b.implementation?.status !== "DONE", sh(r));
  r = await apply(A, { type: "create", target: "testcase", data: { title: "Đăng xuất thành công", test_type: "ui", priority: "high", steps: [{ action: "Bấm Đăng xuất" }], source_requirement_ids: [String(uc1._id)] } });
  const tc1 = await db.collection("testcases").findOne({ version_id: new ObjectId(vid), title: "Đăng xuất thành công" });
  t("AI: tạo test case gắn với use case", r.s === 200 && tc1?.source_requirement_ids?.[0] === String(uc1._id) && tc1.steps?.[0]?.step_number === 1, sh(r));
  const P2 = (await call(X.tok, "POST", "/api/projects", { name: "Khác " + id, language: "vi-VN" })).d.data;
  r = await apply(A, { type: "delete", target: "testcase", targetId: String(tc1._id) }, String(P2.current_version));
  t("AI: phiên bản của dự án khác bị từ chối", r.s === 403 || r.s === 404, sh(r));
  const log = await db.collection("logs").findOne({ project_id: new ObjectId(pid), performed_by_ai: true, "details.message": /Trợ lý AI/ });
  t("AI: nhật ký ghi 'áp dụng đề xuất của Trợ lý AI'", !!log, "");

  // phiên bản đã chốt → bản nháp mới
  r = await call(A.tok, "POST", `/api/versions/${vid}/approve`, { changeType: "minor", comment: "ok" });
  t("AI: chủ chốt phiên bản", r.s === 200, sh(r));
  r = await apply(A, { type: "update", target: "usecase", targetId: String(uc1._id), data: { priority: "high" } });
  const newVid = r.d.data?.versionId;
  t("AI: sửa trên bản đã chốt tạo bản nháp mới", r.s === 200 && r.d.data?.bumped === true && newVid && newVid !== vid, sh(r));
  const draft = newVid && (await db.collection("versions").findOne({ _id: new ObjectId(newVid) }));
  t("AI: bản nháp mới là bản tạm", draft?.version_temporary === true, JSON.stringify({ n: draft?.version_number, t: draft?.version_temporary }));
  const inDraft = newVid && (await db.collection("usecases").findOne({ version_id: new ObjectId(newVid), name: "Đăng xuất" }));
  const inFinal = await db.collection("usecases").findOne({ _id: uc1._id });
  t("AI: thay đổi ở bản nháp, bản đã chốt giữ nguyên", inDraft?.priority === "high" && inFinal.priority === "medium", `${inDraft?.priority}/${inFinal.priority}`);
  const tcDraft = newVid && (await db.collection("testcases").findOne({ version_id: new ObjectId(newVid), title: "Đăng xuất thành công" }));
  r = await apply(A, { type: "delete", target: "testcase", targetId: String(tcDraft?._id) }, newVid);
  t("AI: xoá test case trong bản nháp", r.s === 200 && !(await db.collection("testcases").findOne({ _id: tcDraft?._id })), sh(r));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
