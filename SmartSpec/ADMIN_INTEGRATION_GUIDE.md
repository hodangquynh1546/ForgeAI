# Trang quản trị

Trang quản trị (`/admin`) nằm ở `frontend/src/admin/`, mô tả ở [docs/05-frontend-guide.md §3.5](docs/05-frontend-guide.md).

- Chỉ tài khoản `system_role: "ADMIN"` vào được (`adminGuard` trong `src/utils/authGuard.js`); người khác thấy `/admin/access-denied`.
- Quản trị viên vẫn dùng được trang dự án (`/dashboard`, workspace, thông báo…); đăng nhập xong mặc định vào `/admin`, menu tài khoản có "Trang quản trị".
- Mọi API quản trị kiểm tra vai trò ở máy chủ (`requireRole("ADMIN")`); giao diện chỉ ẩn nút, không phải lớp bảo vệ.
