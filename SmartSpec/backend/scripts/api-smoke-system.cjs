// API smoke: tiện ích hệ thống (thông báo chung, lỗi giao diện, tình trạng, xuất CSV). Chạy trên backend riêng, DB thử:
// SS_URL=http://localhost:8001 node scripts/api-smoke-system.cjs   (cần e2e-admin@example.test là ADMIN trong DB thử)
const SS = process.env.SS_URL || "http://localhost:8000";
const ADMIN = { email: process.env.SS_ADMIN_EMAIL || "e2e-admin@example.test", password: process.env.SS_ADMIN_PASSWORD || "correct-horse-battery" };
let pass = 0, fail = 0;
const t = (n, c, x = "") => { if (c) { pass++; console.log("✓ " + n); } else { fail++; console.log("✗ " + n + (x ? "  → " + x : "")); } };
const call = async (tok, m, p, b) => { const r = await fetch(SS + p, { method: m, headers: { "Content-Type": "application/json", ...(tok ? { Authorization: "Bearer " + tok } : {}) }, body: b === undefined ? undefined : JSON.stringify(b) }); const x = await r.text(); let d; try { d = JSON.parse(x) } catch { d = x } return { s: r.status, d, h: r.headers }; };
const sh = (r) => `${r.s} ${typeof r.d === "string" ? r.d.slice(0, 90) : JSON.stringify(r.d).slice(0, 190)}`;

