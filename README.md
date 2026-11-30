# ForgeAI

Nền tảng phát triển phần mềm bằng AI: từ yêu cầu, phân tích, thiết kế, lập kế hoạch, code, kiểm thử tới deploy.

| Thư mục | Vai trò |
|---|---|
| `SmartSpec/` | Yêu cầu → phân tích → thiết kế (use case, UML, ERD, test case) |
| `WorkHub/` | Chia task, sprint, board, báo cáo |
| `ForgeBridge/` | Đồng bộ SmartSpec ↔ WorkHub, SSO, MCP cho Claude Code, extension VS Code ở `vscode-extension/` |

Cổng mặc định: WorkHub 8080/5173, SmartSpec 8000/5174, ForgeBridge 8090.
Chạy toàn bộ: `ForgeBridge/scripts/dev-all.sh start`.

Ba thư mục trên trước đây là ba repo riêng; lịch sử commit của chúng được giữ nguyên trong repo này.
