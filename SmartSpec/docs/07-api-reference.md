# 07. Danh Mục API Endpoints & WebSocket Events (API Reference)

Tất cả các API được phục vụ từ Backend tại Base URL: `http://localhost:8000/api`.

Yêu cầu Header đối với các Private Endpoints:
```http
Authorization: Bearer <accessToken>
Content-Type: application/json
```

---

## 1. Phân hệ Xác thực & Tài khoản (`/api/auth`)

Một tài khoản dùng chung cho SmartSpec và WorkHub (xem CLAUDE.md mục 10).

| Phương thức | Endpoint | Yêu cầu Auth | Mô tả chức năng |
| :--- | :--- | :---: | :--- |
| `POST` | `/api/auth/register` | Không | Đăng ký bằng `email`, `password`, `confirmPassword` (mật khẩu 8–72 byte); trả phiên đăng nhập + `emailVerified` |
| `POST` | `/api/auth/login` | Không | Đăng nhập (`401 INVALID_CREDENTIALS` nếu sai); `isTwoFactorEnabled` → tiếp tục `verify-otp` |
| `POST` | `/api/auth/logout` | Có | Đăng xuất, hủy phiên (`refresh_token` hoặc `refreshToken`) |
| `POST` | `/api/auth/token` | Không | Cấp lại accessToken/refreshToken (trả cả camelCase và snake_case) |
| `POST` | `/api/auth/forgot-password` | Không | Gửi liên kết đặt lại mật khẩu (luôn trả cùng một thông báo) |
| `POST` | `/api/auth/reset-password?token=` | Không | Đặt lại mật khẩu (`newPassword`, `confirmNewPassword`), đăng xuất mọi phiên |
| `POST` | `/api/auth/resend-verification` | Có | Gửi lại email xác thực |
| `POST` | `/api/auth/verify-email` | Không | Xác thực email bằng `token` |
| `POST` | `/api/auth/verify-otp` | Không | Xác minh mã OTP 6 số (2FA) |
| `POST` | `/api/auth/toggle-2fa` | Có | Bật/tắt xác thực 2 lớp |
| `GET` | `/api/auth/me` | Có | Hồ sơ hiện tại (có `email_verified`) |
| `GET` | `/api/auth/google/oauth` | Không | Đăng nhập bằng Google |

## 2. Phân hệ Dự án & Phiên bản (`/api/projects` & `/api/versions`)

| Phương thức | Endpoint | Yêu cầu Auth | Mô tả chức năng |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/projects/myproject` | Có | Lấy danh sách các dự án thuộc sở hữu của user |
| `POST` | `/api/projects` | Có | Tạo mới một dự án đặc tả |
| `GET` | `/api/projects/:projectId` | Có | Lấy chi tiết thông tin dự án |
| `PUT` | `/api/projects/:projectId` | Có | Cập nhật thông tin dự án (tên, mô tả, ngôn ngữ) |
| `DELETE` | `/api/projects/:projectId` | Có | Xóa mềm dự án vào thùng rác (soft delete) |
| `POST` | `/api/projects/:projectId/restore`| Có | Khôi phục dự án từ thùng rác |
| `GET` | `/api/projects/recent` | Có | Lấy danh sách dự án truy cập gần đây |
| `GET` | `/api/projects/shared` | Có | Lấy danh sách dự án được người khác chia sẻ |
| `GET` | `/api/projects/trashed` | Có | Lấy danh sách dự án trong thùng rác |
| `POST` | `/api/projects/:projectId/share` | Có | Mời thành viên tham gia dự án qua email |
| `GET` | `/api/projects/versions/:versionId/status`| Có | Trạng thái xử lý AI của version (chỉ thành viên dự án, người ngoài nhận 403) |
| `GET` | `/api/logs/project?project_id=` | Có | Nhật ký của một dự án (thành viên; viewer/editor chỉ thấy một số hành động, owner thấy hết) |
| `GET` | `/api/logs/user-activity` | Có | Nhật ký của chính người gọi (kèm `project_id` thì lọc theo dự án, phải là thành viên) |
| `GET` | `/api/logs/output?target_type=&project_id=` | Có | Log sinh/sửa dữ liệu đầu ra; thiếu `project_id` chỉ ADMIN được gọi (400 với người thường) |
| `POST` | `/api/versions/:versionId/bump` | Có | Tạo phiên bản mới kế thừa phiên bản cũ |

---

## 3. Phân hệ Phân tích Đa Nguồn & Orchestration (`/api/orchestrate` & `/api/input`)

| Phương thức | Endpoint | Payload / Params | Mô tả chức năng |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/orchestrate/run` | `multipart/form-data`<br>- `projectId`, `versionId`<br>- `files` (array)<br>- `rawText`<br>- `mode` ("full" \| "incremental")<br>- `language` ("vi-VN" \| "en-US") | Kích hoạt toàn bộ pipeline bóc tách đa nguồn và sinh Use Case |
| `POST` | `/api/input/upload` | `multipart/form-data`: files | Upload file đầu vào độc lập |
| `POST` | `/api/handle_extraction/extract` | `multipart/form-data`: files | Kiểm tra bóc tách nội dung thô từ file mà chưa qua LLM |
| `POST` | `/api/handle_audio/transcribe` | `audio` file | Test riêng bộ nhận dạng giọng nói Whisper |
| `POST` | `/api/handle_image/ocr` | `image` file | Test riêng bộ nhận dạng chữ viết OCR |
| `POST` | `/api/handle_docx/read` | `docx` file | Test riêng bộ bóc tách file Word |
| `POST` | `/api/handle_pdf/read` | `pdf` file | Test riêng bộ bóc tách file PDF |

