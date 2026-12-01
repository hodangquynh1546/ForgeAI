# Chuyển đổi giai đoạn 2: gộp dữ liệu thật, tắt ForgeBridge

Cổng 2 đạt khi dữ liệu thật đã gộp và đối soát khớp, ForgeBridge tắt, task trỏ tới use case. Mọi bước dưới đây đã có
công cụ trong repo; chỉ chạy trên dữ liệu thật **sau** một lần diễn tập trên bản sao (`rehearse.sh`) cho kết quả khớp.

## 0. Trước ngày chuyển (sprint 5)

- [ ] Diễn tập trên bản sao: `SmartSpec/backend/scripts/migrate/rehearse.sh` → mã 0, `reconcile-after.json` rỗng.
- [ ] Xử lý tay mọi xung đột trong `report.md` (email trùng, liên kết mồ côi). Chạy lại diễn tập tới khi sạch.
- [ ] Thông báo người dùng: khoảng 30 phút chỉ đọc; tài khoản không mang được mật khẩu sẽ nhận mật khẩu tạm.
- [ ] Bản build mới nhất của Lõi + module Công việc đã lên môi trường (migration V26–V29 chạy khi khởi động).

## 1. Ngày chuyển

| # | Việc | Lệnh / nơi làm | Kiểm tra |
|---|---|---|---|
| 1 | Bật chế độ chỉ đọc (ẩn nút ghi ở giao diện hoặc chặn ở gateway trừ `GET`) | gateway | thử tạo task → bị chặn |
| 2 | Dừng ForgeBridge | `docker compose stop bridge` | `/v1/...` không còn trả lời |
| 3 | Sao lưu cả hai CSDL | `mongodump --archive=core-<ngày>.gz --gzip`, `WorkHub/scripts/backup.sh` | file dump tồn tại, kích thước hợp lý |
| 4 | Chạy gộp | `run.ts --apply --i-have-a-backup` (xem `scripts/migrate/README.md`) | mã thoát 0 |
| 5 | Đối soát | `reconcile-after.json` | rỗng |
| 6 | Đổi cấu hình Lõi: `WORKHUB_ENABLED=false`, `CORE_EVENTS_ENABLED=true`, `INTEGRATION_KEY`, `WORK_API_URL` | `.env` của Lõi | `/api/admin/system/info` → `workhubIntegration: false` |
| 7 | Đổi cấu hình Công việc: bỏ `INTEGRATION_WEBHOOK_URL`, `INTEGRATION_IDENTITY_URL`; giữ `INTEGRATION_WEBHOOK_SECRET` = `INTEGRATION_KEY`; đặt `CORE_JWT_SECRET`, `SELF_REGISTRATION=false` | `.env` của Công việc | log không còn gửi webhook |
| 8 | Khởi động lại Lõi + Công việc | compose | `/api/health`, `/wh/actuator/health` |
| 9 | Đồng bộ lại toàn bộ một lần | `POST /api/admin/core-events/resync` (Admin) | `GET /api/admin/core-events` → `pending` về 0, `failing` = 0 |
| 10 | Kiểm tra tay (bên dưới) | web | tất cả đạt |
| 11 | Tắt chế độ chỉ đọc | gateway | |

Kiểm tra tay sau khi bật lại:

- Đăng nhập bằng một tài khoản cũ của WorkHub (mật khẩu cũ) và một tài khoản cũ của SmartSpec.
- Mở một dự án đã liên kết: tab Công việc hiện backlog, huy hiệu tiến độ use case hiện đúng trạng thái.
- Tạo dự án mới ở Lõi → vài giây sau có dự án tương ứng ở Công việc (`work_link`).
- Thêm/bớt thành viên ở Lõi → danh sách thành viên ở Công việc đổi theo.
- Khoá một tài khoản thử → phiên Web và Công việc của nó bị đăng xuất ngay.
- Sửa một use case, chốt phiên bản → task gắn use case đó có cờ "Yêu cầu đã thay đổi".
- Claude Code: `claude mcp add --transport http smartspec <địa chỉ>/mcp/smartspec --header "Authorization: Bearer ssp_…"`,
  gọi `smartspec_list_projects`.

## 2. Quay lại (nếu bước 4–10 hỏng)

1. Dừng Lõi + Công việc.
2. Khôi phục hai bản sao lưu ở bước 3 (`mongorestore --drop`, `WorkHub/scripts/restore.sh`).
3. Trả cấu hình bước 6–7 về cũ (`WORKHUB_ENABLED=true`, `CORE_EVENTS_ENABLED=false`, webhook/identity trỏ Bridge).
4. Khởi động ForgeBridge, Lõi, Công việc. Hệ thống trở về trạng thái trước bước 1.

## 3. Những gì ForgeBridge từng làm và nay ở đâu

| Việc của Bridge | Sau khi tắt |
|---|---|
| Liên kết tài khoản, SSO sang WorkHub | Token Lõi dùng chung (S1), không cần liên kết |
| Đồng bộ dự án/thành viên hai chiều | Lõi sở hữu, sự kiện một chiều (S4) |
| Tiến độ use case (huy hiệu, tab Tasks) | Lõi đọc thẳng task có `usecase_id` ở Công việc (`work/domain/progress.ts`) |
| Đổi trạng thái task từ tab Tasks | Lõi gọi Công việc bằng token của người dùng |
| Bình luận "đặc tả đã đổi" trên story | Cờ "Yêu cầu đã thay đổi" kèm diff (S5) |
| MCP cho Claude Code | Trong Lõi: `/mcp/smartspec` (S6) |
| Tạo story cho mỗi use case mới | Nút "Tạo story cho N use case" ở tab Theo use case (`POST /api/work/projects/:id/usecase-stories`, không cần AI), hoặc AI chia task (Lập kế hoạch) |
| Đẩy tài liệu thiết kế (SRS, sơ đồ, ERD) sang tab Tài liệu | Lõi tự đẩy (`work/domain/designSync.ts`, 15 giây sau khi đặc tả đổi), cùng `externalRef` với Bridge nên tài liệu cũ được cập nhật tiếp, không tạo trùng |
| Test case thất bại → Bug | Báo cáo CI (sprint 13) → nút "Tạo Bug" ở tab Kiểm thử, gắn use case theo mã test case |
| Webhook GitHub PR → trạng thái task | Thay bằng GitHub App (sprint 10) |

Ba dòng in đậm là tính năng thật sự dừng trong khoảng sprint 6 → 9/13. Nếu chủ dự án không chấp nhận khoảng trống đó,
giữ ForgeBridge thêm (đúng phương án dự phòng "Gộp dữ liệu lệch" của kế hoạch) nhưng **chỉ bật đẩy một chiều**
(`docker compose --profile legacy-bridge up bridge`, Lõi `WORKHUB_ENABLED=true`, `CORE_EVENTS_ENABLED=false`).
