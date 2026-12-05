// Nhiều người cùng sửa một dự án: dùng lại bản nháp khi sửa bản đã chốt, chặn ghi đè (409), sửa song song.
// Chạy với backend thử: SELF_REGISTRATION=true DEV=true AUTH_RATE_LIMIT=1000 WORKHUB_ENABLED=false MONGO_URI=.../smartspec_e2e
//   node scripts/api-smoke-concurrency.cjs            (SS_URL=http://localhost:8001 để đổi cổng)
const SS = process.env.SS_URL || "http://localhost:8000";
let pass = 0, fail = 0;
const t = (name, ok, extra = "") => { ok ? pass++ : fail++; console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : " " + extra}`); };
const call = async (tok, m, p, body) => {
  const r = await fetch(SS + p, { method: m, headers: { "Content-Type": "application/json", ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body && JSON.stringify(body) });
  let d = null; try { d = await r.json(); } catch {}
  return { s: r.status, d };
};
(async () => {
  const email = `concur-${Date.now()}@example.com`, password = "correct-horse-battery";
  await call(null, "POST", "/api/auth/register", { email, password, confirmPassword: password });
  const tok = (await call(null, "POST", "/api/auth/login", { email, password })).d.data.accessToken;
  const pid = (await call(tok, "POST", "/api/projects/demo")).d.data._id;
  const cur = async () => { const p = (await call(tok, "GET", `/api/projects/${pid}`)).d.data; return String(p.current_version?._id ?? p.current_version); };
  const ucs = async (v) => { const d = (await call(tok, "GET", `/api/usecaseManagement/versions/${v}/usecases`)).d.data; return Array.isArray(d) ? d : d?.usecases ?? d?.items ?? []; };
  const put = (v, uc, patch) => call(tok, "PUT", `/api/usecaseManagement/versions/${v}/usecases/${uc._id}`, { ...uc, ...patch });

  let v = await cur();
  await call(tok, "POST", `/api/usecaseManagement/versions/${v}/usecases`, { name: "Smoke UC", actor: { name: "Khách" }, goal: "g", main_flow: [{ step: 1, action: "a" }] });
  v = await cur();
  t("chốt bản đầu", (await call(tok, "POST", `/api/versions/${v}/approve`, { changeType: "minor", comment: "smoke" })).s === 200);
  v = await cur();
  const [u1, u2] = (await ucs(v)).slice(0, 2);

  const a = await put(v, u1, { goal: "A sửa" });
  const draft = a.d?.data?.newVersionId;
  t("A sửa trên bản chốt → tạo bản nháp", a.s === 200 && !!draft && draft !== v, JSON.stringify(a.d?.message));
  t("bản nháp thành bản hiện tại", (await cur()) === draft);

  const b = await put(v, u1, { goal: "B sửa" });
  t("B sửa cùng use case từ bản cũ → 409, không ghi đè", b.s === 409 && b.d?.data?.code === "STALE", `${b.s} ${b.d?.message}`);

  const b2 = await put(v, u2, { goal: "B sửa u2" });
  t("B sửa use case khác → dùng lại bản nháp của A (không xoá)", b2.s === 200 && b2.d?.data?.newVersionId === draft, `${b2.s} ${b2.d?.message}`);
  const dl = await ucs(draft);
  t("bản nháp giữ cả hai sửa đổi", dl.some((u) => u.goal === "A sửa") && dl.some((u) => u.goal === "B sửa u2"));
  t("use case vẫn thuộc bản nháp (không bị kéo về version_id cũ)", dl.every((u) => String(u.version_id) === draft));
  t("bản đã chốt không đổi", (await ucs(v)).find((u) => u._id === u1._id)?.goal === u1.goal);

  t("chốt bản nháp", (await call(tok, "POST", `/api/versions/${draft}/approve`, { changeType: "minor", comment: "smoke" })).s === 200);
  const vc = await cur();
  const [c1, c2] = (await ucs(vc)).slice(0, 2);
  const [p1, p2] = await Promise.all([put(vc, c1, { goal: "song song 1" }), put(vc, c2, { goal: "song song 2" })]);
  t("hai người sửa song song trên bản chốt: cả hai 200", p1.s === 200 && p2.s === 200, `${p1.s} ${p2.s} ${p2.d?.message}`);
  t("…chỉ một bản nháp", p1.d?.data?.newVersionId === p2.d?.data?.newVersionId);
  t("…giữ cả hai sửa đổi", (await ucs(p1.d?.data?.newVersionId)).filter((u) => /song song/.test(u.goal)).length === 2);

  const old = await put(v, { ...u2, audit: undefined }, { goal: "sửa bản cũ" }); // không gửi mốc: kiểm tra riêng nhánh "bản mới hơn"
  t("sửa trên bản cũ đã có bản chốt mới hơn → 409 kèm bản mới nhất", old.s >= 400 && /phiên bản mới hơn/.test(old.d?.message || ""), `${old.s} ${old.d?.message}`);

  // ----- Test case: khoá lạc quan -----
  const arr = (d) => (Array.isArray(d) ? d : d?.testcases ?? d?.items ?? d?.data ?? []);
  const tcs = async (v) => arr((await call(tok, "GET", `/api/testcases/projects/${pid}/testcases?versionId=${v}`)).d?.data);
  let vt = await cur();
  const [tc] = await tcs(vt);
  const t1 = await call(tok, "PUT", `/api/testcases/testcases/${tc._id}`, { title: tc.title + " (A)", base_updated_at: tc.updatedAt });
  t("test case: A lưu với mốc đúng → 200", t1.s === 200, `${t1.s} ${t1.d?.message}`);
  const t2 = await call(tok, "PUT", `/api/testcases/testcases/${tc._id}`, { title: tc.title + " (B)", base_updated_at: tc.updatedAt });
  t("test case: B lưu với mốc cũ → 409", t2.s === 409 && t2.d?.code === "STALE", `${t2.s} ${t2.d?.message}`);
  t("test case: sửa của A còn nguyên", (await tcs(await cur())).some((x) => x.title === tc.title + " (A)"));

  // ----- CSDL: thêm bảng trên bản đã chốt → vào bản nháp, bản chốt không đổi -----
  vt = await cur();
  t("chốt để thử CSDL", (await call(tok, "POST", `/api/versions/${vt}/approve`, { changeType: "minor", comment: "db" })).s === 200);
  const vd = await cur();
  const dbs = (v) => call(tok, "GET", `/api/databases?versionId=${v}`).then((r) => { const d = r.d?.data ?? r.d; return Array.isArray(d) ? d : d?.databases ?? []; });
  const [db0] = await dbs(vd);
  const nt = { name: "smoke_audit", columns: [{ name: "id", type: "INT", is_primary_key: true, is_nullable: false }] };
  const add = await call(tok, "POST", `/api/databases/${db0._id}/tables`, nt);
  t("thêm bảng trên bản chốt → 201", add.s === 201, `${add.s} ${add.d?.message}`);
  const vd2 = await cur();
  t("…tạo bản nháp mới", vd2 !== vd);
  t("…bảng nằm trong CSDL của bản nháp", (await dbs(vd2))[0]?.tables?.some((x) => x.name === "smoke_audit"));
  t("…CSDL của bản đã chốt không đổi", !(await dbs(vd))[0]?.tables?.some((x) => x.name === "smoke_audit"));

  // ----- CSDL: lưu cả danh sách quan hệ với mốc cũ → 409 -----
  const [db1] = await dbs(vd2);
  const r1 = await call(tok, "PUT", `/api/databases/${db1._id}`, { relationships: db1.relationships ?? [], base_updated_at: db1.updatedAt });
  t("CSDL: lưu quan hệ với mốc đúng → 200", r1.s === 200, `${r1.s} ${r1.d?.message}`);
  const r2 = await call(tok, "PUT", `/api/databases/${db1._id}`, { relationships: [], base_updated_at: db1.updatedAt });
  t("CSDL: lưu với mốc cũ → 409", r2.s === 409, `${r2.s} ${r2.d?.message}`);

  // ----- CSDL: hai người sửa CÙNG một bảng (khoá theo bảng, base_rev) -----
  const [db2] = await dbs(await cur());
  const tb = db2.tables.find((x) => x.name === "users") || db2.tables[0];
  const rev0 = tb.rev ?? 0;
  const edit = (desc) => call(tok, "PUT", `/api/databases/${db2._id}/tables/${encodeURIComponent(tb.name)}`, { ...tb, description: desc, base_rev: rev0 });
  const e1 = await edit("A sửa bảng");
  t("bảng: A sửa với rev đúng → 200", e1.s === 200, `${e1.s} ${e1.d?.message}`);
  const e2 = await edit("B sửa bảng");
  t("bảng: B sửa cùng bảng với rev cũ → 409", e2.s === 409 && e2.d?.code === "STALE_TABLE", `${e2.s} ${e2.d?.message}`);
  const [db3] = await dbs(await cur());
  const tb3 = db3.tables.find((x) => x.name === tb.name);
  t("bảng: sửa của A còn nguyên, rev tăng", tb3?.description === "A sửa bảng" && (tb3?.rev ?? 0) === rev0 + 1, JSON.stringify({ d: tb3?.description, rev: tb3?.rev }));
  const others = db3.tables.filter((x) => x.name !== tb.name);
  if (others[0]) {
    const o = await call(tok, "PUT", `/api/databases/${db3._id}/tables/${encodeURIComponent(others[0].name)}`, { ...others[0], description: "B sửa bảng khác", base_rev: others[0].rev ?? 0 });
    t("bảng: B sửa bảng KHÁC → 200 (không bị chặn oan)", o.s === 200, `${o.s} ${o.d?.message}`);
  }
  const par = await Promise.all(["x", "y", "z"].map((k) => edit2(k)));
  async function edit2(k) { return call(tok, "PUT", `/api/databases/${db3._id}/tables/${encodeURIComponent(tb.name)}`, { ...tb3, description: "song song " + k, base_rev: tb3.rev }); }
  t("bảng: 3 lần lưu đồng thời cùng rev → đúng 1 lần thành công, còn lại 409", par.filter((r) => r.s === 200).length === 1 && par.filter((r) => r.s === 409).length === 2, par.map((r) => r.s).join(","));

  // ----- Sơ đồ UML: lưu đồng thời không mất cạnh, không 500 -----
  const vu = await cur();
  const ad = await call(tok, "POST", "/api/activity-diagrams/", { project_id: pid, version_id: vu, name: "Song song" });
  const adId = (ad.d?.data || ad.d)?._id;
  // GET /:id trùng mẫu với GET /:versionId (route lấy danh sách theo phiên bản): đọc qua danh sách
  const getAd = async () => ((await call(tok, "GET", `/api/activity-diagrams/${vu}`)).d?.data ?? []).find((x) => String(x._id) === String(adId));
  const nodes = (await getAd())?.nodes ?? [];
  const [na, nb] = [nodes[0]?._id, nodes[nodes.length - 1]?._id];
  const edgesStart = ((await getAd())?.edges ?? []).length;
  const adds = await Promise.all(Array.from({ length: 6 }, () => call(tok, "POST", `/api/activity-diagrams/${adId}/edges`, { from: na, to: nb })));
  const ok = adds.filter((r) => r.s === 200 || r.s === 201).length;
  t("sơ đồ: 6 lần thêm cạnh đồng thời → chỉ 2xx hoặc 409, không 500", adds.every((r) => [200, 201, 409].includes(r.s)), adds.map((r) => r.s).join(","));
  const edgesAfter = (await getAd())?.edges ?? [];
  const edgesBefore = edgesStart;
  t("sơ đồ: số cạnh = số lần thành công (không mất ghi)", edgesAfter.length === edgesBefore + ok, `edges=${edgesAfter.length} ok=${ok}`);

  await call(tok, "DELETE", `/api/projects/${pid}`);
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
