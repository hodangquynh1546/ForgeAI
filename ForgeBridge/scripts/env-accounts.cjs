// Tài khoản cho các script e2e: chỉ đọc từ biến môi trường, không bao giờ ghi trong mã.
//   E2E_EMAIL / E2E_PASS          người dùng chính (chủ dự án)
//   E2E_EMAIL_B / E2E_PASS_B      người thứ hai (được mời)            — e2e-realtime, e2e-spec-inbound
//   E2E_EMAIL_X / E2E_PASS_X      người ngoài dự án                    — e2e-realtime
// Mật khẩu của B/X mặc định bằng E2E_PASS nếu không đặt riêng.
function need(name) {
  const v = process.env[name];
  if (!v) {
    console.error(`Thiếu biến môi trường ${name}. Ví dụ: E2E_EMAIL=... E2E_PASS=... node ${(process.argv[1] ?? "script.cjs").split("/").pop()}`);
    process.exit(2);
  }
  return v;
}
const account = (suffix = "") => ({ email: need(`E2E_EMAIL${suffix}`), pass: process.env[`E2E_PASS${suffix}`] || need("E2E_PASS") });
module.exports = { main: () => account(), second: () => account("_B"), outsider: () => account("_X") };
