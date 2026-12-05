// API smoke: bình luận + @nhắc tên trên use case / test case, tuỳ chọn email. Chạy trên backend riêng, DB thử:
// SS_URL=http://localhost:8001 node scripts/api-smoke-comments.cjs   (SELF_REGISTRATION=true, MAIL_ENABLED=false)
const { MongoClient, ObjectId } = require("../node_modules/mongodb");
const SS = process.env.SS_URL || "http://localhost:8000";
let pass = 0, fail = 0;
const t = (n, c, x = "") => { if (c) { pass++; console.log("✓ " + n); } else { fail++; console.log("✗ " + n + (x ? "  → " + x : "")); } };
const call = async (tok, m, p, b) => { const r = await fetch(SS + p, { method: m, headers: { "Content-Type": "application/json", ...(tok ? { Authorization: "Bearer " + tok } : {}) }, body: b === undefined ? undefined : JSON.stringify(b) }); const x = await r.text(); let d; try { d = JSON.parse(x) } catch { d = x } return { s: r.status, d }; };
const sh = (r) => `${r.s} ${typeof r.d === "string" ? r.d.slice(0, 90) : JSON.stringify(r.d).slice(0, 190)}`;

(async () => {
  const mc = await MongoClient.connect(process.env.SS_MONGO || "mongodb://localhost:27017/smartspec_e2e?directConnection=true");
  const db = mc.db();
  const id = Math.random().toString(36).slice(2, 7);
  const reg = async (n) => { const r = await call(null, "POST", "/api/auth/register", { email: `${n}-${id}@example.com`, password: "correct-horse-battery", confirmPassword: "correct-horse-battery" }); return { tok: r.d.data.accessToken, id: r.d.data.sub }; };
  const A = await reg("cmo"), B = await reg("cme"), V = await reg("cmv"), X = await reg("cmx");
  let r = await call(A.tok, "POST", "/api/projects", { name: `Bình luận ${id}`, description: "", language: "vi-VN" });
  const pid = r.d.data._id;
  // thêm thẳng thành viên đã chấp nhận (luồng mời có smoke riêng)
  await db.collection("projects").updateOne({ _id: new ObjectId(pid) }, { $push: { members: { $each: [
    { user_id: new ObjectId(B.id), role: "editor", status: "accepted", invited_by: new ObjectId(A.id) },
    { user_id: new ObjectId(V.id), role: "viewer", status: "accepted", invited_by: new ObjectId(A.id) },
  ] } } });
  const lineage = new ObjectId().toHexString();
  const base = `/api/comments/projects/${pid}/usecase/${lineage}`;

  r = await call(null, "GET", base);
  t("comments need login", r.s === 401, sh(r));
  r = await call(X.tok, "GET", base);
  t("outsider cannot read comments", r.s === 403, sh(r));
  r = await call(A.tok, "GET", `/api/comments/projects/${pid}/nope/${lineage}`);
  t("bad entity → 400", r.s === 400, sh(r));
  r = await call(A.tok, "GET", `/api/comments/projects/${pid}/members`);
  t("mention candidates are the members", r.s === 200 && r.d.data.length === 3 && r.d.data.some((m) => m.id === B.id), sh(r));

  r = await call(A.tok, "POST", base, { body: "  " });
  t("empty comment rejected", r.s === 400, sh(r));
  r = await call(A.tok, "POST", base, { body: "x".repeat(2001) });
  t("too long comment rejected", r.s === 400, sh(r));
  r = await call(A.tok, "POST", base, { body: `@cme xem lại luồng thay thế ${id}`, mentions: [B.id, X.id, A.id], targetName: "Đăng nhập" });
  t("owner comments and mentions", r.s === 201 && r.d.data.body.includes(id), sh(r));
  t("mentions keep only other members", JSON.stringify(r.d.data?.mentions) === JSON.stringify([B.id]), JSON.stringify(r.d.data?.mentions));
  const c1 = r.d.data?.id;
  await new Promise((ok) => setTimeout(ok, 400));
  r = await call(B.tok, "GET", "/api/notifications/me");
  t("mentioned member got a MENTION notification", JSON.stringify(r.d).includes("MENTION") && JSON.stringify(r.d).includes("Đăng nhập"), sh(r));
  r = await call(X.tok, "GET", "/api/notifications/me");
  t("outsider got nothing", !JSON.stringify(r.d).includes("MENTION"), sh(r));

  r = await call(V.tok, "POST", base, { body: "Người xem cũng góp ý được" });
  t("viewer can comment", r.s === 201, sh(r));
  const c2 = r.d.data?.id;
  r = await call(X.tok, "POST", base, { body: "chen ngang" });
  t("outsider cannot comment", r.s === 403, sh(r));

  r = await call(B.tok, "GET", base);
  t("member lists comments in order", r.s === 200 && r.d.data.length === 2 && r.d.data[0].id === c1, sh(r));
  t("only author may edit, owner may delete", r.d.data[0].canEdit === false && r.d.data[0].canDelete === false, sh(r));
  r = await call(A.tok, "GET", `/api/comments/projects/${pid}/usecase/counts`);
  t("counts per lineage", r.s === 200 && r.d.data[lineage] === 2, sh(r));

  r = await call(B.tok, "PATCH", `/api/comments/${c1}`, { body: "sửa trộm" });
  t("non-author cannot edit", r.s === 403, sh(r));
  r = await call(A.tok, "PATCH", `/api/comments/${c1}`, { body: "Đã sửa" });
  t("author edits", r.s === 200 && r.d.data.body === "Đã sửa" && r.d.data.editedAt, sh(r));
  r = await call(B.tok, "DELETE", `/api/comments/${c2}`);
  t("editor cannot delete another's comment", r.s === 403, sh(r));
  r = await call(A.tok, "DELETE", `/api/comments/${c2}`);
  t("owner deletes any comment", r.s === 200, sh(r));
  r = await call(A.tok, "DELETE", `/api/comments/${c2}`);
  t("deleted → 404", r.s === 404, sh(r));
  r = await call(A.tok, "DELETE", "/api/comments/not-an-id");
  t("bad id → 400", r.s === 400, sh(r));

  // ---------------------------------------------------------------- tuỳ chọn email
  r = await call(B.tok, "GET", "/api/users/me/preferences");
  t("email prefs default: all on", r.s === 200 && Array.isArray(r.d.data.emailOff) && r.d.data.emailOff.length === 0, sh(r));
  r = await call(B.tok, "PUT", "/api/users/me/preferences", { emailOff: ["mentions", "bogus"] });
  t("unknown email kind rejected", r.s === 400, sh(r));
  r = await call(B.tok, "PUT", "/api/users/me/preferences", { emailOff: ["mentions", "invites", "mentions"] });
  t("turn off mention + invite emails", r.s === 200 && r.d.data.emailOff.length === 2 && r.d.data.emailOff.includes("invites"), sh(r));
  r = await call(B.tok, "GET", "/api/users/me/preferences");
  t("email prefs persist", r.d.data?.emailOff?.includes("mentions"), sh(r));

  // dọn: xoá dự án thử (thùng rác rồi xoá vĩnh viễn) → bình luận đi theo
  await call(A.tok, "DELETE", `/api/projects/${pid}`);
  await call(A.tok, "DELETE", `/api/projects/${pid}`);
  t("purging the project removes its comments", (await db.collection("spec_comments").countDocuments({ project_id: new ObjectId(pid) })) === 0);
  await mc.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
