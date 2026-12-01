-- Người dùng do Lõi ForgeAI sở hữu: id bên Lõi (ObjectId MongoDB) của tài khoản tương ứng. Token Lõi cấp mang id này;
-- module Công việc tra (hoặc tạo) người dùng của mình theo nó, rồi theo email cho tài khoản có từ trước.
ALTER TABLE users ADD COLUMN core_id VARCHAR(64);
CREATE UNIQUE INDEX ux_users_core_id ON users (core_id);
