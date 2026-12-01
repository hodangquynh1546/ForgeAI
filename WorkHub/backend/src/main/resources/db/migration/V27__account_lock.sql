-- Khoá tài khoản ở Lõi ForgeAI có hiệu lực ngay ở module Công việc: người bị khoá không đăng nhập/làm mới được, và mọi
-- token Lõi cấp trước sessions_revoked_at bị từ chối (đăng xuất mọi nơi, đổi/đặt lại mật khẩu).
ALTER TABLE users ADD COLUMN locked_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE users ADD COLUMN sessions_revoked_at TIMESTAMP WITH TIME ZONE;
