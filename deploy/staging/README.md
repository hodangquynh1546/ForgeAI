# Staging ForgeAI

Một domain cho toàn bộ hệ thống (cổng `gateway`, nginx):

| Đường dẫn | Tới |
|---|---|
| `/` | Ứng dụng Vue chung (build từ `SmartSpec/frontend`) |
| `/api/`, `/socket.io/`, `/mcp/` | Lõi (`SmartSpec/backend`) |
| `/wh/api/…`, `/wh/ws` | Module Công việc (`WorkHub/backend`), bỏ tiền tố `/wh` |
| `/mcp/smartspec` | MCP cho Claude Code (trong Lõi, token `ssp_…`) |
| `/healthz` | Gateway còn sống; `/api/health` = Lõi + MongoDB |

## Dựng lần đầu

```sh
git clone <repo> ~/forgeai && cd ~/forgeai
cp deploy/staging/.env.example deploy/staging/.env   # thay MỌI giá trị: openssl rand -hex 32
docker compose -f deploy/staging/docker-compose.yml --env-file deploy/staging/.env up -d --build
```

Đặt TLS phía trước cổng `GATEWAY_PORT` (ví dụ Caddy: `staging.example.com { reverse_proxy localhost:8088 }`).
`PUBLIC_URL` phải là địa chỉ https mà trình duyệt thấy: Lõi dùng nó cho CORS và link email, module Công việc cho
link mời và Origin được phép của WebSocket.

Tài khoản Admin đầu tiên: `docker compose … exec core npx ts-node --transpile-only scripts/create-admin.ts <email>`
(in ra mật khẩu tạm, bắt đổi ở lần đăng nhập đầu).

## Tự deploy

`.github/workflows/deploy-staging.yml` chạy sau mỗi lần CI trên `main` xanh: SSH vào máy staging, checkout đúng
commit và `docker compose up -d --build`, rồi chờ `/healthz` và `/api/health`. Cần secrets/variables của environment
`staging` (xem `CONTRIBUTING.md`).

## Dữ liệu

Volume `mongo-data`, `postgres-data`, `core-uploads`, `bridge-data`. Sao lưu: `scripts/backup.sh` ở gốc repo
(sprint 16). Staging không dùng dữ liệu thật của khách.