---

## 4. Phân hệ Quản lý Use Case (`/api/usecaseManagement`)

| Phương thức | Endpoint | Mô tả chức năng |
| :--- | :--- | :--- |
| `GET` | `/api/usecaseManagement/:versionId` | Lấy danh sách Use Cases và các xung đột của version |
| `POST` | `/api/usecaseManagement/:versionId` | Thêm mới thủ công một Use Case |
| `PUT` | `/api/usecaseManagement/:versionId/:usecaseId` | Cập nhật thông tin chi tiết một Use Case |
| `DELETE` | `/api/usecaseManagement/:versionId/:usecaseId` | Xóa một Use Case khỏi version |
| `POST` | `/api/usecaseManagement/:versionId/conflicts/resolve` | Giải quyết xung đột (override, keep, merge) |

---

## 5. Phân hệ Sơ đồ UML (`/api/usecase-diagram`, `/api/sequence-diagram`, `/api/activity-diagrams`)

| Phương thức | Endpoint | Mô tả chức năng |
| :--- | :--- | :--- |
| `POST` | `/api/usecase-diagram/generate` | Sinh Use Case Diagram từ danh sách Use Case đã duyệt |
| `GET` | `/api/usecase-diagram/:versionId` | Lấy dữ liệu Use Case Diagram (nodes, edges, mermaid/plantuml) |
| `POST` | `/api/sequence-diagram/generate` | Sinh Sequence Diagram cho một Use Case cụ thể |
| `GET` | `/api/sequence-diagram/:versionId` | Lấy danh sách các Sequence Diagram |
| `POST` | `/api/activity-diagrams/generate` | Sinh Activity Diagram (Swimlanes, Decision nodes) |
| `GET` | `/api/activity-diagrams/:versionId` | Lấy dữ liệu sơ đồ Activity Diagram |

---

## 6. Phân hệ Cơ sở Dữ liệu & ERD (`/api/databases`)

| Phương thức | Endpoint | Mô tả chức năng |
| :--- | :--- | :--- |
| `POST` | `/api/databases/generate` | AI suy luận và sinh cấu trúc CSDL từ Use Cases |
| `GET` | `/api/databases/:versionId` | Lấy cấu trúc CSDL hiện tại (bảng, cột, quan hệ) |
| `POST` | `/api/databases/:databaseId/tables` | Thêm bảng mới vào sơ đồ |
| `PUT` | `/api/databases/:databaseId/tables/:tableId` | Sửa thông tin bảng và danh sách cột |
| `DELETE` | `/api/databases/:databaseId/tables/:tableId` | Xóa bảng khỏi sơ đồ |
| `POST` | `/api/databases/:databaseId/relationships` | Tạo mối quan hệ giữa 2 bảng |
| `PUT` | `/api/databases/:databaseId/positions` | Lưu tọa độ `(x, y)` kéo thả các bảng trên Canvas |

---

## 7. Phân hệ Kịch bản Kiểm thử (`/api/testcases`)

