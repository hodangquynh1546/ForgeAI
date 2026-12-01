# CLAUDE.md — Hướng Dẫn Dự Án SmartSpec Cho Claude & AI Coding Agents

> **SmartSpec**: Nền tảng Kỹ nghệ Yêu cầu Phần mềm Thông minh (AI-Powered Requirements Engineering Platform).  
> Tự động chuyển hóa tài liệu đa nguồn (Audio STT, Image OCR, DOCX, PDF, Text) thành bộ đặc tả Use Case, biểu đồ UML (Use Case, Activity, Sequence), thiết kế CSDL (ERD Canvas), và kịch bản kiểm thử (Test Cases).

---

## 1. Bản Đồ Dự Án & Cấu Trúc Mã Nguồn (Repository Layout)

```
SmartSpec/
├── CLAUDE.md / claude.md            # Tài liệu chỉ dẫn này cho Claude
├── docs/                            # 📚 Thư viện tài liệu kỹ thuật chi tiết (01 -> 09)
└── SMARTSPEC/                       # Thư mục chứa mã nguồn chính của dự án
    ├── docker-compose.yaml          # MongoDB Replica Set (rs0) + Redis
    ├── backend/                     # Node.js + TypeScript Backend (Modular Monolith)
    │   ├── executable/
    │   │   ├── command-ingress/     # Dịch vụ API Ingress chính (Port 8000)
    │   │   │   ├── app.ts           # Cấu hình Express app, middlewares, routes
    │   │   │   ├── main.ts          # Khởi động server HTTP & Socket.IO
    │   │   │   ├── socket.ts        # Socket.IO Realtime Hub & Rooms
    │   │   │   └── features/        # Các Feature Slices (Clean Architecture)
    │   │   │       ├── auth/        # Xác thực, JWT, 2FA, Google OAuth
    │   │   │       ├── ai_copilot/  # 🤖 AI Copilot Chatbot tương tác dữ liệu dự án
    │   │   │       ├── orchestrator/# Điều phối bóc tách đa nguồn & gọi Gemini AI
    │   │   │       ├── handle_audio/# STT với Whisper + Librosa (Python)
    │   │   │       ├── handle_image/# OCR với EasyOCR + Tesseract (Python)
    │   │   │       ├── handle_docx/ # Bóc tách cấu trúc file Word (.docx)
    │   │   │       ├── handle_pdf/  # Bóc tách text & scan OCR file PDF
    │   │   │       ├── usecase/     # Quản lý CRUD & định dạng Use Case
    │   │   │       ├── uml/         # Sinh sơ đồ Use Case, Activity, Sequence
    │   │   │       ├── database/    # Thiết kế CSDL (Tables, Columns, Relationships, SQL Gen)
    │   │   │       ├── testcase/    # Sinh kịch bản kiểm thử & Export báo cáo
    │   │   │       ├── project/     # Quản lý dự án, chia sẻ, thùng rác
    │   │   │       ├── version/     # Quản lý phiên bản đặc tả (Semantic Versioning)
    │   │   │       ├── api_key/     # Quản lý Pool API Key (Gemini, OpenAI, Claude)
    │   │   │       ├── presence/    # Trạng thái online thời gian thực của thành viên (Redis)
    │   │   │       ├── stats/       # Thống kê lượng dùng token, API usage logs & cache
    │   │   │       ├── llm/         # Cấu hình & lựa chọn model AI linh hoạt
    │   │   │       └── log/         # Ghi nhận và stream log hệ thống/dự án
    │   │   └── mongodb-redis-connector/ # CDC đồng bộ Mongo Change Streams -> Redis
    │   ├── internal/model/          # Mongoose Schemas (usecase, ai_copilot_chat, api_usage,...)
    │   └── requirements.txt         # Thư viện Python phục vụ AI/OCR/STT
    └── frontend/                    # Vue 3 + Vite + Tailwind CSS Frontend (Port 5173)
        └── src/
            ├── main.js              # Entry point Vue app
            ├── router/              # Vue Router 4 (authGuard & adminGuard)
            ├── layouts/             # ProjectLayout.vue (Khung điều hướng dự án thống nhất)
            ├── stores/              # Pinia state stores
            ├── utils/               # axiosClient (auto refresh JWT), socket.js, authGuard
            ├── views/               # Các trang chính (Dashboard, Editor, UML, DB, Testcase, Admin, AICopilotView)
            └── components/          # UI components phân theo domain (ai-copilot, usecase, database, uml, testcase, admin)
```

---

## 2. Bảng Công Nghệ Sử Dụng (Tech Stack Matrix)

| Lĩnh vực | Công nghệ chính |
| :--- | :--- |
| **Frontend** | Vue 3 (Composition API `<script setup>`), Vite 7, Pinia 3, Vue Router 4, Tailwind CSS, Axios, Marked, PlantUML Encoder, HTML5 Canvas / SVG |
| **Backend** | Node.js 20+, TypeScript, Express.js, Socket.IO 4, Mongoose 7, Envalid, Dotenv, Bcrypt, JsonWebToken, ExcelJS, PDFKit |
| **AI & LLM** | Google Gemini API (`@google/genai`, `@google/generative-ai`), Pool API Key xoay vòng tự động |
| **Python Workers** | Python 3.10+, OpenAI Whisper, EasyOCR, PyTesseract, OpenCV, Librosa, Noisereduce, PyMuPDF, python-docx |
| **Cơ sở Dữ liệu** | MongoDB 7.0 Replica Set (`rs0`), Redis (Cache, Sessions, Mongo Change Streams) |
| **Container** | Docker & Docker Compose |

---

## 3. Lệnh Phát Triển & Vận Hành Nhanh (Essential Commands)

### 3.1. Khởi động Hạ tầng Database (Docker)
```bash
cd SMARTSPEC
docker compose up -d
# Kiểm tra: MongoDB port 27017, Redis port 6488
```

### 3.2. Chạy Backend (Node.js + Python venv)
```bash
cd SMARTSPEC/backend

# Kích hoạt virtualenv Python (chứa Whisper, EasyOCR, PyMuPDF)
source venv/bin/activate        # Trên macOS / Linux
# .\venv\Scripts\Activate.ps1   # Trên Windows

# Cài đặt thư viện (nếu chưa cài):
npm install
pip install -r requirements.txt

# Khởi động Backend Dev Server (Port 8000):
npm run dev
```

### 3.3. Chạy Frontend (Vue 3 + Vite)
```bash
cd SMARTSPEC/frontend

# Cài đặt thư viện:
npm install

# Khởi động Frontend Dev Server (Port 5173):
npm run dev

# Build sản phẩm:
npm run build

# Kiểm tra lint & format:
npm run lint
npm run format
```

### 3.4. Kiểm thử Backend (Tests)
```bash
cd SMARTSPEC/backend
npm run test
```

---

## 4. Quy Chuẩn Code & Kiến Trúc Cần Tuân Thủ (Conventions)

### 4.1. Quy chuẩn Backend (Express & TypeScript)
1. **Tuân thủ mô hình Feature Slice (Clean Architecture)**:
   - Mọi endpoint mới PHẢI nằm trong đúng feature folder (`features/<feature_name>/`).
   - Tách biệt rõ:
     - `adapter/controller.ts`: Chỉ nhận request, validate params, gọi service, trả response.
     - `adapter/route.ts`: Khai báo URL, apply auth/role middlewares, gắn controller.
     - `domain/service.ts`: Toàn bộ logic nghiệp vụ, gọi Model hoặc AI.
