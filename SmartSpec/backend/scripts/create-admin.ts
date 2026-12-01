/**
 * Tạo (hoặc nâng quyền) tài khoản Admin đầu tiên của ForgeAI khi tự đăng ký đã tắt.
 *   npx ts-node --transpile-only scripts/create-admin.ts admin@congty.vn ["Tên hiển thị"]
 * In ra mật khẩu tạm đúng một lần; người đó phải đổi mật khẩu ở lần đăng nhập đầu. Đọc MONGO_URI từ .env/biến môi trường.
 */
import "dotenv/config";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import User from "../internal/model/user";
import Session from "../internal/model/session";
import { temporaryPassword } from "../executable/command-ingress/features/auth/domain/coreToken";

async function main() {
  const email = String(process.argv[2] ?? "").trim().toLowerCase();
  const name = process.argv[3];
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error("Cách dùng: create-admin.ts <email> [tên]");
    process.exit(2);
  }
  if (!process.env.MONGO_URI) {
    console.error("Thiếu MONGO_URI");
    process.exit(2);
  }
  await mongoose.connect(process.env.MONGO_URI);
  const password = temporaryPassword();
  const hash = await bcrypt.hash(password, 10);
  const existing = await User.findOne({ email });
  if (existing) {
    existing.system_role = "ADMIN";
    existing.status = "ACTIVE";
    existing.password = hash;
    existing.password_changed_at = new Date();
    existing.must_change_password = true;
    await existing.save();
    await Session.deleteMany({ userID: existing._id });
    console.log(`Đã nâng ${email} lên ADMIN và đặt lại mật khẩu.`);
  } else {
    await new User({
      email, name: name || email.split("@")[0], password: hash, system_role: "ADMIN", email_verified: true,
      password_changed_at: new Date(), must_change_password: true,
    }).save();
    console.log(`Đã tạo Admin ${email}.`);
  }
  console.log(`Mật khẩu tạm: ${password}`);
  console.log("Đăng nhập rồi đổi mật khẩu ngay; mật khẩu tạm không được in lại.");
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
