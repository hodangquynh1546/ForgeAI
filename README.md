# ForgeAI

Nền tảng phát triển phần mềm bằng AI: từ yêu cầu, phân tích, thiết kế, lập kế hoạch, code, kiểm thử tới deploy.

| Thư mục | Vai trò |
|---|---|
| `SmartSpec/` | Yêu cầu → phân tích → thiết kế (use case, UML, ERD, test case) |
| `WorkHub/` | Chia task, sprint, board, báo cáo |
| `ForgeBridge/` | Đồng bộ SmartSpec ↔ WorkHub, SSO (chỉ dùng tới khi chuyển hẳn sang Lõi, xem `docs/ops/phase2-cutover.md`) |
| `vscode-extension/` | ForgeAI Agent: nhận task AI do web giao, sửa code, chạy test, mở PR |

Cổng mặc định: WorkHub 8080/5173, SmartSpec 8000/5174, ForgeBridge 8090.
Chạy toàn bộ: `ForgeBridge/scripts/dev-all.sh start` (macOS/Linux) hoặc, trên Windows, trong PowerShell:
`.\ForgeBridge\scripts\dev-all.ps1 start -Mode core` (cũng có `stop`, `status`, `logs <tên>`). Cần Docker Desktop đang
chạy; lần đầu script tự chờ cơ sở dữ liệu sẵn sàng và tự `npm install` thư mục còn thiếu thư viện.

Ba thư mục trên trước đây là ba repo riêng; lịch sử commit của chúng được giữ nguyên trong repo này.