2. **Quản lý AI Prompts**:
   - Mọi lời gọi Gemini LLM cần đặt trong `GeminiService.ts` của feature tương ứng.
   - Hỗ trợ đa ngôn ngữ (`vi-VN` và `en-US`).
   - Yêu cầu AI trả về định dạng JSON thuần để parse bằng `JSON.parse()`, loại bỏ markdown code fences (` ```json `).
   - Luôn sử dụng `ApiKeyService` để lấy active key thay vì hardcode key.
3. **Realtime Broadcast**:
   - Khi có thay đổi trạng thái tiến trình (progress), Use Case mới, hoặc sự kiện project, bắt buộc gọi hàm tương ứng trong `*.socket.service.ts` để đồng bộ xuống client.

### 4.2. Quy chuẩn Frontend (Vue 3)
1. **Sử dụng `<script setup>` và Composition API**:
   - Sử dụng `ref`, `reactive`, `computed`, `watch`.
   - Tránh Options API (`data()`, `methods`).
2. **Gọi API qua `axiosClient`**:
   - Luôn import từ `@/utils/axiosClient` hoặc `../utils/axiosClient.js`.
   - KHÔNG gọi trực tiếp thư viện `axios` gốc để đảm bảo interceptor gắn `Authorization: Bearer <token>` và auto refresh token khi bị 401.
3. **Phân loại Components**:
   - Các modals và bảng điều khiển chuyên biệt đặt trong thư mục domain tương ứng (`components/usecase/`, `components/database/`, `components/uml/`, `components/testcase/`, `components/admin/`).
4. **Phân quyền Giao diện**:
   - Các router cần bảo vệ phải có `meta: { requiresAuth: true }` hoặc `beforeEnter: authGuard`.
   - Các route quản trị bắt buộc có `beforeEnter: adminGuard`.

---

## 5. Luồng Nghiệp Vụ Cốt Lõi (Core Workflows)

```
[ User Uploads Multi-Source Files ] 
         │
         ▼
[ POST /api/orchestrate/run ]
         │
         ├─► Node.js tính SHA-256 hash của từng file (tránh chạy lại file đã xử lý)
         ├─► Version tự động bump (nếu không phải bản nháp) & status = 'processing'
         ├─► Socket.IO broadcast: progress = 15% (initializing)
         │
         ▼
[ Python Workers Subprocess ]
         ├─► Audio: Whisper lọc nhiễu + Speech-to-Text
         ├─► Image: EasyOCR + Tesseract bóc tách chữ
         ├─► Docx/PDF: python-docx + PyMuPDF trích xuất cấu trúc văn bản
         │
         ▼
[ AI Extraction Engine (Gemini) ]
         ├─► Socket.IO broadcast: progress = 50% (analyzing)
         ├─► Lọc bỏ thủ tục giấy tờ thực tế, chỉ giữ nghiệp vụ phần mềm
         ├─► Trích xuất Use Cases đầy đủ: id, name, role, goal, tasks, inputs, outputs, rules
         ├─► Incremental Mode: Phát hiện Use Cases mới hoặc Xung đột (Conflicts)
         │
         ▼
[ Lưu MongoDB & Broadcast 100% (completed) ]
         │
         ├──► [ Sinh UML Diagram ] (Use Case, Activity, Sequence via Mermaid/PlantUML)
         ├──► [ Sinh Thiết kế CSDL ] (Tables, Columns, PK/FK, Relationships -> ERD Canvas)
         ├──► [ Sinh Test Cases ] (Integration, UI, API, Security -> Chạy test & Xuất Excel/PDF)
         └──► [ Xuất Tài liệu Đặc tả ] (Markdown, Use Case Spec, User Story)
```

---

## 6. Biến Môi Trường Cần Thiết (`backend/.env`)

| Tên biến | Giá trị mẫu | Mục đích |
| :--- | :--- | :--- |
| `PORT` | `8000` | Cổng HTTP server backend |
| `MONGO_URI` | `mongodb://localhost:27017/smartspec?replicaSet=rs0` | Kết nối MongoDB Replica Set |
| `DEV` | `true` | Chế độ phát triển |
| `CLIENT_URL` | `http://localhost:5173` | Địa chỉ frontend cho CORS |
| `JWT_SECRET` | `secret_jwt_access_key` | Ký accessToken |
| `JWT_REFRESH_SECRET`| `secret_jwt_refresh_key`| Ký refreshToken |
| `JWT_OTP_SECRET` | `secret_jwt_otp_key` | Ký OTP xác thực email |
| `JWT_EMAIL_SECRET` | `secret_jwt_email_key` | Ký link xác thực email |
| `UPLOADS_PATH` | `./uploads` | Thư mục lưu file tạm |

---

## 7. Tài Liệu Chi Tiết Trong Thư Mục `docs/`

Để tìm hiểu sâu từng phân hệ, hãy tham khảo các file tương ứng trong `docs/`:
- [docs/01-architecture-overview.md](file:///Users/hodangquynh/Documents/SmartSpec/SMARTSPEC/docs/01-architecture-overview.md): Tổng quan kiến trúc & sơ đồ tương tác
- [docs/02-backend-guide.md](file:///Users/hodangquynh/Documents/SmartSpec/SMARTSPEC/docs/02-backend-guide.md): Hướng dẫn kỹ thuật Backend & Modular Monolith
- [docs/03-multi-source-pipeline.md](file:///Users/hodangquynh/Documents/SmartSpec/SMARTSPEC/docs/03-multi-source-pipeline.md): Pipeline bóc tách đa nguồn Audio, OCR, PDF, DOCX
- [docs/04-ai-orchestration-and-features.md](file:///Users/hodangquynh/Documents/SmartSpec/SMARTSPEC/docs/04-ai-orchestration-and-features.md): Chi tiết AI Orchestration, UML, DB, Testcase
- [docs/05-frontend-guide.md](file:///Users/hodangquynh/Documents/SmartSpec/SMARTSPEC/docs/05-frontend-guide.md): Hướng dẫn kỹ thuật Frontend Vue 3 & ERD Canvas
- [docs/06-database-schema.md](file:///Users/hodangquynh/Documents/SmartSpec/SMARTSPEC/docs/06-database-schema.md): Lược đồ MongoDB Mongoose Schemas đầy đủ
- [docs/07-api-reference.md](file:///Users/hodangquynh/Documents/SmartSpec/SMARTSPEC/docs/07-api-reference.md): Danh mục API Endpoints & Socket Events
- [docs/08-setup-and-deployment.md](file:///Users/hodangquynh/Documents/SmartSpec/SMARTSPEC/docs/08-setup-and-deployment.md): Hướng dẫn cài đặt và chạy hệ thống từ A-Z
- [docs/09-project-review-and-roadmap.md](file:///Users/hodangquynh/Documents/SmartSpec/SMARTSPEC/docs/09-project-review-and-roadmap.md): Đánh giá hiện trạng dự án & Lộ trình phát triển

---

## 8. Nguyên Tắc Cho Claude Khi Làm Việc Với Repository Này
1. **Luôn giữ tính nhất quán phân lớp**: Khi thêm tính năng backend, tạo đủ `controller.ts`, `route.ts`, `service.ts` và type definitions trong đúng feature slice.
2. **Không hardcode API Key**: Luôn gọi AI thông qua `ApiKeyService` để lấy key active từ pool CSDL.
3. **Bảo toàn cơ chế Realtime**: Khi chỉnh sửa logic Use Case hoặc Version, nhớ phát sóng Socket event tương ứng để giao diện người dùng không bị lệch trạng thái.
4. **Kiểm tra tương thích Python**: Khi chỉnh sửa các script Python trong `pythonScript/`, đảm bảo script in kết quả ra `stdout` dạng JSON sạch để Node.js parse được và in log lỗi ra `stderr`.
5. **Kiểm tra Token & Interceptors**: Khi viết API mới ở frontend, luôn dùng `axiosClient` từ `@/utils/axiosClient`.

---

## 9. Tích hợp WorkHub (ForgeBridge)

- `features/workhub/`: `domain/service.ts` (`workhubSyncService.schedule()` debounce 8s, build snapshot từ version `completed` mới nhất), `bridge.client.ts`, `adapter/route.ts` (`/api/workhub/*`, callback `/api/integrations/workhub/progress` do Bridge gọi, bảo vệ bằng `X-Bridge-Key`).
- Mọi thay đổi use case/version đi qua `UsecaseSocketService` / `VersionSocketService.broadcastToProject` → tự đồng bộ. Thêm đường ghi use case mới thì phải đi qua hai chỗ đó.
- Use case bị clone sang `_id` mới ở mỗi version, nên định danh ổn định là `lineage_id` (clone phải giữ `lineage_id || _id`). `implementation` là tiến độ do WorkHub báo về, chỉ đọc.
- Frontend: `composables/useWorkhub.js`, `components/workhub/*` (modal liên kết tự bật sau đăng nhập nếu chưa liên kết, chip "Mở WorkHub" trong `ProjectHeader`, badge trong danh sách use case).
- **Giao diện theo WorkHub**: token ở `src/assets/theme.css`; màu/bo góc trong `<style>` đã chuyển sang `var(--…)` bằng `frontend/scripts/apply-workhub-theme.mjs` (idempotent). Component mới phải dùng token, không hex. Frontend chạy cổng **5174** (5173 là WorkHub); `CLIENT_URL` backend phải khớp.
- Tiến độ từ WorkHub lưu ở `usecase.implementation` (issue_key, status, assignee, sprint, due_date, story_points, blocked, done_at, deleted…) và `project.workhub.active_sprint`; ForgeBridge gọi `POST /api/integrations/workhub/progress` theo lô. Tab **Tasks** (`views/WorkhubTasks.vue`, API `/api/workhub/projects/:id/board`) hiển thị bảng/tiến độ theo module và cho đổi trạng thái (`PUT .../usecases/:key/status` → WorkHub → phản chiếu lại). **Không** thêm chức năng giao việc ở SmartSpec: chỉ làm ở WorkHub.
- Test case: `executeTestCase` (cũng là đường của bulk execute) gọi `workhubSyncService.reportTestcase` (best-effort, không bao giờ làm hỏng việc chạy test); thất bại → Bug ở WorkHub, trạng thái bug lưu ở `testcase.bug` (đọc-chỉ) và hiện bằng `WorkhubBugBadge`. Test case cũng bị clone sang `_id` mới ở mỗi version nên dùng `lineage_id` (clone phải giữ `lineage_id || _id`). Đổi thành viên dự án (`share/domain/service.ts`) gọi `schedule()` để Bridge cập nhật thành viên bên WorkHub. Route chạy test thật sự là `PUT /api/testcases/testcases/:id/execute` (router lồng tiền tố, tài liệu API cũ ghi sai).
- Tài liệu thiết kế: `workhub/domain/design.export.ts` (hàm thuần, có test) sinh Mermaid cho use case/activity/sequence, ERD + từ điển + DDL, SRS, kế hoạch kiểm thử; `buildDesignDocs` đưa vào payload sync. `internal/hooks/design-changed.ts` (`attachDesignHooks`) gắn vào schema sơ đồ/CSDL/test case: mọi đường ghi qua Mongoose đều kích hoạt sync có debounce (ghi thẳng bằng driver Mongo thì không). Khi thêm model thiết kế mới, gọi `attachDesignHooks` và thêm vào `buildDesignDocs`. Sinh tài liệu phải **tất định** (không timestamp), nếu không mỗi lần sync tạo một phiên bản tài liệu mới.
- Vòng đời liên kết: xoá dự án (vào thùng rác) → `workhubSyncService.projectTrashed` (dự án WorkHub ARCHIVED), khôi phục → `projectRestored`; `PUT /api/workhub/projects/:id/paused` (chỉ chủ dự án) tạm dừng/tiếp tục; `DELETE /api/workhub/link` huỷ liên kết tài khoản (thu hồi token). Tài liệu WorkHub do SmartSpec sinh là chỉ đọc ở WorkHub, nên mọi chỉnh sửa phải làm ở SmartSpec.

## 10. Tài khoản dùng chung với WorkHub (đăng ký/đăng nhập)

- **Đăng ký chỉ cần email + mật khẩu + xác nhận mật khẩu** (`POST /api/auth/register`), mật khẩu 8–72 byte (cùng luật với WorkHub). Đăng ký xong là đã đăng nhập; email xác thực gửi kèm (`/verify-email?token=`), chưa xác thực vẫn dùng được và hiện banner "Gửi lại email xác thực" (`POST /api/auth/resend-verification`). Token xác thực/đặt lại mật khẩu ký bằng `JWT_EMAIL_SECRET` với `typ` riêng (`verify`/`reset`), không dùng chéo được.
- **Một tài khoản cho hai hệ thống**: `features/auth/domain/identity.ts` hỏi WorkHub (qua ForgeBridge) xem email+mật khẩu có hợp lệ ở đó không. Đăng ký/đăng nhập ở SmartSpec với tài khoản đã có ở WorkHub thì tạo tài khoản SmartSpec tương ứng; ngược lại WorkHub hỏi SmartSpec (`/api/integrations/workhub/identity/verify`). Sau khi đăng ký/đăng nhập, `workhubSyncService.autoLink` tự liên kết tài khoản WorkHub (tạo nếu chưa có) nên không cần modal.
- **Đổi mật khẩu**: đẩy sang bên kia ngay (`identity/set-password`); mỗi bên giữ `password_changed_at` và chỉ nhận mật khẩu từ bên kia khi nó **mới hơn**, nên mật khẩu cũ không sống lại. Reset/đổi mật khẩu đăng xuất mọi phiên.
- Quên mật khẩu **không bao giờ trả token trong response** và trả cùng một thông báo dù email có tồn tại hay không. Đăng nhập sai trả `401 INVALID_CREDENTIALS` một thông điệp chung.
- Lỗi mã trạng thái: `ServiceResponse` tự đổi 500 thành 403/404/400 theo nội dung ("Access denied", "not found", "already exists"…); web **đăng xuất khi gặp 401**, nên lỗi API key LLM trả 502 (không phải 401/403).
- Frontend: `components/auth/AuthShell.vue` là khung chung của mọi trang đăng nhập/đăng ký/quên mật khẩu/đặt lại/xác thực email/OTP (giống WorkHub). `axiosClient` không refresh token cho các endpoint `/api/auth/*`; backend nhận cả `refreshToken` lẫn `refresh_token`.
- Kiểm thử: `backend/scripts/api-smoke.cjs` (nghiệp vụ không cần AI, 74 kiểm tra) và `ForgeBridge/scripts/e2e-accounts.cjs`; chạy backend với `MAIL_ENABLED=false AUTH_RATE_LIMIT=1000` và MONGO_URI riêng.

## 11. Rà soát nghiệp vụ: quy tắc đã chốt (đừng phá vỡ)

- **Phiên bản**: dự án mới có bản nháp 1.0 (`version_temporary`); sửa bản **đã chốt** sẽ bump ra bản nháp mới (id use case/test case bị clone, nên `usecaseId` phải được ánh xạ qua `idMaps` sau khi bump). Chỉ **chủ dự án** được duyệt (`approve`), **rollback**, đổi phiên bản hiện tại và xoá phiên bản. Không duyệt phiên bản đang `processing`/`has_conflicts`; không xoá phiên bản hiện tại hay phiên bản mà bản khác được tạo từ nó; xoá phiên bản phải xoá luôn use case, test case, sơ đồ, CSDL của nó.
- **Sơ đồ**: xoá actor/use case trong use case diagram phải xoá các association/relationship trỏ tới nó; sơ đồ activity tạo tay dùng ObjectId cho node/edge.
- **Thống kê test case** dùng `aggregate()`, vốn **không tự ép kiểu** chuỗi sang ObjectId: luôn truyền `new Types.ObjectId(...)` (lỗi này làm mọi thống kê/độ phủ luôn bằng 0).
- **Nhật ký**: ghi, đọc toàn bộ, xuất và dọn dẹp log chỉ dành cho ADMIN; log của dự án đọc qua `/api/logs/project` (thành viên). `target_id` không phải ObjectId được giữ trong `details.target_name`.
- Kiểm thử không cần AI: `backend/scripts/api-smoke*.cjs` (159 kiểm tra). Phần cần AI (phân tích đa nguồn, sinh UML/CSDL/test case) chưa có kiểm thử tự động.

## 12. Claude ghi đặc tả vào SmartSpec (MCP)

- **Token cá nhân** `ssp_…` (`internal/model/access_token.ts`, chỉ lưu SHA-256; `/api/tokens` tạo/liệt kê/thu hồi, chỉ phiên đăng nhập thật, tối đa 20): `requireAuthorizedUser` nhận cả token này; token **không** làm admin (`requireRole` → 403) và không tạo được token khác (`requireInteractiveSession`).
- **API nhập** `/api/import/versions/:versionId/{usecases,database,usecase-diagram,sequence-diagram,activity-diagram}` (`features/import/`): dữ liệu theo **tên** (không id), trùng tên = thay thế (idempotent), lỗi trả `400 {errors: []}` để Claude tự sửa; ghi vào bản nháp (bản đã chốt tự bump), có preview change + log `performed_by_ai`. Hợp lệ hoá bằng các validator sẵn có (ví dụ `TableValidationService`).
- MCP server ở ForgeBridge: `src/smartspec-mcp.ts` (công cụ), HTTP `/mcp/smartspec` (token trong header Authorization, không trạng thái), stdio `src/smartspec-mcp-stdio.ts`. Hướng dẫn: `ForgeBridge/docs/claude-mcp.md`. Frontend: `views/ConnectClaude.vue` (`/connect-claude`, `VITE_BRIDGE_URL`).
- Kiểm thử: `backend/scripts/api-smoke-import.cjs`, `ForgeBridge/scripts/e2e-claude-mcp.cjs`.

## 13. Quy ước giao diện (đừng phá vỡ)

- **Một lề chung cho các tab dự án**: `layouts/ProjectLayout.vue` đặt padding/max-width cho `.router-view-container` và ép các view con (`:deep(...)`) về padding 0; view mới không được tự đặt lề ngoài. Header + thanh tab là một thanh phẳng liền nhau.
- `assets/main.css` chỉ có **một vùng cuộn** (html). Đừng thêm `overflow`/`display:flex` vào `body`/`#app` (mã mẫu Vue từng làm lệch cả trang và hỏng header `sticky`).
- `assets/polish.css` (nạp cuối) chuẩn hoá thẻ thống kê/thẻ trắng dùng chung bằng `!important` có chủ ý. `frontend/scripts/flatten-gradients.py` làm phẳng gradient (giao diện phẳng đen-trắng; giữ gradient có `transparent` cho hiệu ứng loading) — chạy lại sau khi thêm style mới nếu cần. Chữ trên nền đen phải dùng `var(--ink-text)`, không dùng `color: var(--ink)`.
- Chữ giao diện là tiếng Việt (thanh bên, header, tab, trang chủ, thẻ dự án đã dịch); phần còn lại của các view đang tiếng Anh.
- Lỗi API bị nuốt bởi `.catch(() => ({data:{data:[]}}))` che mất đường dẫn sai (từng làm danh sách sơ đồ tuần tự luôn rỗng): khi thêm API frontend hãy kiểm tra đường dẫn với route backend.
- **Dịch giao diện**: bộ dịch nằm ở `frontend/i18n/vi*.py` (khoá = chuỗi tiếng Anh gốc, giá trị = tiếng Việt); `python3 frontend/i18n/apply.py` áp vào các `.vue` (chỉ chữ hiển thị trong template, thuộc tính mô tả, toast/confirm/alert và nhãn `label:/title:/placeholder:...`; không đụng giá trị enum). Chuỗi mới thêm ở code phải viết tiếng Việt ngay. Nhãn trường/nhật ký: `utils/fieldLabels.js`, `utils/logLabels.js`. Ngày giờ dùng `vi-VN`. Thông điệp nhật ký do backend sinh vẫn là tiếng Anh.

## 14. Đồng bộ dự án hai chiều, đăng nhập một lần, realtime

- **Dự án SmartSpec ↔ WorkHub**: tạo/đổi tên/đổi thành viên dự án (`attachProjectHooks` trong `internal/hooks/design-changed.ts`, bỏ qua ghi chỉ chạm `workhub.*` để không tự lặp) → `workhubSyncService.schedule` → WorkHub có dự án ngay cả khi chưa có use case (`specVersion` rơi về phiên bản hiện tại). Ngược lại dự án tạo/đổi tên/thêm thành viên ở WorkHub → webhook (outbox gửi cho **mọi** dự án) hoặc quét định kỳ của Bridge → `POST /api/integrations/workhub/project-upsert` (X-Bridge-Key): tạo dự án SmartSpec cho người tạo (phải đã liên kết), hoặc hợp nhất tên/mô tả theo **ba chiều** (giá trị đồng thuận gần nhất `base_name/base_desc` ở Bridge; bên nào đổi sau đó thắng, SmartSpec thắng khi cả hai cùng đổi). Thành viên chỉ được **thêm**, không tự xoá.
- **Mở WorkHub = đăng nhập một lần**: `POST /api/workhub/sso {next}` → Bridge `/v1/users/:id/sso` → WorkHub `POST /api/integrations/sso-ticket` (vé HMAC 90 giây, dùng một lần) → `/sso?ticket=&next=` ở WorkHub đổi vé thành phiên. Frontend dùng `openWorkhub(url)` (`composables/useWorkhub.js`) cho mọi liên kết sang WorkHub; không mở thẳng URL (trình duyệt có thể đang giữ phiên WorkHub của tài khoản khác → "không tìm thấy dự án").
- **Socket realtime có xác thực**: `io.use` trong `socket.ts` xác định danh tính từ JWT (chấp nhận token hết hạn nếu phiên `sid` còn sống) và `join_project` kiểm tra là chủ/thành viên đã chấp nhận (`join_denied` nếu không); phòng cá nhân chỉ của chính mình, log hệ thống chỉ ADMIN. Client gửi `auth.token` (`utils/socket.js`), không còn tin `userId` tự khai.
- Chỉ dùng **Anthropic Claude**: tạo key chỉ nhận provider `claude`; giao diện admin không còn Gemini/OpenAI/OpenRouter.
- Kiểm thử: `ForgeBridge/scripts/e2e-projects.cjs` (đồng bộ dự án hai chiều), `ForgeBridge/scripts/e2e-realtime.cjs` (hai người cùng dự án), chạy trên stack dev.
- **Xoá dự án hai chiều**: WorkHub chỉ có "lưu trữ" (xoá thật chỉ khi xoá team/workspace). Lưu trữ/xoá team ở WorkHub → dự án SmartSpec vào thùng rác; mở lại ở WorkHub → khôi phục; SmartSpec bỏ vào thùng rác → WorkHub lưu trữ, khôi phục → mở lại (`syncProjectMeta` ở ForgeBridge + cờ `whArchived/whRestored/whDeleted` của `project-upsert`). Xoá vĩnh viễn ở SmartSpec chỉ để dự án WorkHub ở trạng thái lưu trữ.
- Cỡ điều khiển chuẩn nằm cuối `assets/polish.css` (nút ~34px/13px, ô nhập 13px/đệm 7×10); view mới đừng tự đặt cỡ lớn hơn.
- **Use case WorkHub → SmartSpec**: story (`USER_STORY`) tạo ở WorkHub → use case ở bản làm việc của SmartSpec; sửa story (tiêu đề, độ ưu tiên, mô tả, mục tiêu, luồng chính, kết quả mong đợi, quy tắc) → cập nhật use case (`ForgeBridge/src/inbound.ts` đọc lại đúng định dạng `toIssueContent` hoặc văn bản tự do; `pullSpec` chạy cùng `Reconciler.run`; endpoint `POST /api/integrations/workhub/usecase-upsert`). Luồng thay thế/ngoại lệ chỉ sửa được ở SmartSpec. Sau đó Bridge ghi lại nội dung WorkHub theo bố cục chuẩn (không bình luận). SmartSpec thắng khi cả hai cùng đổi. Thành viên bị gỡ ở WorkHub (do Bridge từng thêm) cũng bị gỡ khỏi dự án SmartSpec (`removeEmails`). Hook `attachUsecaseHooks` bỏ qua ghi chỉ chạm `implementation`/`bug`.
- Kiểm thử: `ForgeBridge/scripts/e2e-spec-inbound.cjs`, `e2e-removal.cjs`.
- Xoá use case ở SmartSpec (hoặc hoàn tác lúc tạo) **xoá luôn task WorkHub bất kể trạng thái**, kể cả task đang nằm trong sprint và các việc con của nó (`deleteIssueDeep` ở ForgeBridge); chỉ khi WorkHub từ chối mới giữ lại và ghi chú. Tab Công việc có thanh chọn sprint (lấy từ chính các task); mặc định là sprint đang chạy.

## 15. Phân hệ Công việc trong ứng dụng chung (kế hoạch devA, giai đoạn 1)

- Màn hình WorkHub đang được chuyển sang Vue tại `frontend/src/work/` (route `/project/:id/work/...`, tab "Công việc" của `ProjectLayout`). Đã có: Tổng quan (`OverviewView`), Backlog (`BacklogView`: lọc, thêm nhanh, kéo thả sắp xếp, nhóm theo Epic, mở việc con, sửa trên dòng qua `InlineControls`), chi tiết công việc (`IssueView`: sửa `IssueEditForm`, Blocked, xoá, việc con, checklist, bình luận `IssueComments`, lịch sử), Sprint (`SprintsView` + `SprintForm` tạo/sửa; `SprintView`: bắt đầu/huỷ, bảng điều khiển, năng lực, `SprintPicker` đưa việc vào, `SprintComplete`, `SprintReport`), Board (`BoardView`, kéo thẻ đổi trạng thái), Thành viên (`MembersView`: vai trò nhiều lựa chọn, thêm từ workspace, rời dự án; `InvitePanel` mời email/liên kết, dùng chung cho dự án/team/workspace), Cài đặt (`SettingsView`: thông tin + ảnh, trạng thái, cột Board, ngưỡng cảnh báo; chỉ hiện với `UPDATE_PROJECT`). Sprint 3: Báo cáo (`ReportsView` + biểu đồ SVG tự vẽ ở `work/charts/`, xuất SVG/PNG/bảng), Tài liệu (`documents/`: thư mục, phiên bản + so sánh dòng, đính kèm, liên kết; soạn cộng tác Yjs + CodeMirror ở `documents/collab/`, chunk riêng), Cuộc họp + Lịch (`meetings/`), Trao đổi (`chat/`: kênh dự án mặc định, tin nhắn riêng/nhóm, trả lời, cảm xúc, đính kèm, @nhắc, đang nhập, đã xem), Nhật ký kiểm toán dự án (`AuditView`), trang `/notifications` (thông báo + cách nhận, mở từ menu tài khoản). Xuất CSV/XLSX + in qua `ExportMenu`. Markdown hiển thị bằng `WkMarkdown` (marked + DOMPurify, khối ```mermaid vẽ khi cần). `openWorkhub()` giờ điều hướng trong app (`/issues/<id>` → trang công việc), chỉ ngoài trang dự án mới mở WorkHub ở tab mới (`openWorkhubTab`). `/project/:id/tasks` cũ chuyển sang `work/usecases` (`WorkhubTasks.vue`).
- Gọi backend WorkHub qua `work/client.js` → proxy Vite `/wh` (→ `VITE_WORKHUB_TARGET`, mặc định :8080; không cần CORS). Phiên lấy bằng vé SSO (`POST /api/workhub/sso` → `POST /wh/api/auth/sso`), token chỉ trong bộ nhớ, 401 thì xin vé mới một lần. Khi Lõi cấp token chung chỉ cần thay `signIn()`. Production cần proxy `/wh` tương tự ở nginx.
- `WorkLayout` tìm dự án WorkHub qua `loadProject()` (liên kết ForgeBridge), tải dự án/quy trình/thành viên một lần và `provide` cho trang con (`useWork()` trong `work/context.js`: `can(permission)`, `workflow.names/enabled`, `tick`/`bump()` để tải lại, `issueLink(id)`). Realtime: `work/realtime.js` mở một WebSocket `/wh/ws` cho cả tab (auth ở frame đầu, ping, nối lại, `reconnected`); `WorkLayout` đăng ký dự án và tải lại theo `project.changed`, chỉ thăm dò 30 giây/lần khi mất kết nối. WorkHub chỉ nhận Origin = `FRONTEND_BASE_URL` của nó: ở dev proxy `/wh/ws` gửi Origin đó (`VITE_WORKHUB_ORIGIN`); production phải thêm origin của app chung vào danh sách cho phép phía backend (việc của devB).
- Nhãn/định dạng ở `work/labels.js`, thông báo lỗi ở `work/errors.js` (chép từ WorkHub, sửa cả hai nơi). CSS tiền tố `wk-` trong `work/work.css`, chỉ dùng token.
- **Cổng 1 – Tổ chức** (`work/org/`, route cấp ứng dụng, mở từ menu tài khoản "Workspace và team"): `/org` (`OrgView`: lời mời đang chờ, workspace của bạn/được mời, team, tạo workspace), `/org/workspaces/:id` (`WorkspaceView`: team + tạo/lưu trữ, dự án, thành viên + đổi vai trò, mời, cài đặt, rời, chuyển chủ sở hữu, xoá qua `DeleteZone`, xuất dữ liệu), `/org/workspaces/:id/audit` và `/org/activity` (`OrgAuditView`), `/org/teams/:id` (`TeamView`: tạo dự án trong team rồi chờ Bridge tạo dự án SmartSpec tương ứng, thành viên, mời, cài đặt/lưu trữ, xoá), `/invitations/:token` (`InvitationView`). Bấm dự án WorkHub (`ProjectRows`) tra id SmartSpec qua `projectMap.js` rồi mở `/project/<id>/work`. Tải lại theo `structure.changed`/`invitations.changed` (`org/live.js`). `InvitePanel` đổi liên kết mời WorkHub trả về (dựng theo `FRONTEND_BASE_URL` của WorkHub) sang `<origin app chung>/invitations/<token>`; liên kết trong **email** vẫn theo `FRONTEND_BASE_URL`, nên khi bỏ giao diện WorkHub cũ phải đặt biến đó = địa chỉ app chung (devB).
- E2E: `npm run e2e` (Playwright, chạy trên stack dev đang chạy) với `E2E_EMAIL`, `E2E_PASSWORD`, `E2E_PROJECT_ID`; test tự tạo và tự xoá công việc của nó; `e2e/org.spec.js` tạo rồi thu hồi một liên kết mời team.

## 16. Lõi ForgeAI (kế hoạch devB)

Backend này là **Lõi** của ForgeAI (quyết định đã chốt): sở hữu tài khoản, quyền, dự án, thành viên, Cổng AI. Module Công việc (backend WorkHub) tin token do Lõi cấp. Kế hoạch/thiết kế: hai tài liệu "ForgeAI – Bản thiết kế tổng thể" và "ForgeAI – Kế hoạch phát triển".

- **CI/staging (S0)**: `.github/workflows/ci.yml` ở gốc monorepo (job theo thư mục + `ci-ok`), `deploy/staging/` (compose một domain, gateway nginx `SmartSpec/frontend/deploy/gateway.conf.template`), `deploy-staging.yml`, `CONTRIBUTING.md`. `GET /api/health`. Frontend nhận `VITE_BACKEND_URL=""` (cùng origin, dùng `??` không dùng `||`).
- **Token Lõi (S1)** `features/auth/domain/coreToken.ts`: mọi nơi cấp phiên đi qua `AuthServiceImpl.issueTokens(user, sid)`. Access token HS256 (`JWT_SECRET`), `iss=forgeai-core`, `sub/_id`, `sid`, `email`, `name`, `system_role`, `typ:"access"`, `pwd_change` (khi còn mật khẩu tạm); hạn `JWT_EXPIRES_IN` (mặc định 15m). Refresh token `typ:"offline"` (`JWT_REFRESH_SECRET`, 30 ngày); làm mới đọc lại tên/quyền/cờ từ DB. Module Công việc nhận token này khi `CORE_JWT_SECRET` (bên WorkHub) = `JWT_SECRET` ở đây (≥ 32 byte).
- **Tắt tự đăng ký**: `SELF_REGISTRATION` (mặc định `false`): `POST /api/auth/register` → 403 `REGISTRATION_DISABLED`, Google không tạo tài khoản mới (403 `ACCOUNT_NOT_PROVISIONED`). `GET /api/auth/config` → `{selfRegistration}`; trang Login ẩn link, `/register` tự về `/login`. Admin đầu tiên: `scripts/create-admin.ts <email>`.
- **Admin cấp tài khoản**: `POST /api/users` (ADMIN) không gửi `password` thì server sinh mật khẩu tạm (`temporaryPassword()`, 14 ký tự) và trả về **một lần** (`temporaryPassword`), `requirePasswordChange` (mặc định true) → `must_change_password`, `sendWelcomeEmail` (mặc định true). `PUT /api/users/reset-password/:id` sinh mật khẩu tạm mới, bắt đổi, xoá mọi phiên, trả `{temporaryPassword, emailed}`.
- **Bắt đổi mật khẩu lần đầu**: đăng nhập trả `mustChangePassword`; token mang `pwd_change` chỉ gọi được `/api/auth/{me,change-password,logout,config}` (middleware trả 403 `PASSWORD_CHANGE_REQUIRED`, socket không nhận danh tính, module Công việc trả 401). `POST /api/auth/change-password {currentPassword,newPassword}` xoá cờ, đăng xuất mọi phiên, đẩy mật khẩu sang WorkHub, trả cặp token mới. Frontend: `pages/ChangePasswordRequired.vue` (`/change-password`), guard trong router đọc claim, axios chuyển trang khi gặp mã lỗi trên.
- **Công việc dùng token Lõi**: `src/work/client.js` `signIn()` gọi thẳng `/wh/api/me` bằng access token của Lõi (làm mới qua axiosClient khi sắp hết hạn/bị từ chối); vé SSO qua Bridge chỉ còn là dự phòng khi backend Công việc chưa đặt `CORE_JWT_SECRET`.
- **Cổng chung, WebSocket chung, khoá tài khoản (S2)**: một domain (`gateway.conf.template`; dev: proxy Vite `/api`, `/socket.io`, `/wh`, `/wh/ws` → đặt `VITE_BACKEND_URL=` rỗng để chạy cùng origin). Cùng một access token Lõi mở cả Socket.IO của Lõi lẫn `/wh/ws` của module Công việc (backend Công việc nhận thêm origin qua `REALTIME_ALLOWED_ORIGINS`). **Phiên**: token Lõi (`iss=forgeai-core`) chỉ hợp lệ khi phiên `sid` còn trong `sessions` (`features/core/sessions.ts`, cache 30 giây, xoá ngay khi thu hồi trong cùng tiến trình; middleware trả 401 `SESSION_REVOKED`). `revokeEverywhere(userId, "sessions"|"lock"|"unlock")` xoá phiên, ngắt socket (`onRevoke` trong `socket.ts`) và báo module Công việc qua `features/core/workClient.ts` (`WORK_API_URL`, `INTEGRATION_KEY` = `INTEGRATION_WEBHOOK_SECRET` bên WorkHub; trống = không báo). Gọi ở: khoá/mở khoá (`PATCH /api/users/:id/status`, bulk, sửa hồ sơ bởi Admin), xoá tài khoản, Admin đặt lại mật khẩu, quên mật khẩu → đặt lại, đổi mật khẩu.
- **API cho màn hình mới + chạy thử gộp dữ liệu (S3)**: dự án Lõi giữ liên kết dự án Công việc (`project.work_link {project_id, project_key, workspace_id, team_id}`, index; ghi không kích hoạt hook đồng bộ). `features/work/`: `GET /api/work/projects` (dự án của tôi + id dự án Công việc, bổ sung một lần từ Bridge `GET /v1/project-links` rồi lưu lại) và `GET /api/work/projects/by-work-id/:id` (404 nếu không thấy); `src/work/projectMap.js` chỉ còn một lời gọi. Gộp dữ liệu: `backend/scripts/migrate/` (`plan.ts` hàm thuần có test: người dùng theo email, dự án theo bảng Bridge, thành viên hợp hai bên, xung đột không đoán; `sources.ts` đọc Mongo + Postgres + SQLite của Bridge; `run.ts` chạy thử → `migrate-out/report.md`). Hướng dẫn: `scripts/migrate/README.md`.
- **Lõi sở hữu người dùng/dự án/thành viên, sự kiện một chiều (S4)**: `internal/hooks/core-changed.ts` (`attachCoreUserHooks`: email/tên/khoá; `attachCoreProjectHooks`: tên/mô tả/chủ/thành viên/thùng rác) → `features/core/events.ts` xếp hàng vào outbox `core_outbox` (một dòng chờ mỗi thực thể) → worker `startCoreEvents()` (2 giây/lần) đọc **trạng thái mới nhất** (`userState`/`projectState`: chủ + thành viên đã chấp nhận, thùng rác = lưu trữ) và gửi lô `POST /api/integrations/core/events` (X-Integration-Key) tới module Công việc; kết quả dự án được lưu vào `work_link`; lỗi thì backoff (2s → tối đa 1 giờ). Bật bằng `CORE_EVENTS_ENABLED=true` (+ `INTEGRATION_KEY`) **chỉ khi ForgeBridge đã tắt** (sprint 6) hoặc trên môi trường thử. Admin: `GET /api/admin/core-events` (hàng đợi, lỗi), `POST /api/admin/core-events/resync`. Ghi thẳng bằng driver Mongo thì phải tự gọi `coreChanged`. Trong lúc chuyển tiếp, `project-upsert` của Bridge (`create:true` kèm `whProjectId`) trả dự án Lõi đã có `work_link` thay vì tạo trùng.
- **Thực thi gộp dữ liệu** `scripts/migrate/apply.ts` (`run.ts --apply --i-have-a-backup`): Lõi trước (tạo người dùng giữ hash bcrypt, nhận mật khẩu mới hơn, tạo dự án chỉ có ở Công việc kèm phiên bản 1.0, hợp thành viên, `work_link`), rồi gửi trạng thái mọi người dùng/dự án qua đúng endpoint sự kiện (Công việc gắn `core_id`/`core_project_id`, tạo dự án thiếu, đặt thành viên), cuối cùng đọc lại và đối soát (`reconcile-after.json`, mã thoát 3 nếu còn lệch). Nhật ký `apply-journal.jsonl`; mật khẩu tạm (nếu có) ở `temporary-passwords.csv` (quyền 600, xoá sau khi gửi).
- **Task ↔ use case, cờ "Yêu cầu đã thay đổi" (S5)**: task ở Công việc lưu `usecase_id` (= `lineage_id`) + `spec_version`. `features/work/domain/requirements.ts`: văn bản chuẩn hoá của use case (`usecaseLines`, tất định — id/thời gian không làm đổi), băm (`fingerprint`), diff theo dòng (`diffLines`). `checkRequirements(projectId)` so phiên bản `completed` mới nhất với mốc `project.requirements_baseline` (phiên bản + băm từng lineage), gửi use case đổi/bị bỏ kèm diff tới `POST /api/integrations/core/requirement-changes`, rồi dời mốc (lần đầu chỉ đặt mốc; lỗi thì giữ mốc, thử lại sau 60 giây). Lên lịch (gộp 10 giây) từ `UsecaseSocketService`/`VersionSocketService` cùng chỗ đồng bộ WorkHub; cần `CORE_EVENTS_ENABLED`. API: `GET /api/work/projects/:id/spec-version` (phiên bản task mới ghi vào), `GET /api/work/projects/:id/usecases/:lineageId/diff?from=1.0`. Diễn tập gộp trên bản sao: `scripts/migrate/rehearse.sh` (sao Mongo/Postgres sang `*_copy`, chạy WorkHub trên bản sao cổng 8099, `run.ts --apply` + đối soát).
- **Tắt ForgeBridge, MCP về Lõi (S6)**: `WORKHUB_ENABLED=false` = không gọi Bridge nữa; `/api/workhub/projects/:id` (và `/board`, đổi trạng thái use case) dựng từ `work_link` + tiến độ đọc thẳng ở Công việc (`features/work/domain/progress.ts`: `GET /api/integrations/core/projects/:id/usecase-issues` → cùng dạng Bridge, User Story làm đại diện; đổi trạng thái gọi Công việc bằng token của người dùng qua `callWorkAs`). MCP "smartspec" chạy trong Lõi: `features/mcp/` (`/mcp/smartspec`, token `ssp_…`, công cụ gọi lại REST của Lõi qua loopback `MCP_SELF_URL`), stdio `scripts/mcp-stdio.ts`; `views/ConnectClaude.vue` trỏ về Lõi (`VITE_MCP_URL` nếu khác). Staging: Bridge chỉ còn ở `--profile legacy-bridge`. Runbook chuyển đổi + những gì tạm dừng khi tắt Bridge: `docs/ops/phase2-cutover.md`.
- **Cổng AI (S7)** `features/ai_gateway/domain/gateway.ts` `complete(call)`: **mọi** lệnh gọi Claude đi qua đây (`shared/LLMService.callLLM` và Copilot đã chuyển; `AI_GATEWAY=off` để lùi khẩn cấp). Phân bổ: nhóm tài nguyên của người dùng → của dự án → nhóm mặc định → mọi key Claude đang bật (`internal/model/ai_resource_group.ts`; một người/một dự án chỉ thuộc một nhóm). Gọi bằng `@anthropic-ai/sdk` (stream + `finalMessage`), xoay vòng key trong nhóm; 401/403 → **tắt key** rồi thử key khác; 429/402/408/5xx/mạng → key khác; 400 → dừng ngay (`AI_BAD_REQUEST`); `refusal`/`max_tokens` → 422 (`AI_REFUSED`/`AI_TRUNCATED`); hết key → 502 (`AI_NO_KEY`/`AI_UNAVAILABLE`, không bao giờ 401). Mỗi lần gọi ghi `ApiUsage` (token vào/ra/cache, `cost_usd` theo `pricing.ts`, người, dự án, nhóm, task, run, thiết bị, `feature`). Model lạ (gemini…) rơi về `AI_DEFAULT_MODEL` (mặc định `claude-opus-5-5`). Key lưu mã hoá AES-256-GCM (`lib/secrets.ts`, `SECRETS_KEY`; `key_hash` để chống trùng; API chỉ trả bản che `sk-ant-a…wxyz`); key cũ dạng rõ: `scripts/encrypt-api-keys.ts --apply`. Thử luồng khi chưa có credit: `AI_GATEWAY_FAKE=true` (+ `AI_GATEWAY_FAKE_TEXT`). Test: `gateway.test.ts` (transport giả qua `setTransport`).
- **Quota + báo cáo (S8)** `quota.ts`: hạn mức tháng (giờ VN) đặt trên nhóm: mỗi người (token, USD, số lượt chạy) và cả nhóm (token, USD); `on_exceed: block` (429 `AI_QUOTA_EXCEEDED`) hoặc `warn`; chạm 80%/vượt → thông báo `AI_QUOTA` cho người dùng + mọi Admin, một lần mỗi tháng. API `/api/ai`: `GET /me/usage`; Admin `/admin/groups` (CRUD), `/admin/usage?groupBy=user|project|task|group|model|feature|day&from&to`, `/admin/usage/top-tasks`, `/admin/groups-remaining`, `/admin/alerts` (key bị tắt, nhóm hết key, nhóm ≥80%, lỗi 24h >20%), `/admin/pricing`.
- **AI chia task, AI lập sprint (S9)** `features/ai_planning/` (`/api/ai/plan/projects/:projectId/*`, chỉ thành viên): `POST breakdown` → Claude (qua Cổng AI, feature `ai_task_breakdown`) đề xuất mỗi use case một User Story + 2–10 việc con (lĩnh vực FE/BE/DB/QA/DEVOPS/DOC, giờ ước lượng) từ phiên bản `completed` mới nhất, bỏ qua use case đã có việc con, tối đa 25 use case/lần; `POST breakdown/apply` tạo ở Công việc bằng token của người dùng (dùng lại story đã có, việc con là `SUB_TASK`, mọi task mang `usecaseId` + `specVersion`, nhãn `ai`). `POST sprint` → đề xuất sprint từ backlog (chưa vào sprint, TO_DO, không lấy việc con/Epic/việc bị chặn; năng lực mặc định = vận tốc; vượt >10% thì cắt từ cuối); `POST sprint/apply` tạo sprint **chưa bắt đầu** (hoặc dùng `sprintId`), đưa việc vào kèm việc con, giao người. AI không đổi trạng thái việc. Câu trả lời AI và dữ liệu người dùng sửa đều qua `domain/parse.ts` (hàm thuần, có test). Thao tác apply cần access token web (token `ssp_` → 400 `SESSION_TOKEN_REQUIRED`).
- **Agent trên VS Code** ở `vscode-extension/` (gốc monorepo, thay `ForgeBridge/vscode-extension`): `src/agent.ts` bọc Claude Agent SDK (`query()`; env `ANTHROPIC_BASE_URL`/`ANTHROPIC_AUTH_TOKEN` → Cổng AI), `src/policy.ts` giới hạn workspace & lệnh (có test). Kết quả spike: `vscode-extension/README.md`.
- **GitHub App, AI Run, token thiết bị (S10)**:
  - *Thiết bị* `features/devices/` (`/api/devices`): đăng nhập kiểu device code (RFC 8628) — `POST /code` → mã `ABCD-EFGH`, người dùng duyệt ở `pages/DeviceApprove.vue` (`/devices?code=`), extension thăm dò `POST /token`. Access `fda_` ngắn hạn (`DEVICE_ACCESS_TTL_MIN`, 60 phút), refresh `fdr_` 30 ngày, xoay vòng; dùng lại refresh cũ → thu hồi thiết bị. Chỉ lưu SHA-256 (`internal/model/device.ts`). `requireDevice` (trong `adapter/route.ts`) chỉ nhận `fda_` (dùng cho proxy Cổng AI và API agent). `revokeEverywhere` (khoá, đổi mật khẩu…) cũng thu hồi mọi thiết bị.
  - *GitHub* `features/github/`: `domain/app.ts` (JWT app RS256, token cài đặt có cache/thu hẹp theo kho + quyền, `verifyWebhookSignature`), `domain/service.ts` (URL cài với state ký JWT_SECRET; `/api/github/setup` xác minh người cài bằng OAuth của app — bắt buộc khi `DEV=false`; lần cài gắn `project_ids`; chọn kho → `project.repo`), `domain/webhook.ts` (`runPatchFromEvent` hàm thuần: PR mở/cập nhật/đóng/merge, review, `workflow_run`/`check_suite` → AI Run theo kho + số PR/nhánh; gỡ/tạm dừng cài đặt; chống xử lý trùng bằng `X-GitHub-Delivery`; `onFollowUp` để S12/S13 xử lý review/CI). Webhook cần `rawBody` (gắn trong `express.json` của `app.ts`).
  - *AI Run* `internal/model/ai_run.ts` + `features/ai_runs/` (`/api/ai-runs`): tạo lượt chạy cho task Công việc (đọc task bằng token người dùng, chặn task DONE / đã có lượt đang chạy), nhánh `ai/<KEY>-<tiêu-đề-không-dấu>` (`states.ts`), vòng đời QUEUED → CLAIMED → RUNNING → (NEEDS_INFO) → PUSHING → PR_OPEN → MERGED|CLOSED, ERROR/CANCELLED (`canTransition`, đổi trạng thái nguyên tử theo trạng thái cũ, sự kiện tối đa 300). Chi phí = tổng `ApiUsage.run_id`. Báo `AI_RUN` cho người yêu cầu khi ERROR/NEEDS_INFO/PR_OPEN.
  - Extension: `vscode-extension/src/auth.ts` (device flow, SecretStorage, tự làm mới, đăng xuất khi bị thu hồi), lệnh Đăng nhập/Đăng xuất.
- **Agent chạy task (S11)**:
  - *Proxy Cổng AI* `features/ai_gateway/domain/proxy.ts` + `adapter/proxy.route.ts` (`/api/ai/proxy/v1/messages`, `/v1/messages/count_tokens`, `/v1/models`; token thiết bị qua `Authorization` hoặc `x-api-key`): Agent SDK đặt `ANTHROPIC_BASE_URL=<Lõi>/api/ai/proxy`. Lõi tìm lượt chạy đang chạy của thiết bị (hoặc header `X-ForgeAI-Run`), chọn key theo nhóm, chặn khi hết quota tháng hoặc hết `budget_usd` của lượt chạy (429 kiểu Anthropic), chuyển tiếp nguyên văn (SSE), `UsageTracker` đọc usage từ luồng → `ApiUsage` (feature `agent`, run/task/device). 401/403 → tắt key; 429/402/5xx/mạng → key khác; lỗi 4xx khác trả nguyên văn. `AI_GATEWAY_FAKE` trả SSE giả. `ANTHROPIC_API_URL` đổi đích (test).
  - *API thiết bị* `features/agent/` (`/api/agent`, `requireDevice`): `POST /runs/claim` (lượt QUEUED cũ nhất của tôi, tối đa `max_concurrent_runs` của nhóm, mặc định 1), `GET /runs/:id/context` (task + tiêu chí + việc con chụp lúc tạo, đặc tả use case hiện hành, góp ý review của lượt trước, câu trả lời, giới hạn `RUN_LIMITS`), `start`, `events` (lô), `heartbeat` (trả trạng thái để thấy huỷ), `question` (→ NEEDS_INFO), `finish` (→ PUSHING), `fail`, `release`. Chỉ thiết bị đã nhận mới thao tác được. `startRunWatchdog()` (main.ts): không có nhịp tim 10 phút → ERROR.
  - *Extension* `vscode-extension/src/`: `runner.ts` (`executeRun`: đúng kho? → worktree riêng `../.forgeai-worktrees/<kho>-<run>` trên nhánh của lượt chạy (`git.ts`) → agent qua proxy với `policy.ts` (cwd = worktree) → câu hỏi `CẦN THÔNG TIN:` → NEEDS_INFO; xong → commit, chạy test độc lập (`tests.ts`: tự nhận lệnh, giới hạn thời gian, đọc số đạt/hỏng Jest/Vitest/Surefire/pytest/Go/cargo/mocha) → finish), `prompt.ts`, `core.ts` (client + gom log theo lô). Lệnh "Nhận task tiếp theo", `forgeai.autoRun`.
- **Đẩy nhánh, mở PR, trạng thái lỗi/cần thông tin, chạy tiếp từ review (S12)** `features/ai_runs/domain/lifecycle.ts`, `features/github/domain/pr.ts`:
  - Thiết bị xin `POST /api/agent/runs/:id/git-token` (chỉ khi PUSHING, nhánh `ai/…`): token cài đặt **thu hẹp** một kho, `contents:write`, 1 giờ; đẩy bằng `http.extraheader` (không để token trong URL, không `--force`) rồi `POST /pushed {headSha}` → Lõi mở PR (`prBody`: task, use case/phiên bản đặc tả, tóm tắt, kết quả test, file) hoặc bình luận vào PR đang mở của nhánh (lượt chạy tiếp) → PR_OPEN, và bình luận kết quả lên task ở Công việc (`POST /api/integrations/core/issues/{id}/comments` mới bên WorkHub: tác giả = người yêu cầu nếu là thành viên, không thì PM). Lỗi mở PR → ERROR có lý do. AI không merge, không đặt DONE.
  - Web: `POST /api/ai-runs/:id/answer` (NEEDS_INFO → QUEUED; thiết bị dùng lại worktree + phiên Agent SDK nếu còn trên máy đó), `/retry` (ERROR → QUEUED, attempt+1), `/follow-up {instructions}` (PR đang mở → lượt chạy mới cùng nhánh/PR, `parent_run_id`).
  - Review "Request changes" (không phải bot) trên PR của agent → `onReviewChangesRequested` tự tạo lượt chạy tiếp, kèm nội dung review + bình luận theo dòng (`review_comment` trong events, đưa vào ngữ cảnh agent). Tắt bằng `AI_AUTO_FOLLOW_UP=false`. Đăng ký qua `registerFollowUps()` (trong `initAiRunsRoute`).
- **Báo cáo test CI, mã test case, độ phủ use case (S13)** `features/ci/` (`/api/ci`, thành viên; token `ssp_` dùng được): mã test case `TC-XXXXXX` suy từ `lineage_id` (`codes.ts`, không lưu thêm, ổn định qua phiên bản); `junit.ts` đọc JUnit XML (Jest/Vitest/Surefire/Gradle/pytest/Go/Playwright), `extractCodes` tìm mã trong tên test. `ingestReport`: kết quả gộp theo mã (một test hỏng = mã hỏng) → `testcase.automation.{is_automated,last_run_status,last_run_at,ci_job_url,ci_pipeline_id}` (không đụng `status`/lịch sử chạy tay), lưu `ci_reports` (một lần mỗi `workflow_run_id`), gắn `ci.tests` + sự kiện vào lượt chạy AI của nhánh. Nguồn: webhook `workflow_run` hoàn tất của kho đã liên kết (mọi nhánh; `onWorkflowCompleted` trong `github/domain/webhook.ts` → `ci/domain/github.ts` tải artifact tên chứa junit/test-results/test-report/forgeai-tests, giải nén bằng jszip) hoặc `POST /projects/:id/reports`. `GET /projects/:id/coverage` (theo use case: test case, tự động hoá, đạt/hỏng, % phủ), `/testcase-codes`, `/reports`. Ngữ cảnh agent có test case của use case kèm mã. Hướng dẫn cho dự án: `docs/ops/ci-test-reports.md`.
