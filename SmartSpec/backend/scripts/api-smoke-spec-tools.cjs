// API smoke test (không cần AI): test case "cần xem lại", tác động khi sửa/xoá use case, so sánh phiên bản,
// kiểm tra chất lượng đặc tả. Chạy trên backend MONGO_URI=.../smartspec_e2e, SELF_REGISTRATION=true:
// node scripts/api-smoke-spec-tools.cjs
const R = "../node_modules/";
const { MongoClient, ObjectId } = require(R + "mongodb");
const SS = process.env.SS_URL || "http://localhost:8000";
let pass = 0, fail = 0;
const t = (n, c, x = "") => { if (c) { pass++; console.log("✓ " + n); } else { fail++; console.log("✗ " + n + (x ? "  → " + x : "")); } };
const call = async (tok, m, p, b) => { const r = await fetch(SS + p, { method: m, headers: { "Content-Type": "application/json", ...(tok ? { Authorization: "Bearer " + tok } : {}) }, body: b === undefined ? undefined : JSON.stringify(b) }); const x = await r.text(); let d; try { d = JSON.parse(x) } catch { d = x } return { s: r.status, d }; };
const sh = (r) => `${r.s} ${typeof r.d === "string" ? r.d.slice(0, 90) : JSON.stringify(r.d).slice(0, 200)}`;
(async () => {
  const db = (await MongoClient.connect("mongodb://localhost:27017/smartspec_e2e?directConnection=true")).db();
  const id = Math.random().toString(36).slice(2, 7);
  const reg = async (n) => { const r = await call(null, "POST", "/api/auth/register", { email: `${n}-${id}@example.com`, password: "correct-horse-battery", confirmPassword: "correct-horse-battery" }); return { tok: r.d.data.accessToken, id: r.d.data.sub }; };
  const A = await reg("spec"), X = await reg("out");
  let r = await call(A.tok, "POST", "/api/projects", { name: "Công cụ đặc tả " + id, language: "vi-VN" });
  const pid = r.d.data._id; const vid = String(r.d.data.current_version);
  const apply = (action, versionId = vid) => call(A.tok, "POST", `/api/ai-copilot/projects/${pid}/apply-action`, { versionId, action });
  await apply({ type: "create", target: "usecase", data: { name: "Đặt hàng", actor: "Khách", main_flow: [{ step: 1, action: "Chọn hàng" }], preconditions: ["Đã đăng nhập"], postconditions: ["Có đơn"] } });
  await apply({ type: "create", target: "usecase", data: { name: "Huỷ đơn", main_flow: [{ step: 1, action: "Bấm huỷ" }] } });
  const uc = await db.collection("usecases").findOne({ version_id: new ObjectId(vid), name: "Đặt hàng" });
  const uc2 = await db.collection("usecases").findOne({ version_id: new ObjectId(vid), name: "Huỷ đơn" });
  await apply({ type: "create", target: "testcase", data: { title: "Đặt hàng thành công", steps: [{ action: "Chọn hàng", expected_result: "Có đơn" }], source_requirement_ids: [String(uc._id)], database_tables: ["orders"] } });
  await apply({ type: "create", target: "testcase", data: { title: "Huỷ đơn", steps: [{ action: "Bấm huỷ" }], source_requirement_ids: [String(uc2._id)] } });

  // ----- H2: tác động -----
  r = await call(A.tok, "GET", `/api/usecaseManagement/versions/${vid}/usecases/${uc._id}/impact`);
  t("tác động: liệt kê test case và bảng của use case", r.s === 200 && r.d.data.testcases.length === 1 && r.d.data.tables.includes("orders"), sh(r));
  r = await call(X.tok, "GET", `/api/usecaseManagement/versions/${vid}/usecases/${uc._id}/impact`);
  t("tác động: người ngoài dự án không xem được", r.s === 403 || r.s === 404, sh(r));
  r = await call(A.tok, "GET", `/api/usecaseManagement/versions/${vid}/usecases/${new ObjectId()}/impact`);
  t("tác động: use case không có → 404", r.s === 404, sh(r));

  // ----- H1: cần xem lại -----
  r = await call(A.tok, "PUT", `/api/usecaseManagement/versions/${vid}/usecases/${uc._id}`, { ...uc, _id: undefined, audit: undefined, description: "chỉ đổi mô tả" });
  t("xem lại: đổi mô tả không đánh dấu test case", r.s === 200 && r.d.data?.reviewFlagged === 0, sh(r));
  r = await call(A.tok, "PUT", `/api/usecaseManagement/versions/${vid}/usecases/${uc._id}`, { ...uc, _id: undefined, audit: undefined, main_flow: [{ step: 1, action: "Chọn hàng" }, { step: 2, action: "Thanh toán" }] });
  t("xem lại: đổi luồng chính đánh dấu 1 test case", r.s === 200 && r.d.data?.reviewFlagged === 1, sh(r));
  let tc = await db.collection("testcases").findOne({ version_id: new ObjectId(vid), title: "Đặt hàng thành công" });
  t("xem lại: lý do nêu trường đã đổi", tc.review?.needed === true && /luồng chính/.test(tc.review.reason), JSON.stringify(tc.review));
  r = await call(X.tok, "POST", `/api/testcases/projects/${pid}/testcases/review-done`, { testCaseIds: [String(tc._id)] });
  t("xem lại: người ngoài không gỡ cờ được", r.s === 403 || r.s === 404, sh(r));
  r = await call(A.tok, "POST", `/api/testcases/projects/${pid}/testcases/review-done`, { testCaseIds: [String(tc._id)] });
  tc = await db.collection("testcases").findOne({ _id: tc._id });
  t("xem lại: bấm Đã xem lại gỡ cờ", r.s === 200 && tc.review.needed === false, sh(r));
  r = await call(A.tok, "DELETE", `/api/usecaseManagement/versions/${vid}/usecases/${uc2._id}`);
  const tc2 = await db.collection("testcases").findOne({ version_id: new ObjectId(vid), title: "Huỷ đơn" });
  t("xem lại: xoá use case đánh dấu test case 'đã bị xoá'", r.s === 200 && r.d.data?.reviewFlagged === 1 && tc2.review?.kind === "deleted", sh(r));

  // ----- H4: chất lượng -----
  r = await call(A.tok, "GET", `/api/usecaseManagement/versions/${vid}/quality`);
  const codes = (r.d.data?.issues ?? []).map((i) => i.code);
  t("chất lượng: trả điểm và danh sách vấn đề", r.s === 200 && typeof r.d.data.score === "number", sh(r));
  t("chất lượng: test case mất use case nguồn bị báo lỗi", codes.includes("tc_missing_source"), codes.join(","));
  t("chất lượng: test case thiếu kết quả mong đợi bị cảnh báo", codes.includes("tc_no_expected"), codes.join(","));
  r = await call(X.tok, "GET", `/api/usecaseManagement/versions/${vid}/quality`);
  t("chất lượng: người ngoài dự án không xem được", r.s === 403 || r.s === 404, sh(r));

  // ----- G3: Xuất SRS -----
  r = await call(A.tok, "GET", `/api/usecaseManagement/versions/${vid}/srs`);
  t("SRS: có đặc tả use case, không có dòng WorkHub/Mermaid", r.s === 200 && /Đặc tả yêu cầu phần mềm/.test(r.d.data?.markdown) && /Đặt hàng/.test(r.d.data.markdown) && !/WorkHub|mermaid/.test(r.d.data.markdown), sh(r));
  t("SRS: có kế hoạch kiểm thử và tên tệp an toàn", /Kế hoạch & kết quả kiểm thử/.test(r.d.data?.markdown) && /^SRS-[A-Za-z0-9.-]+$/.test(r.d.data?.fileName), r.d.data?.fileName);
  r = await call(X.tok, "GET", `/api/usecaseManagement/versions/${vid}/srs`);
  t("SRS: người ngoài dự án không tải được", r.s === 403 || r.s === 404, sh(r));

  // ----- H3: so sánh phiên bản -----
  r = await call(A.tok, "POST", `/api/versions/${vid}/approve`, { changeType: "minor", comment: "ok" });
  t("so sánh: chốt phiên bản", r.s === 200, sh(r));
  r = await apply({ type: "update", target: "usecase", targetId: String(uc._id), data: { priority: "high" } });
  const v2 = r.d.data?.versionId;
  await apply({ type: "create", target: "usecase", data: { name: "Trả hàng", main_flow: [{ step: 1, action: "Gửi yêu cầu" }] } }, v2);
  r = await call(A.tok, "GET", `/api/versions/${v2}/compare/${vid}`);
  const d = r.d.data;
  t("so sánh: use case thêm mới", r.s === 200 && d.usecases.added.map((x) => x.name).includes("Trả hàng"), sh(r));
  const ch = d?.usecases.changed.find((x) => x.name === "Đặt hàng");
  t("so sánh: use case đổi độ ưu tiên (khớp theo lineage)", !!ch && ch.fields.some((f) => f.field === "priority" && f.after === "high"), JSON.stringify(d?.usecases.changed));
  t("so sánh: test case không đổi được đếm là giữ nguyên", d?.testcases.unchanged >= 1 && !d.testcases.removed.length, JSON.stringify(d?.testcases));
  const P2 = (await call(X.tok, "POST", "/api/projects", { name: "Khác " + id, language: "vi-VN" })).d.data;
  r = await call(A.tok, "GET", `/api/versions/${v2}/compare/${P2.current_version}`);
  t("so sánh: phiên bản của dự án khác → 404", r.s === 404, sh(r));
  r = await call(X.tok, "GET", `/api/versions/${v2}/compare/${vid}`);
  t("so sánh: người ngoài dự án không xem được", r.s === 403 || r.s === 404, sh(r));

  // ----- G4: dự án mẫu -----
  r = await call(X.tok, "POST", "/api/projects/demo");
  const demoId = r.d.data?._id;
  t("dự án mẫu: tạo được, có use case / test case / bảng", r.s === 201 && r.d.data?.counts?.usecases === 6 && r.d.data.counts.testcases === 9 && r.d.data.counts.tables === 6, sh(r));
  r = await call(X.tok, "POST", "/api/projects/demo");
  t("dự án mẫu: bấm lại thì mở dự án cũ, không tạo thêm", r.s === 200 && r.d.data?.existing === true && String(r.d.data._id) === String(demoId), sh(r));
  const demo = await db.collection("projects").findOne({ _id: new ObjectId(demoId) });
  r = await call(X.tok, "GET", `/api/usecaseManagement/versions/${demo.current_version}/quality`);
  const dq = (r.d.data?.issues ?? []).filter((i) => i.code === "uc_untested").map((i) => i.target.name);
  t("dự án mẫu: kiểm tra đặc tả chỉ ra use case chưa có test", r.s === 200 && dq.length === 1 && dq[0] === "Đánh giá sách", JSON.stringify(dq));
  r = await call(X.tok, "GET", "/api/projects/summary");
  const sum = r.d.data?.[demoId];
  t("dự án mẫu: thẻ trang chủ có số test lỗi (Cần chú ý)", sum?.failed === 2 && sum?.testcases === 9, JSON.stringify(sum));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
