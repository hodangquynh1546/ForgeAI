# ForgeAI Agent (VS Code)

> Thay cho `ForgeBridge/vscode-extension` (đã bỏ).

## Việc của tôi

Khung **ForgeAI: Việc của tôi** trong thanh Explorer: các việc chưa xong được giao cho bạn, gom theo dự án (đang làm
trước, rồi theo độ ưu tiên và hạn), kèm trạng thái, điểm, hạn, "bị chặn", "yêu cầu đổi". Tự làm mới mỗi 2 phút khi khung
đang mở; nút ⟳ để làm mới ngay.

- Bấm một việc: mở trang việc trên web.
- Chuột phải: **Đổi trạng thái…**, **Giao cho AI…** (nút ✨ trên dòng). Giao cho AI tạo lượt chạy như nút trên web (dự án
  phải đã liên kết kho GitHub) rồi hỏi có chạy ngay trên máy này không.

Dữ liệu đến từ `GET /api/agent/my-tasks` của Lõi (token thiết bị). Lõi ký một access token 60 giây cho chính người dùng
của thiết bị và hỏi module Công việc thay họ, nên quyền vẫn do module Công việc kiểm tra.

AI coding agent của ForgeAI chạy **trên máy lập trình viên** (quyết định đã chốt): nhận task từ ForgeAI, đọc ngữ cảnh,
tạo nhánh, sửa code, chạy test, rồi ForgeAI đẩy nhánh và mở PR. Mọi lệnh gọi Claude đi qua **Cổng AI của Lõi**: key
Claude không bao giờ nằm trên máy, mức dùng ghi theo người/task/lượt chạy, quota áp như mọi tính năng AI khác.

## Claude Code trên máy này (gói Claude Pro/Max)

Cài đặt `forgeai.engine` = **claude-code**: agent giao task cho lệnh `claude` (Claude Code) mà **chính bạn** đã cài và
đăng nhập trên máy này (`claude` → `/login` bằng tài khoản Claude Pro/Max, hoặc key của bạn), chạy không giao diện
(`claude -p --output-format stream-json`), như khi bạn tự gõ `claude` trong thư mục dự án. Mọi bước còn lại giữ nguyên:
worktree riêng, commit, test, ForgeAI đẩy nhánh và mở PR.

- ForgeAI **không** đọc, lưu hay chuyển tiếp thông tin đăng nhập Claude của bạn; Cổng AI của ForgeAI không tham gia, mức
  dùng tính vào gói Claude của bạn (không vào hạn mức ForgeAI). Đây không phải cách dùng gói Pro/Max cho người khác:
  mỗi lập trình viên dùng tài khoản Claude của chính mình trên máy của mình.
- Giới hạn như engine Cổng AI: `--permission-mode dontAsk` (công cụ ngoài danh sách bị từ chối, không hỏi), danh sách
  lệnh được phép sinh từ `policy.ts`, cấm `git push`, web, file bí mật; `--strict-mcp-config` (không nạp MCP cá nhân).
- `forgeai.claudePath` nếu `claude` không nằm trong PATH; `forgeai.claudeCodeModel` để chọn model (trống = mặc định).
- Phần AI chạy trên server (Lập kế hoạch: chia task, lập sprint) vẫn cần API key Claude có credit ở Cổng AI.

```bash
npm install
npm run build      # dist/
npm test           # kiểm thử chính sách (policy) + biến môi trường
```

Chạy thử trong VS Code: mở thư mục này, F5 (Extension Development Host), rồi lệnh **ForgeAI: Thử agent (spike)**.

## Cấu trúc

| File | Vai trò |
|---|---|
| `src/agent.ts` | `runAgent()` bọc `query()` của `@anthropic-ai/claude-agent-sdk`: cwd = workspace, `canUseTool` → `policy.ts`, `maxTurns`, `maxBudgetUsd`, `settingSources: []` (không nạp cấu hình Claude Code cá nhân), env trỏ về Cổng AI. |
| `src/policy.ts` | Giới hạn workspace & lệnh (hàm thuần, có test): chỉ file trong workspace, không .env/khoá/.git, lệnh trong danh sách cho phép, cấm push/viết lại lịch sử/tải script từ mạng/đọc biến bí mật. |
| `src/extension.ts` | Lệnh VS Code. |
| `src/myTasks.ts`, `src/myTasksView.ts` | Khung "Việc của tôi": dựng cây (hàm thuần, có test) và provider/lệnh. |

## Kết quả spike Agent SDK (sprint 9)

- **Nạp SDK**: gói là ESM (`sdk.mjs`), extension là CommonJS → `import()` động, `tsconfig` `module: node16` (kiểu cần
  `resolution-mode: "import"`). SDK tự chạy Claude Code đi kèm gói (cần Node ≥ 18; VS Code có sẵn Node của nó nhưng
  tiến trình con dùng `node` trên PATH — máy dev cần cài Node).
- **Đi qua Cổng AI**: đặt `ANTHROPIC_BASE_URL` (proxy của Lõi) + `ANTHROPIC_AUTH_TOKEN` (token thiết bị) trong `env`,
  xoá `ANTHROPIC_API_KEY`/`CLAUDE_CODE_OAUTH_TOKEN` cục bộ. Đã chạy thử: phiên khởi tạo đúng model và gửi tới địa chỉ
  Cổng AI. Lõi cần một endpoint tương thích Messages API (`POST {base}/v1/messages`, có stream SSE) — làm ở sprint 10/11.
- **Khi Cổng AI không tới được**, SDK tự thử lại khá lâu (hơn 90 giây trong lần thử): lượt chạy thật phải có giới hạn
  thời gian riêng (`AbortController`) và báo trạng thái "Lỗi" cho ForgeAI.
- **Kiểm soát**: `canUseTool` nhận mọi lần dùng công cụ (tên + input) và trả `allow`/`deny` kèm lý do — agent đọc lý do
  và đổi cách làm. Kết hợp `maxTurns`, `maxBudgetUsd` (dừng với `error_max_budget_usd`), `permissionMode: "default"`.
- **Kết quả**: thông điệp `result` có `total_cost_usd`, `num_turns`, `usage` (token vào/ra/cache), `session_id` (để
  chạy tiếp từ bình luận review bằng `resume`). Chi phí phía Cổng AI là số chính thức (ghi theo task/run).
