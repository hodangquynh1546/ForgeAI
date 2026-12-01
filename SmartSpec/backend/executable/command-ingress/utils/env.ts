import { cleanEnv } from 'envalid';
import { bool, port, str } from 'envalid/dist/validators';

const env = cleanEnv(process.env, {
  PORT: port(),
  MONGO_URI: str(),
  JWT_SECRET: str(),
  JWT_REFRESH_SECRET: str(),
  DEV: bool(),
  CLIENT_URL: str(),
  GOOGLE_OAUTH_CLIENT_ID: str(),
  GOOGLE_OAUTH_CLIENT_SECRET: str(),
  GOOGLE_OAUTH_REDIRECT_URL: str(),
  JWT_OTP_SECRET: str(),
  JWT_EMAIL_SECRET: str(),
  UPLOADS_PATH: str(),
  PYTHON_PATH: str({ default: 'python' }),
  // ForgeBridge (đồng bộ sang WorkHub)
  BRIDGE_URL: str({ default: 'http://localhost:8090' }),
  BRIDGE_SECRET: str({ default: 'dev-only-bridge-secret-change-me' }),
  WORKHUB_ENABLED: bool({ default: true }),
  // Tự đăng ký (trang /register, Google tạo tài khoản mới). Mặc định tắt: Admin cấp tài khoản.
  SELF_REGISTRATION: bool({ default: false }),
  // Module Công việc (backend WorkHub) gọi thẳng từ Lõi, và khoá dùng giữa các dịch vụ nội bộ (X-Integration-Key,
  // = INTEGRATION_WEBHOOK_SECRET bên WorkHub). Trống = không báo khoá tài khoản/thu hồi phiên sang Công việc.
  WORK_API_URL: str({ default: 'http://localhost:8080' }),
  INTEGRATION_KEY: str({ default: '' }),
  // Sự kiện một chiều Lõi → Công việc (người dùng, dự án, thành viên). Bật sau khi tắt ForgeBridge (sprint 6) hoặc trên
  // môi trường thử: hai đường cùng chạy sẽ cùng tạo dự án.
  CORE_EVENTS_ENABLED: bool({ default: false }),
  // Địa chỉ công khai của Lõi (link duyệt thiết bị, callback GitHub). Trống = CLIENT_URL (cùng domain qua gateway).
  PUBLIC_URL: str({ default: '' }),
  // GitHub App của ForgeAI (sprint 10). Trống = tắt tích hợp GitHub. Khoá riêng dạng PEM (chấp nhận "\n" viết tắt) hoặc base64.
  GITHUB_APP_ID: str({ default: '' }),
  GITHUB_APP_SLUG: str({ default: '' }),
  GITHUB_APP_PRIVATE_KEY: str({ default: '' }),
  GITHUB_WEBHOOK_SECRET: str({ default: '' }),
  // OAuth của chính GitHub App (bật "Request user authorization during installation"): xác minh người cài có quyền với
  // lần cài đó (installation_id trên URL callback có thể bị giả). Bắt buộc khi DEV=false.
  GITHUB_CLIENT_ID: str({ default: '' }),
  GITHUB_CLIENT_SECRET: str({ default: '' }),
  GITHUB_API_URL: str({ default: 'https://api.github.com' }),
  GITHUB_WEB_URL: str({ default: 'https://github.com' }),
});

export default env;
