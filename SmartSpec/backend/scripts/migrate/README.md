# Gộp dữ liệu hai cơ sở về Lõi ForgeAI

Mục tiêu (giai đoạn 2): Lõi (MongoDB) sở hữu người dùng, dự án, thành viên; module Công việc (PostgreSQL) chỉ tham
chiếu bằng id của Lõi (`users.core_id`, `projects.core_project_id`). Bản đồ chuyển đổi: các bảng liên kết của
ForgeBridge (`project_links`) cộng email cho người dùng.

| Sprint | Việc | Lệnh |
|---|---|---|
| 3 | Chạy thử trên dữ liệu thật, chỉ đọc | `run.ts` (mặc định) |
| 5 | Gộp trên **bản sao**, đối soát | `run.ts --apply` trên bản sao + `--reconcile` |
| 6 | Gộp dữ liệu thật, tắt ForgeBridge | `run.ts --apply` + `--reconcile` |

## Chạy thử

```sh
cd SmartSpec/backend
npx ts-node --transpile-only scripts/migrate/run.ts \
  --mongo "mongodb://localhost:27017/smartspec?replicaSet=rs0" \
  --pg "postgres://workhub:workhub@localhost:5433/workhub" \
  --bridge-db ../../ForgeBridge/data/bridge.db --out ./migrate-out --reconcile --save-snapshot
```

Kết quả trong `migrate-out/` (đã git-ignore): `report.md` (người đọc), `plan.json`, `reconcile.json`,
`snapshot.json` (không chứa hash mật khẩu; dùng lại bằng `--snapshot`). Mã thoát 2 = còn xung đột cần xử lý tay.

## Thực thi (sprint 5 trên bản sao, sprint 6 thật)

```sh
# 1. sao lưu: mongodump + pg_dump (WorkHub/scripts/backup.sh); 2. dừng ForgeBridge; 3. chạy:
WORK_API_URL=http://localhost:8080 INTEGRATION_KEY=<INTEGRATION_WEBHOOK_SECRET của WorkHub> npx ts-node --transpile-only scripts/migrate/run.ts --mongo … --pg … --bridge-db … --out ./migrate-out   --apply --i-have-a-backup
```

Dừng ngay nếu còn xung đột (trừ khi `--accept-conflicts`). Sau khi ghi, script đọc lại cả hai CSDL và đối soát
(`reconcile-after.json`, mã thoát 3 nếu còn lệch). Chạy lại an toàn: kế hoạch được lập lại từ trạng thái hiện tại.
Mật khẩu tạm cho tài khoản không mang được mật khẩu: `temporary-passwords.csv` (gửi rồi xoá).

## Luật gộp (`plan.ts`, có test)

- **Người dùng** khớp theo email (không phân biệt hoa thường). Có ở cả hai → liên kết (`core_id`); mật khẩu bên Công
  việc **mới hơn** thì Lõi nhận hash đó (bcrypt `{bcrypt}$2a$…` dùng được ở Node khi bỏ tiền tố). Chỉ ở Công việc →
  tạo ở Lõi với hash cũ (người dùng giữ mật khẩu); hash không mang được → mật khẩu tạm + bắt đổi. Tài khoản đã xoá
  (`@deleted.invalid`) bỏ qua. Chỉ ở Lõi → không làm gì (Công việc tự tạo khi dùng token Lõi).
- **Dự án**: cặp từ `core_project_id`/`work_link` (đã gộp trước đó) rồi bảng của Bridge. Chỉ ở Lõi (không trong
  thùng rác) → tạo dự án Công việc; chỉ ở Công việc → tạo dự án Lõi, chủ = người tạo bên Công việc, giữ trạng thái lưu trữ.
- **Thành viên**: hợp của hai bên theo email, chỉ thành viên đã chấp nhận. Vai trò Công việc → Lõi: STAKEHOLDER = Xem,
  còn lại = Thành viên (editor); Lõi → Công việc: owner = PROJECT_MANAGER, editor = DEVELOPER, viewer = STAKEHOLDER.
  Không bao giờ hạ vai trò; nâng thì ghi `raise-core-role`.
- **Xung đột** (không đoán, phải xử lý tay): email trùng ở Lõi, `core_id` trỏ sai, liên kết Bridge mồ côi, một dự án gắn
  hai nơi, mật khẩu không mang được.
- **Đối soát** (`reconcile`): mọi người dùng Công việc còn sống có `core_id` cùng email, mọi dự án có cặp, thành viên
  hai bên trùng nhau. Sau khi gộp phải rỗng.