(async () => {
  const id = Math.random().toString(36).slice(2, 7);
  const r0 = await call(null, "POST", "/api/auth/register", { email: `=sys-${id}@example.com`.replace("=", ""), password: "correct-horse-battery", confirmPassword: "correct-horse-battery" });
  const U = { tok: r0.d.data.accessToken, id: r0.d.data.sub };
  const A = { tok: (await call(null, "POST", "/api/auth/login", ADMIN)).d?.data?.accessToken };
  t("admin login", !!A.tok);

  // ---------------------------------------------------------------- thông báo chung
  let r = await call(U.tok, "POST", "/api/system/admin/announcements", { title: "x" });
  t("non-admin cannot post announcements", r.s === 403, sh(r));
  r = await call(A.tok, "POST", "/api/system/admin/announcements", { title: "" });
  t("title required", r.s === 400, sh(r));
  r = await call(A.tok, "POST", "/api/system/admin/announcements", { title: "x", startsAt: "2030-01-02", endsAt: "2030-01-01" });
  t("end before start rejected", r.s === 400, sh(r));
  r = await call(A.tok, "POST", "/api/system/admin/announcements", { title: `Bảo trì ${id}`, body: "22:00", level: "warning" });
  t("admin posts an announcement", r.s === 201 && r.d.data.level === "warning", sh(r));
  const annId = r.d.data?.id;
  r = await call(A.tok, "POST", "/api/system/admin/announcements", { title: `Hẹn giờ ${id}`, startsAt: new Date(Date.now() + 86400000).toISOString() });
  const futureId = r.d.data?.id;
  r = await call(A.tok, "POST", "/api/system/admin/announcements", { title: `Chỉ gói X ${id}`, planIds: ["6a0000000000000000000000"] });
  const planOnlyId = r.d.data?.id;
  r = await call(U.tok, "GET", "/api/system/announcements");
  const titles = (r.d.data ?? []).map((a) => a.title);
  t("user sees the live announcement", r.s === 200 && titles.includes(`Bảo trì ${id}`), sh(r));
  t("scheduled one is not shown yet", !titles.includes(`Hẹn giờ ${id}`), JSON.stringify(titles));
  t("plan-targeted one is hidden from other plans", !titles.includes(`Chỉ gói X ${id}`), JSON.stringify(titles));
  r = await call(A.tok, "PATCH", `/api/system/admin/announcements/${annId}`, { active: false });
  t("admin turns it off", r.s === 200 && r.d.data.active === false, sh(r));
  r = await call(U.tok, "GET", "/api/system/announcements");
  t("turned-off announcement disappears", !(r.d.data ?? []).some((a) => a.id === annId), sh(r));
  r = await call(A.tok, "PATCH", `/api/system/admin/announcements/${annId}`, { endsAt: "2000-01-01" });
  t("patch keeps end-after-start rule", r.s === 400, sh(r));
  for (const x of [annId, futureId, planOnlyId]) await call(A.tok, "DELETE", `/api/system/admin/announcements/${x}`);
  r = await call(A.tok, "DELETE", `/api/system/admin/announcements/${annId}`);
  t("deleted → 404", r.s === 404, sh(r));

  // ---------------------------------------------------------------- lỗi giao diện
  r = await call(null, "POST", "/api/system/client-errors", { message: "x" });
  t("client errors need login", r.s === 401, sh(r));
  r = await call(U.tok, "POST", "/api/system/client-errors", { message: "" });
  t("empty error rejected", r.s === 400, sh(r));
  const err = { message: `TypeError: cannot read 'name' ${id} of undefined at 12`, stack: `TypeError\n    at foo (http://x/assets/Home-AbCd1234.js:10:5)`, source: "vue", page: "/dashboard" };
  r = await call(U.tok, "POST", "/api/system/client-errors", err);
  t("browser reports an error", r.s === 202, sh(r));
  // cùng lỗi, khác dòng/cột và mã băm bản build → gộp
  await call(U.tok, "POST", "/api/system/client-errors", { ...err, message: err.message.replace("12", "99"), stack: err.stack.replace("AbCd1234", "ZzZz9999").replace("10:5", "11:7") });
  r = await call(A.tok, "GET", "/api/system/admin/client-errors");
  const grp = (r.d.data ?? []).filter((e) => e.message.includes(id));
  t("same error is grouped (count 2, 1 user)", grp.length === 1 && grp[0].count === 2 && grp[0].users === 1, JSON.stringify(grp));
  r = await call(U.tok, "GET", "/api/system/admin/client-errors");
  t("non-admin cannot list errors", r.s === 403, sh(r));
  r = await call(A.tok, "DELETE", `/api/system/admin/client-errors/${grp[0]?.id}`);
  t("admin dismisses an error group", r.s === 200, sh(r));

  // ---------------------------------------------------------------- tình trạng, CSV
  r = await call(A.tok, "GET", "/api/system/admin/health");
  const ids = (r.d.data?.checks ?? []).map((c) => c.id);
  t("health lists every component", r.s === 200 && ["mongo", "redis", "work", "bridge", "ai", "mail"].every((x) => ids.includes(x)), sh(r));
  t("mongo is up", r.d.data?.checks.find((c) => c.id === "mongo")?.status === "up", sh(r));
  r = await call(U.tok, "GET", "/api/system/admin/health");
  t("non-admin cannot see health", r.s === 403, sh(r));
  // tên bắt đầu bằng "=" phải được vô hiệu hoá trong CSV (chặn công thức Excel)
  const { MongoClient, ObjectId } = require("../node_modules/mongodb");
  const mc = await MongoClient.connect(process.env.SS_MONGO || "mongodb://localhost:27017/smartspec_e2e?directConnection=true");
  await mc.db().collection("users").updateOne({ _id: new ObjectId(U.id) }, { $set: { name: '=HYPERLINK("x")' } });
  await mc.close();
  const raw = await fetch(SS + "/api/system/admin/export/users.csv", { headers: { Authorization: "Bearer " + A.tok } });
  const bytes = new Uint8Array(await raw.arrayBuffer());
  const csv = new TextDecoder().decode(bytes); // TextDecoder bỏ BOM → kiểm tra BOM trên byte thô
  t("CSV export: UTF-8 BOM, header, the new user", raw.status === 200 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf && csv.includes("\"Email\"") && csv.includes(`sys-${id}@example.com`), String(raw.status));
  const line = csv.split("\n").find((l) => l.includes(`sys-${id}`)) ?? "";
  t("CSV export: a name starting with = is neutralised", line.startsWith(`"'=HYPERLINK`) && !/(^|,)"[=+@]/m.test(csv), line);
  r = await call(U.tok, "GET", "/api/system/admin/export/users.csv");
  t("non-admin cannot export", r.s === 403, sh(r));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
