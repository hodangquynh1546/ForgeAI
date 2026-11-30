/**
 * Gộp dữ liệu hai cơ sở về Lõi ForgeAI — CHẠY THỬ (sprint 3): chỉ đọc, ghi ra kế hoạch và báo cáo, không sửa dữ liệu.
 *
 *   npx ts-node --transpile-only scripts/migrate/run.ts \
 *     --mongo "mongodb://localhost:27017/smartspec?replicaSet=rs0" \
 *     --pg "postgres://workhub:workhub@localhost:5433/workhub" \
 *     --bridge-db ../../ForgeBridge/data/bridge.db \
 *     --out ./migrate-out
 *
 *   --snapshot file.json   đọc ảnh chụp đã lưu thay vì nối CSDL (đối soát lại, chạy offline)
 *   --save-snapshot        lưu snapshot.json cạnh báo cáo (KHÔNG chứa hash mật khẩu)
 *   --reconcile            in danh sách sai khác giữa hai bên (sau khi gộp phải rỗng)
 *   --apply --i-have-a-backup   THỰC HIỆN kế hoạch (Lõi ghi Mongo; Công việc qua /api/integrations/core/events,
 *                          cần WORK_API_URL + INTEGRATION_KEY), rồi đọc lại và đối soát. Ghi nhật ký apply-journal.jsonl.
 *                          Dừng khi còn xung đột, trừ khi thêm --accept-conflicts.
 *
 * Kết quả: <out>/plan.json (máy đọc), <out>/report.md (người đọc). Mã thoát 0; 2 khi có xung đột cần xử lý tay.
 */
import "dotenv/config";
import fs from "fs";
import path from "path";
import { buildPlan, reconcile, renderReport, Snapshot } from "./plan";
import { readSnapshot } from "./sources";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const flag = (name: string) => process.argv.includes(`--${name}`);

/** Ảnh chụp không mang hash mật khẩu ra khỏi CSDL; chỉ giữ cờ "có hash bcrypt dùng được". */
function redact(s: Snapshot): Snapshot {
  return {
    ...s,
    coreUsers: s.coreUsers.map((u) => ({ ...u, passwordHash: u.passwordHash ? "[redacted]" : null })),
    workUsers: s.workUsers.map((u) => ({ ...u, passwordHash: /^\{bcrypt\}\$2|^\$2/.test(u.passwordHash) ? "{bcrypt}$2a$10$" + "x".repeat(53) : "[redacted]" })),
  };
}

async function main() {
  const out = arg("out") ?? "./migrate-out";
  let snapshot: Snapshot;
  const from = arg("snapshot");
  if (from) {
    snapshot = JSON.parse(fs.readFileSync(from, "utf8"));
  } else {
    const mongo = arg("mongo") ?? process.env.MONGO_URI;
    const pg = arg("pg") ?? process.env.WORK_DB_URL;
    if (!mongo || !pg) {
      console.error("Cần --mongo và --pg (hoặc MONGO_URI, WORK_DB_URL), hoặc --snapshot");
      process.exit(64);
    }
    snapshot = await readSnapshot({ mongo, pg, bridgeDb: arg("bridge-db") });
  }

  const plan = buildPlan(snapshot);
  fs.mkdirSync(out, { recursive: true });
  // plan.json không chứa hash mật khẩu: chỉ đánh dấu có/không
  const safePlan = { ...plan, users: plan.users.map((u: any) => ("passwordHash" in u ? { ...u, passwordHash: u.passwordHash ? "bcrypt" : null } : u)) };
  fs.writeFileSync(path.join(out, "plan.json"), JSON.stringify(safePlan, null, 2));
  const header = [`Chạy thử lúc ${new Date().toISOString()}. Không có dữ liệu nào bị sửa.`];
  if (flag("reconcile")) {
    const issues = reconcile(snapshot);
    header.push("", `### Đối soát: ${issues.length ? `${issues.length} sai khác` : "khớp"}`, "", ...issues.slice(0, 200).map((i) => `- ${i}`));
    fs.writeFileSync(path.join(out, "reconcile.json"), JSON.stringify(issues, null, 2));
  }
  fs.writeFileSync(path.join(out, "report.md"), renderReport(plan, "Kế hoạch gộp dữ liệu Lõi ↔ Công việc", header));
  if (flag("save-snapshot")) fs.writeFileSync(path.join(out, "snapshot.json"), JSON.stringify(redact(snapshot), null, 2));

  console.log(JSON.stringify(plan.stats, null, 2));
  console.log(`→ ${path.join(out, "report.md")}`);

  if (flag("apply")) {
    if (from) { console.error("--apply cần nối CSDL thật (không dùng --snapshot)"); process.exit(64); }
    if (!flag("i-have-a-backup")) { console.error("--apply ghi dữ liệu: sao lưu cả hai CSDL rồi thêm --i-have-a-backup"); process.exit(64); }
    if (plan.conflicts.length && !flag("accept-conflicts")) { console.error(`Còn ${plan.conflicts.length} xung đột (report.md). Xử lý tay hoặc thêm --accept-conflicts.`); process.exit(2); }
    const { applyPlan, connectCore, disconnectCore, writeTemporaryPasswords } = await import("./apply");
    const journal = path.join(out, "apply-journal.jsonl");
    await connectCore(arg("mongo") ?? process.env.MONGO_URI!);
    try {
      const r = await applyPlan(plan, snapshot, (e) => fs.appendFileSync(journal, JSON.stringify(e) + "\n"));
      writeTemporaryPasswords(out, r.temporary);
      console.log(`Đã ghi ${r.coreWrites} thay đổi ở Lõi; ${r.workFailures} lỗi phía Công việc (xem ${journal}).`);
    } finally {
      await disconnectCore();
    }
    const after = await readSnapshot({ mongo: arg("mongo") ?? process.env.MONGO_URI!, pg: arg("pg") ?? process.env.WORK_DB_URL!, bridgeDb: arg("bridge-db") });
    const issues = reconcile(after);
    fs.writeFileSync(path.join(out, "reconcile-after.json"), JSON.stringify(issues, null, 2));
    console.log(issues.length ? `Đối soát sau khi gộp: ${issues.length} sai khác (reconcile-after.json)` : "Đối soát sau khi gộp: khớp");
    process.exit(issues.length ? 3 : 0);
  }
  process.exit(plan.conflicts.length ? 2 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