| Phương thức | Endpoint | Mô tả chức năng |
| :--- | :--- | :--- |
| `POST` | `/api/testcases/generate` | AI sinh bộ Test Cases từ Use Cases và cấu trúc CSDL |
| `GET` | `/api/testcases/:versionId` | Lấy danh sách Test Cases của version |
| `POST` | `/api/testcases` | Tạo thủ công một Test Case mới |
| `PUT` | `/api/testcases/:id` | Cập nhật thông tin chi tiết một Test Case |
| `DELETE` | `/api/testcases/:id` | Xóa Test Case |
| `POST` | `/api/testcases/:id/execute` | Đánh dấu kết quả chạy kiểm thử (Pass/Fail/Blocked) |
| `GET` | `/api/testcases/:versionId/export` | Xuất file báo cáo: query `?format=excel|csv|pdf|json` |

---

## 8. Danh mục WebSocket Events (Socket.IO)

### Client gửi lên Server (Emit):
- `notification`: Đăng ký nhận thông báo cá nhân (`socket.emit('notification', userId)`).
- `join_project`: Gia nhập phòng dự án để cộng tác realtime (`socket.emit('join_project', projectId)`).
- `join_system_logs`: Gia nhập phòng stream log hệ thống (dành cho Admin).

### Server phát xuống Client (Listen):
- `presence_update`: Danh sách thành viên đang online trong dự án.
- `progress_update`: Tiến trình phân tích AI (stage, percentage 0-100%).
- `usecase_updated`: Thông báo Use Case vừa được thêm/sửa/xóa.
- `version_updated`: Thông báo phiên bản mới đã được tạo/cập nhật.
- `log_event`: Dòng log mới phát sinh từ dự án hoặc hệ thống.

---

## 9. Admin API

Tất cả cần vai trò `ADMIN`. `GET /api/admin/dashboard/stats`, `GET /api/admin/dashboard/activities`, `GET /api/admin/system/info`, `GET /api/admin/system/logs`; người dùng: `POST /api/users` (tạo tài khoản), `PATCH /api/users/:id/status {active}`, `POST /api/users/bulk-action {userIds, action: activate|deactivate|delete}` (không tự khóa/xóa chính mình), cùng các route cũ (`GET/PATCH/DELETE /api/users/:id`, `search`, `filter`, `reset-password/:id`). Người dùng thường: `PATCH /api/users/update-profile`, `POST /api/users/change-password`, `POST /api/users/change-email` (chuẩn hóa chữ thường, đánh dấu chưa xác thực, hủy liên kết WorkHub cũ).

**Giới hạn AI và mức dùng theo tài khoản** (ADMIN, `features/admin/`, logic ở `ai_gateway/domain/userPolicy.ts` + `admin/domain/userReport.ts`):
- `GET /api/admin/users-usage?period=day|week|month` → `{ <userId>: {calls, failed, tokens, costUsd, runs, tasks, limited} }`.
- `GET /api/admin/users/:id/overview?period=` → `policy`, `periods.{day,week,month}`, `projects[]` (vai trò, `aiAllowed`, mức dùng, `runs`/`tasks`), `features[]`, `daily[30]`, `recentRuns[10]`.
- `GET /api/admin/users/:id/work-tasks?period=` → task được giao ở module Công việc theo dự án (`open`, `inProgress`, `done`, `doneInPeriod`, `overdue`, `blocked`); Lõi đọc thay người dùng bằng token Lõi ngắn hạn `sid = system:admin-report`; `{available:false, reason}` khi không đọc được.
- `GET/PUT /api/admin/users/:id/ai-policy` body `{aiEnabled, projectScope: "all"|"list", projectIds[], limits: {day|week|month: {calls, tokens, cost_usd, runs}}, note}` (null/trống = không giới hạn; 400 khi số âm, danh sách dự án rỗng hoặc dự án không tồn tại). Ghi nhật ký `update_user`.
- Ép ở máy chủ: Cổng AI `complete()` (mọi tính năng AI phía server; thiếu `userId` thì lấy người gọi của request qua `shared/requestContext.ts`), proxy của agent (`/api/ai/proxy`) và `POST /api/ai-runs/projects/:id` (đếm 1 task). Bị chặn → `403` với `code` `AI_DISABLED` | `AI_PROJECT_NOT_ALLOWED` | `AI_USER_LIMIT` và câu tiếng Việt; lượt bị chặn được ghi vào `api_usages` (`status: failed`). Kỳ tính theo giờ Việt Nam, tuần bắt đầu thứ Hai. Cộng thêm với hạn mức tháng của nhóm tài nguyên.
- Người dùng xem giới hạn của mình: `GET /api/ai/me/usage` có thêm `personal: {aiEnabled, projectScope, projectCount, limits, used.{day,week,month}}`.
