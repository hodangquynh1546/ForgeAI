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
   - Các modals và bảng điều khiển chuyên biệt đặt trong thư mục domain tương ứng (`components/usecase/`, `components/database/`, `components/uml/`, `components/testcase/`, `components/admin/` chỉ còn 3 panel dùng trong `src/admin/`).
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

- **Tài khoản do Admin cấp (12/2026)**: đã bỏ trang `/register` (chuyển về `/login`) và tab "Đăng ký" trong modal liên kết WorkHub; `/api/workhub/link` bỏ qua `register` khi `SELF_REGISTRATION=false`. `POST /api/auth/register` chỉ còn cho môi trường test (`SELF_REGISTRATION=true`, script smoke/e2e).
- **Đăng ký (chỉ khi SELF_REGISTRATION=true) chỉ cần email + mật khẩu + xác nhận mật khẩu** (`POST /api/auth/register`), mật khẩu 8–72 byte (cùng luật với WorkHub). Đăng ký xong là đã đăng nhập; email xác thực gửi kèm (`/verify-email?token=`), chưa xác thực vẫn dùng được và hiện banner "Gửi lại email xác thực" (`POST /api/auth/resend-verification`). Token xác thực/đặt lại mật khẩu ký bằng `JWT_EMAIL_SECRET` với `typ` riêng (`verify`/`reset`), không dùng chéo được.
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
- Kiểm thử không cần AI: `backend/scripts/api-smoke*.cjs` (api-smoke, versions-sharing, diagrams-testcases, import, sharing-copilot, spec-tools). Chạy trên backend riêng: `SELF_REGISTRATION=true MAIL_ENABLED=false AUTH_RATE_LIMIT=1000 WORKHUB_ENABLED=false MONGO_URI=…/smartspec_e2e` (thiếu `SELF_REGISTRATION=true` thì đăng ký tài khoản thử bị tắt). Phần cần AI (phân tích đa nguồn, sinh UML/CSDL/test case) chưa có kiểm thử tự động.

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
- **Trang 404 và hộp thoại**: router có route bắt-mọi-thứ (`pages/NotFound.vue`); đường dẫn con sai trong `/project/:id/...` chuyển về trang dự án. Hộp xác nhận dùng chung `components/AppModal.vue` (prop `danger`, `confirmLabel`, lớp `am-*`): `ProjectSharingModal.vue` còn một khối CSS **toàn cục** (`.btn`, `.modal-header`, `* {padding:0}`… đang được cả app dựa vào) nên component mới đừng đặt tên lớp trùng các tên đó.
- **UML "Dựng từ use case"** (`UmlManagement.vue`): dựng sơ đồ use case từ danh sách use case của phiên bản (tác nhân = `actor.name`) qua API nhập `usecase-diagram`, dựng lại thì thay thế chứ không nhân bản. `UCDRenderer.fitToViewport()` đổi đơn vị SVG sang px và tự chạy khi mở.
- **Test case**: `test_type` gồm cả `unit`; `saveTestCases` kiểm tra schema từng bản trước khi `insertMany` (trước đây `ordered:false` âm thầm bỏ bản sai enum, trả "saved 0"). Nhãn hiển thị qua `$priority`/`$testType` (`utils/fieldLabels.js`, đăng ký global ở `main.js`).
- **Lời mời dự án**: `HomePage` chuẩn hoá lời mời bằng `toInvitation` (cùng dạng cho lần tải đầu và realtime). `WorkLayout` tự thử lại ~40 giây khi chưa xem được dự án Công việc (thành viên mới được thêm, quyền bên Công việc đến sau đồng bộ).
- **Dịch giao diện**: chữ trong mã nguồn là tiếng Việt (bộ cũ `frontend/i18n/vi*.py` + `apply.py` đã dịch các `.vue` từ tiếng Anh sang Việt). Chuỗi mới thêm ở code phải viết tiếng Việt ngay, rồi thêm bản dịch en/ja (xem §15 "Đa ngôn ngữ"). Nhãn đã viết đúng chính tả nên đừng dùng `text-transform: capitalize` cho nhãn. Nhãn trường/nhật ký: `utils/fieldLabels.js`, `utils/logLabels.js`. Ngày giờ dùng `vi-VN`. Câu nhật ký hiển thị qua `logMessage` (tiếng Việt, có tên thay cho mã).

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
- **Cổng 2 – thông báo và nhật ký gộp**: chỉ còn **một chuông** `components/NotificationBell.vue` (trang chủ + `ProjectHeader`), gộp thông báo Đặc tả (`/api/notifications/me`, tiêu đề tiếng Anh do backend sinh được dịch trong `work/inbox.js`) và Công việc (WorkHub `/api/notifications`) cùng lời mời dự án đang chờ (trang chủ truyền `invitations` để chấp nhận/từ chối ngay trong chuông). `work/inbox.js` (`loadInbox`, `markRead`, `markAllRead`, `targetOf`) dùng chung cho chuông và trang `/notifications` (lọc theo nguồn). Lắng nghe socket SmartSpec `notification` thì luôn `socket.off('notification', handler)` (không gọi `off` trống, sẽ gỡ cả chuông). Tab "Nhật ký" của dự án (`OutputManagement.vue`) trộn nhật ký Công việc (`work/auditFeed.js`, WorkHub audit log, chỉ quản lý dự án đọc được) vào cùng dòng thời gian, lọc bằng loại "Công việc".
- **Trang quản trị ForgeAI** (`/admin`, `src/admin/`: Tổng quan, Người dùng, Dự án, AI và API key, Nhật ký; xem docs/05-frontend-guide.md §3.5). `components/admin/AdminPlatformPanel.vue` kiểm tra tình trạng API Đặc tả (`/api/admin/system/info`), WorkHub (`/wh/actuator/health`) và ForgeBridge (`VITE_BRIDGE_URL/health`, `no-cors` vì Bridge không bật CORS) mỗi 60 giây; liệt kê phần quản trị Công việc còn chờ API Lõi. Lượng dùng AI và hạn mức: xem mục Cổng 2 bên dưới (Cổng AI của Lõi). `GET /api/stats/usage/breakdown` (`StatsService.fetchUsageBreakdown`) vẫn còn nhưng giao diện không dùng nữa. **Giới hạn AI theo tài khoản** (`user_ai_policies`, `ai_gateway/domain/userPolicy.ts`): Admin đặt ở Người dùng → chi tiết (`UserDetailView`, `AiPolicyEditor`) hoặc khi tạo tài khoản: bật/tắt AI, chỉ dùng AI trong một số dự án, trần lệnh gọi/token/chi phí/task giao AI theo ngày/tuần/tháng (giờ VN, tuần từ thứ Hai). Ép ở `complete()` của Cổng AI, proxy agent và `createRun` (kiểm tra đầu tiên) → 403 `AI_DISABLED`/`AI_PROJECT_NOT_ALLOWED`/`AI_USER_LIMIT`. Nơi gọi Cổng AI nên truyền `userId`; nếu quên, `complete()` lấy người gọi của request từ `shared/requestContext.ts` (AsyncLocalStorage do `requireAuthorizedUser`/`requireRole` mở), job hệ thống ngoài request thì không bị chặn bởi giới hạn riêng. Báo cáo theo người: `admin/domain/userReport.ts` (`/api/admin/users-usage`, `/users/:id/overview`, `/users/:id/work-tasks`).
- **Cổng 2 (sau khi devB làm Lõi)**: cờ "Yêu cầu đã thay đổi" ở `work/RequirementPanel.vue` (trang công việc: use case + phiên bản task đang theo, gắn/bỏ gắn qua `PUT /api/issues/:id/usecase`, diff từ `issue.spec.change`, Giữ/Làm lại = `POST /api/issues/:id/requirement-change/ack {KEEP|REWORK}`), chip `wk-req-changed` ở Backlog (cả dòng việc con)/Board, danh sách chờ quyết định ở Tổng quan (`/api/projects/:id/requirement-changes`). Quản trị: `AdminAiUsagePanel` đọc Cổng AI `/api/ai/admin/usage?groupBy=` (+ `/alerts`, chi phí USD), `AdminAiGroupsPanel` quản lý nhóm tài nguyên/hạn mức (`/api/ai/admin/groups`, `/groups-remaining`), `AdminPlatformPanel` hiện chế độ Bridge/Lõi (`workhubIntegration`) và hàng đợi `/api/admin/core-events` (+ resync). Người dùng xem mức dùng của mình ở hồ sơ (`components/MyAiUsage.vue`, `/api/ai/me/usage`). `work/auditFeed.js` tra dự án Công việc qua `/api/work/projects` (không qua Bridge).
- **Việc của tôi cho VS Code** (`features/agent/domain/myTasks.ts`, token thiết bị): `GET /api/agent/my-tasks`, `PUT /api/agent/my-tasks/:issueId/status`, `POST /api/agent/my-tasks/:issueId/run {projectId, instructions?}`. Lõi ký access token Lõi 60 giây cho người dùng của thiết bị (`sid = device:<id>`) rồi gọi module Công việc thay họ (`callWorkAs`); không có API "việc của tôi trên mọi dự án" ở Công việc nên Lõi hỏi từng dự án `?assigneeId=`. Khung ForgeAI của extension (biểu tượng riêng trên Activity Bar, webview trong `vscode-extension/src/ui/` + `media/`) dùng thêm:
  - `GET /my-tasks/:issueId?projectId=`: chi tiết task, bình luận, tên use case, các lượt chạy của task (`toTaskDetail` là hàm thuần, có test).
  - `POST /my-tasks/:issueId/comments {projectId, body}`.
  - `POST /my-tasks/:issueId/run` nhận thêm `budgetUsd`.
  - `GET /my-runs`, `GET /my-runs/:runId`.
  - `POST /my-runs/:runId/{cancel|answer|retry|follow-up} {text?}`.

  Quyền trên `/my-runs` giống `/api/ai-runs` trên web: thành viên dự án của lượt chạy. Khác với `/runs/*`, vốn chỉ dành cho thiết bị đã nhận lượt chạy đó. Smoke: `scripts/api-smoke-agent-panel.cjs`.

  Luồng trực tiếp (diff, kết quả lệnh) chỉ sống trong VS Code của máy đang chạy. Lõi vẫn chỉ nhận log tóm tắt.
- **Thanh tab Công việc** (`WorkLayout.tabs`): 11 mục cấp 1; nhóm **AI** (Lập kế hoạch, AI chạy task, Kiểm thử), **Phát hành** (Phát hành, Deploy, Lỗi bản deploy) và **Quản lý** (Theo use case, Thành viên, Nhật ký, Cài đặt) có hàng tab con `.wk-subtabs`. Thêm trang mới vào một nhóm thay vì thêm tab cấp 1.
- **Cổng 3 – AI lập kế hoạch** (tab `work/plan`, `plan/PlanView.vue`): `BreakdownPlanner` (chọn use case của phiên bản mới nhất → `POST /api/ai/plan/projects/:id/breakdown` → sửa story/việc con/lĩnh vực/giờ → `/breakdown/apply`), `SprintPlanner` (năng lực, độ dài, ghi chú → `/sprint` → đổi người làm, bỏ/thêm việc từ backlog, tên/mục tiêu/ngày, hoặc đưa vào sprint FUTURE có sẵn → `/sprint/apply`; sprint tạo ra chưa bắt đầu). Lỗi Cổng AI dịch ở `plan/labels.js` (`apiError`; key hết credit có câu riêng).
- **Cổng 4 – AI làm task** (`work/runs/`): `IssueRuns` trên trang công việc (Giao cho AI → `POST /api/ai-runs/projects/:id {issueId, instructions, budgetUsd}`, lượt mới nhất + lượt trước, tự tải lại 5 giây khi còn chạy vì lượt chạy không có realtime), `RunDetail` (PR, review, CI, test trên máy, file đổi, chi phí, dòng thời gian; trả lời NEEDS_INFO, huỷ, chạy lại, sửa tiếp khi PR mở), tab `runs` (`RunsView`), tab `testing` (`TestingView`: độ phủ `/api/ci/projects/:id/coverage`, báo cáo `/reports` + `/api/ci/reports/:id`, mã test case + cách gửi JUnit), `GithubRepoCard` trong Cài đặt (cài GitHub App/chọn kho, chỉ chủ dự án; GitHub quay về `…/work/settings?github=installed`).
- E2E: `npm run e2e` (Playwright, chạy trên stack dev đang chạy) với `E2E_EMAIL`, `E2E_PASSWORD`, `E2E_PROJECT_ID`; test tự tạo và tự xoá công việc của nó; `e2e/org.spec.js` tạo rồi thu hồi một liên kết mời team; `e2e/unified.spec.js` kiểm tra chuông chung và nhật ký gộp; `e2e/plan.spec.js` giả lập câu trả lời của Claude (`page.route`) rồi áp dụng thật (xoá task, huỷ sprint sau đó); `e2e/runs.spec.js` giả lập lượt chạy AI và kho GitHub; `e2e/admin.spec.js` (cần thêm `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD`) kiểm tra trang quản trị và tạo/sửa/xoá một nhóm hạn mức thử; `e2e/mytasks.spec.js` đăng nhập thiết bị như extension rồi gọi API "Việc của tôi"; `e2e/lifecycle.spec.js` tự tạo dự án thử riêng (vào thùng rác khi xong): cờ "Yêu cầu đã thay đổi" sau khi chốt phiên bản mới và test CI hỏng → "Tạo Bug"; `e2e/core.spec.js` (chỉ chế độ Lõi) kiểm tra giao diện không còn gọi API của Bridge. `e2e/release.spec.js`: vòng đời trên dự án thử riêng (use case chốt phiên bản → Tạo story → sprint → phát hành → CI khác báo deploy → lỗi bản deploy gom nhóm → Tạo Bug → Đã sửa → gặp lại mở lại). Hàm dùng chung `call`, `until`, `withTempProject` ở `e2e/support.js`. Chạy cả bộ thì khởi động backend với `AUTH_RATE_LIMIT=1000` (mặc định 20 lần/15 phút cho `/api/auth/*`, một lượt e2e đã vượt).
- **Test CI hỏng → Bug** (`work/runs/TestingView.vue`, thay cho "test case thất bại → Bug" của Bridge): nút "Tạo Bug" ở test hỏng của báo cáo CI tạo BUG ở module Công việc (nhãn `ci-test`, `externalRef = test:<classname › tên>`, gắn use case của mã test case nếu khớp); test đã có Bug chưa xong thì hiện mã Bug thay cho nút.
- **Cổng 5 – phát hành, deploy, lỗi bản deploy** (`features/deploy/`, Lõi; giao diện `work/release/`, nhóm tab **Phát hành**: `releases`, `deploys`, `errors`; hướng dẫn vận hành `docs/ops/release-deploy.md`). Model `releases`, `deployments`, `deploy_errors`, `deploy_settings` (cấu hình tách khỏi `projects` để không chạy hook đồng bộ dự án; `ingest_key` `fik_…` là khoá công khai của dự án). Logic thuần + test ở `deploy/domain/logic.ts` (đánh số phiên bản, ghi chú phát hành tất định, dấu vân tay lỗi, đọc trạng thái `workflow_run`, workflow mẫu). Deploy = `workflow_dispatch` file `forgeai-deploy.yml` (GitHub App cần **Actions: write**), lần chạy nhận ra qua `run-name: forgeai-deploy <id>`; `github/domain/webhook.ts` giờ có nhiều handler (`onWorkflowCompleted` cho CI, `onWorkflowRun` cho deploy). `/api/deploy/ingest/*` gắn **trước** cors chung (CORS `*`, không cookie, giới hạn 300/phút/khoá). Tự tạo Bug thay mặt chủ dự án bằng token Lõi ngắn hạn (`sid = system:deploy`).
- **Không cần AI**: `POST /api/work/projects/:id/usecase-stories` (`work/domain/stories.ts`) tạo USER_STORY gắn use case + phiên bản cho mọi use case chưa có task (nút ở tab Theo use case, chế độ Lõi). Bảng độ phủ ở tab Kiểm thử có cột **Bug mở** theo use case; "Tạo Bug" từ test hỏng gắn use case qua bảng độ phủ (mã test case trỏ `_id`, Bug cần lineage).
- **Tài liệu thiết kế ở chế độ Lõi**: `workhubSyncService.schedule` khi Bridge tắt chuyển sang `work/domain/designSync.ts` (debounce 15 giây): đẩy SRS/sơ đồ/ERD/kế hoạch kiểm thử sang tab Tài liệu với cùng `externalRef` `smartspec:design/<dự án>/<khoá>` như Bridge (tài liệu `managed`, người dùng chỉ đọc), trạng thái ở collection `work_design_docs`, gọi bằng token chủ dự án + `X-Integration-Key` (`callWorkAs(..., integration = true)`).
- **Cờ "Yêu cầu đã thay đổi" ở cả hai chế độ**: `scheduleRequirementCheck` chỉ cần `INTEGRATION_KEY` (không cần sự kiện Lõi); Lõi gửi kèm `workProjectId`, module Công việc tìm theo nó khi dự án (do Bridge tạo) chưa có `core_project_id` rồi gắn luôn. `dev-all.sh` truyền `INTEGRATION_KEY` cho Lõi ở cả hai chế độ.
- **Xoá vĩnh viễn dự án** (`DELETE /api/projects/:id` lần hai, khi đã ở thùng rác): `project/domain/purge.ts` xoá mọi collection theo `project_id` qua `collection.deleteMany` (không chạy hook, tránh xoá task ở Công việc); giữ `api_usages`. Thêm model mới có `project_id` thì thêm vào danh sách đó.
- **Agent bằng Claude Code trên máy** (`vscode-extension/src/claudeCli.ts`, cài đặt `forgeai.engine = claude-code`): gọi lệnh `claude -p --output-format stream-json --permission-mode dontAsk --strict-mcp-config` mà lập trình viên đã tự đăng nhập (Pro/Max hoặc key của họ); không dùng `--bare` (bỏ qua đăng nhập OAuth). Danh sách công cụ/lệnh sinh từ `ALLOWED_COMMANDS` của `policy.ts`. Phân tích message dùng chung `consumeMessage` với Agent SDK. Không bao giờ lấy token đăng nhập Pro/Max để gọi Claude ở server.
- Sao lưu/khôi phục staging: `scripts/backup.sh` (Mongo + Postgres + file tải lên, MANIFEST sha256, giữ `BACKUP_KEEP` bản), `scripts/restore.sh <thư mục> --i-understand-this-replaces-data`.
- **Chạy dev ở chế độ Lõi (giai đoạn 2)**: `FORGE_MODE=core ForgeBridge/scripts/dev-all.sh start` (stop trước khi đổi chế độ): không chạy Bridge, Lõi nhận `WORKHUB_ENABLED=false CORE_EVENTS_ENABLED=true INTEGRATION_KEY=<WORKHUB_WEBHOOK_SECRET của Bridge>`, Công việc bỏ webhook/identity sang Bridge. Trước lần đầu: mọi dự án Lõi phải có `work_link` (dự án chưa có sẽ được tạo mới ở Công việc khi resync), rồi resync. Giao diện biết chế độ qua `/api/workhub/status` (`core: true`): `WorkhubChip` chỉ còn nút mở mục Công việc, `WorkhubTasks` bỏ đối soát/tạo lại task qua Bridge, `WorkhubBugBadge` không đổi trạng thái bug. Dự án tạo trong lúc chạy chế độ Lõi mà sau đó quay về chế độ Bridge sẽ bị Bridge tạo thêm một dự án Công việc thứ hai (Bridge không biết `work_link` của Lõi): chỉ dùng chế độ Lõi theo một chiều, hoặc khôi phục bản sao lưu.
- Thư mục dự án nằm trong Documents (đồng bộ iCloud): file trùng kiểu `X 2.class`/`index 2.html` có thể xuất hiện trong `target/`, `dist/`; WorkHub `spring-boot:run` khi đó báo "Unable to find a single main class" hoặc treo khi devtools khởi động lại. Xoá các file `* 2*` trong thư mục build rồi chạy lại.
- **Hộp thoại của app** thay `confirm/prompt/alert` của trình duyệt: `utils/dialog.js` (`await appConfirm(msg, opts)`, `await appPrompt(msg, { title, label, value, required })` → `null` khi huỷ, `appAlert(msg)`), hiển thị bởi `components/ui/GlobalDialog.vue` gắn trong `App.vue`. Câu bắt đầu bằng Xoá/Khoá/Thu hồi/Huỷ/Rời… tự thành nút đỏ, nhãn nút theo động từ. Không dùng lại `window.confirm`.
- **Realtime khi Claude (MCP) ghi**: `middlewares/projectAccess.ts` → `claudeRules` phát `spec_changed {projectId, entity}` vào phòng `project_<id>` sau mỗi lần ghi bằng token `ssp_`; `ProjectLayout.vue` gom sự kiện (700 ms), tải lại dự án/phiên bản rồi tăng `refreshKey` (khoá của `router-view`) hoặc chuyển sang bản nháp mới; đang mở hộp thoại thì hoãn. Claude tạo dự án → `projects_changed` vào phòng `user_<id>` (trang danh sách tự tải lại). `utils/socket.js` kết nối lại khi đổi tài khoản (sau đăng nhập) để vào đúng phòng cá nhân.
- **Luật cho Claude của người dùng** (token `ssp_`): `claudeTokenGate` (gọi trong `requireAuthorizedUser`) từ chối khi Admin tắt AI của tài khoản, dự án ngoài phạm vi AI (`checkPolicyScope`, không đếm hạn mức vì Claude dùng tài khoản Claude của họ) hoặc dự án ở thùng rác (409).
- **Không xoá dự án khi AI đang làm**: `shared/projectActivity.ts` — Claude ghi trong 3 phút gần nhất hoặc có `ai_runs` CLAIMED/RUNNING/PUSHING → xoá/đưa vào thùng rác trả 409 kèm lý do (cả trang quản trị). Bộ nhớ trong tiến trình: chạy nhiều bản Lõi thì chuyển sang Redis.
- **Một tài khoản quản trị duy nhất**: danh sách/tìm/lọc người dùng, thống kê, mời thành viên đều bỏ `system_role: ADMIN`; không cấp/bỏ quyền quản trị, không khoá/đặt lại mật khẩu/xoá tài khoản quản trị, quản trị viên không tự xoá được; tài khoản cấp mới luôn là người dùng. Router đưa quản trị viên khỏi trang người dùng (`/dashboard`, `/project`…) về `/admin`.
- **Hạn mức dự án theo tài khoản, không còn Admin gán dự án**: Admin đặt `user.max_projects` khi tạo/sửa tài khoản (trống = không giới hạn); người dùng tự tạo dự án hoặc nhận lời mời. `shared/projectQuota.ts` đếm dự án tự tạo + dự án đã nhận lời mời (không tính thùng rác), ép khi tạo dự án (web, MCP) và khi nhận lời mời → 403 `PROJECT_LIMIT`; `GET /api/users/me/project-quota` cho giao diện. Admin chỉ còn đổi vai trò/gỡ thành viên (`PATCH/DELETE /api/admin/projects/:id/members/:userId`), không thêm thẳng. Dự án do Bridge tạo (`workhub upsertProject`) cũng đi qua hạn mức: vượt thì không tạo, gửi một thông báo "Project Limit Reached" cho chủ (một lần cho mỗi dự án WorkHub) và trả `reason: 'PROJECT_LIMIT'`; Bridge tự thử lại ở lần quét sau.
- **Tài chính ở Tổng quan quản trị** (`admin/domain/finance.ts`, model `billing_settings`, `revenue_months`): doanh thu tháng = tổng giá thuê bao (`user.monthly_price` hoặc giá mặc định) của tài khoản người dùng đang hoạt động, chi phí = chi phí AI thật (`api_usages.cost_usd`) × tỷ giá, lợi nhuận = doanh thu − chi phí; tháng đã qua chốt ở lần xem đầu; chỉ tính từ tháng lưu cài đặt lần đầu. Biểu đồ tự vẽ SVG ở `src/admin/charts/` (`AdChart`, `AdBarList`).
- **Nền sáng/tối/theo hệ thống và ngôn ngữ** (`utils/preferences.js`, `components/ui/PreferencesPicker.vue` trong menu tài khoản và thanh bên quản trị): lưu `localStorage` `forge.prefs` và `GET/PUT /api/users/me/preferences`; nền đặt `data-theme` trên `<html>`, token tối ở `:root[data-theme='dark']` trong `assets/theme.css`. Màu trong `<style>` phải dùng token (`scripts/apply-dark-theme.mjs` đã chuyển hex sang token, chạy lại được). **Không** dùng `@media (prefers-color-scheme)`: nền theo lựa chọn trong app, không theo hệ điều hành.
- **Đa ngôn ngữ vi/en/ja** (`src/i18n/index.js`): mã nguồn vẫn viết tiếng Việt; bộ dịch theo dõi DOM (MutationObserver) và thay chữ hiển thị cùng `placeholder/title/aria-label/alt` theo `en.json`/`ja.json` (khoá = chuỗi tiếng Việt, `{0}` là phần thay đổi). Không dịch ô nhập, trình soạn thảo, mã, svg, markdown và mọi thứ trong `[data-no-i18n]` (gắn cho tên/nội dung người dùng). Thêm chuỗi mới: chạy `node scripts/i18n-extract.mjs` (sinh `src/i18n/strings.json`, báo chuỗi thiếu bản dịch) rồi thêm bản dịch vào hai file json. Nhãn SVG (trục biểu đồ) không qua bộ dịch: tự định dạng theo `prefs.language` (xem `admin/OverviewView.vue`). Thông điệp backend và nội dung người dùng không được dịch.
- **Tiêu đề và bộ lọc đứng yên, chỉ nội dung cuộn** (`utils/stickyStack.js`, `assets/sticky.css`): header dự án + thanh tab dính, chiều cao ghi vào `--pl-top`; header Công việc thêm `--wk-top`; thanh lọc trang Công việc dùng lớp `.wk-sticky-bar`; `useStickyChain` xếp chồng các thanh (trang quản trị: tiêu đề → thanh công cụ → dòng tiêu đề bảng; tab Use case/Test case: thanh lọc → dòng tiêu đề bảng; trang chủ: tiêu đề → ô tìm kiếm). Màn hình ≥1200px bảng không còn khung cuộn riêng (một vùng cuộn duy nhất). `position: sticky` mất tác dụng khi phần tử cha có `overflow: hidden/auto`: dùng `overflow: clip`. Trang đọc tài liệu: khung cao bằng màn hình, hai cột tự cuộn.
- **Bảng lệnh nhanh** (`components/ui/CommandPalette.vue`, gắn ở `App.vue`): Ctrl+K / ⌘K, hoặc mục "Tìm nhanh" trong menu tài khoản (sự kiện `forge:command-palette`). Tìm không dấu kèm từ khoá phụ (`kw`: "csdl", "db"…): tab của dự án đang mở, dự án của tôi/được chia sẻ, trang chung, đổi giao diện. "Tạo dự án mới" mở `/dashboard?new=1` (HomePage bắt query rồi mở hộp tạo). Trong dự án còn tìm use case / test case của phiên bản đang chọn (chỉ hiện khi đã gõ); mở thẳng chi tiết qua `?open=<_id>` ở `/editor` (UseCaseMainContent, watcher `openTarget`) và `/testcases` (`openFromQuery`, không có trong danh sách đang lọc thì lấy riêng theo id).
- Hộp chi tiết use case: ‹ › hoặc phím ←/→ duyệt use case trước/sau theo thứ tự đang lọc + sắp xếp (`detailPos`, `stepDetail`).
- Nhật ký hoạt động (`OutputManagement.vue`): ≥3 mục liên tiếp cùng người + hành động + đối tượng + phiên bản, cách nhau ≤15 phút gộp thành một dòng (`activityRows`, câu tóm tắt `groupSummary`), bấm để mở; phân trang theo dòng. Mục bên Công việc không gộp.
- Sơ đồ CSDL (`DatabaseDiagram.vue`): xếp lưới theo kích thước thật của thẻ (`tableSize` đo DOM, `placeTables`; bảng không quan hệ gom một nhóm cuối). Khi mở, nếu vị trí lưu sẵn làm bảng đè nhau (AI/nhập từ Claude không biết chiều cao thẻ) thì tự xếp lại trên màn hình, không ghi lên máy chủ. Màu thẻ/lưới theo biến giao diện (đọc được ở nền tối).
- Đường quan hệ CSDL (`RelationshipLayer.vue` + `utils/orthoRouter.js`): đi ra từ đúng dòng cột FK, vào dòng khoá chính (cha cấp `boxOfTable`/`columnY`, dòng cột có `data-col`), gấp khúc vuông góc tránh mọi thẻ bảng (A* trên lưới thưa lấy từ mép thẻ, phạt rẽ); bảng chồng dọc thử vòng phải/trái lấy đường ngắn hơn. Kết quả nhớ theo chữ ký vị trí bảng + `layoutTick` (tăng khi thẻ vẽ lại). Lớp SVG để `overflow: visible` (trước bị cắt theo khung nhìn trước khi thu phóng). Nút "Vừa màn hình" vừa theo khung bao các bảng (phần khung nhìn thấy, `viewportRect`), tự vừa khi mở nếu zoom ≥ 35%; ô "Tìm bảng" + Enter đưa bảng khớp đầu tiên vào giữa.
- Thẻ bảng CSDL (`TableCard.vue`) không còn ép cao tối thiểu (trước 200px thẻ + 300px vùng cột) nên bảng ít cột gọn lại; `tableSize` kẹp chiều cao 80–500. "Tự động bố trí" xong thì tự "Vừa màn hình".
- **Phím tắt** (`components/ui/ShortcutsHelp.vue`, gắn ở `App.vue` cạnh bảng lệnh): `?` mở bảng phím tắt (hoặc sự kiện `forge:shortcuts`, có nút ở chân bảng lệnh), `/` vào ô tìm kiếm đầu tiên đang hiện (`input[type=search]` hoặc placeholder/aria-label bắt đầu bằng "Tìm"), Alt/⌥+1…7 chuyển tab dự án (dùng `e.code` vì Option+số trên Mac ra ký tự khác; tab có `title` ghi phím). Không bắt phím khi đang gõ trong ô nhập hoặc khi có hộp thoại `aria-modal` khác đang mở.
- **Backlog sửa hàng loạt** (`work/BacklogView.vue`, `IssueRow` prop `selectable`/`selected`, emit `select`): ô chọn đầu dòng (Shift chọn cả đoạn), "Chọn tất cả" theo danh sách đang lọc; thanh thao tác: độ ưu tiên, trạng thái, giao/bỏ giao, đưa vào Sprint đang chạy/sắp tới (`POST /api/sprints/:id/issues`, một lệnh), xoá (cần MANAGE_BACKLOG, có xác nhận). Các lệnh từng việc chạy lần lượt qua `work/issueOps.js` (dùng chung với `InlineControls`); việc lỗi được liệt kê, việc thành công vẫn giữ.
- **Ô thống kê Test case** (`TestcaseManagement.vue`): 4 ô Tổng / Đạt / Thất bại / Chưa chạy là nút lọc theo trạng thái; ô Tổng có thanh tỉ lệ và "Đã chạy x/y", ô Đạt có tỉ lệ đạt trên số đã chạy. Số liệu luôn lấy từ toàn bộ test case của phiên bản (`statsBase`: lần tải không lọc, hoặc tải thêm một lượt không lọc khi đang lọc) để bấm lọc không làm các ô khác về 0. Test case chưa có `status` được tính là Chưa chạy.
- **Độ phủ use case** (`components/testcase/CoveragePanel.vue`, nút `fact_check` trên thanh công cụ tab Test case, `?coverage=1`): ma trận use case → test case (khớp `source_requirement_ids` theo `_id` **hoặc** `lineage_id`), kết quả, bảng CSDL, task Công việc; xuất CSV có BOM. Query nhận vào: `?usecase=<_id>` (lọc theo use case, chip "Bỏ lọc") và `?generateFor=<_id>` (mở hộp sinh test case với đúng use case đó, prop `initialSelected` của `GenerateTestcaseModal`). Tab Use case (`UseCaseMainContent`) hiện số test case cạnh tên và hai nút này trong hộp chi tiết.
- **Đầu vào kéo thả / dán** (`InputSidebar.vue`): thả tệp lên khung Đầu vào tự mở biểu mẫu; Ctrl+V khi biểu mẫu đang mở: tệp/ảnh (ảnh chụp đổi tên `anh-dan-<thời gian>.png`) vào danh sách tệp, chữ dán ngoài ô nhập nối vào ô văn bản; trùng tên+cỡ không thêm lại. Dán trong ô nhập khác hoặc khi có hộp thoại khác giữ nguyên hành vi trình duyệt.
- **Thẻ dự án**: `GET /api/projects/summary` (`ProjectService.getProjectSummaries`, một lệnh cho mọi dự án, theo `current_version` hoặc phiên bản mới nhất) → use case, test case/đạt/đã chạy, số bảng, task/xong (`usecase.implementation`). Ghim dự án lưu ở `user.setting.pinned_projects` qua `PUT /api/users/me/preferences {pinnedProjects}` (tối đa 20), `HomePage.filteredProjects` đưa dự án ghim lên đầu.
- **Story Points trên Backlog**: ô số trong `IssueRow` (khi `can('EDIT_ISSUES')`), lưu qua `issueOps.setIssuePoints` (GET rồi PUT đủ trường, vì PUT issue của Công việc ghi đè toàn bộ).
- **Lời mời dự án** (`share/domain/service.ts`): email được trim + chữ thường (DTO), email chưa có tài khoản báo cần admin cấp; thông báo trong app luôn gửi, email là best-effort (`emailSent`); link trong email dựng theo `CLIENT_URL` + `/api/projects/:pid/members/:uid/accept|reject?token=` và redirect 303 về `/dashboard?invite=accepted|rejected|error&message=` (HomePage hiện toast rồi xoá query). Không trả `invite_token` ra danh sách. Chủ đổi vai trò: `PUT /api/projects/:projectId/members/:memberId/role` (`role_changed` trong history, đồng bộ WorkHub). Không gỡ được chủ dự án. Toast thông báo socket không dùng HTML (tránh XSS).
- **Không `console.log` ở frontend**: ESLint `no-console` (chỉ cho `warn/error/info`). Router lazy-load mọi trang trừ Login. FontAwesome đã bỏ: biểu tượng dùng `material-symbols-outlined`.
- **Dọn âm thanh**: `shared/fileRetention.ts` (`startAudioRetention` trong `main.ts`) xoá file âm thanh trong `uploads_Audio/` và thư mục tạm `speech-*` cũ hơn `AUDIO_RETENTION_DAYS` ngày (mặc định 7, `0` = tắt), lúc khởi động và mỗi 6 giờ.
- Tổng quan Công việc: vai trò chủ chốt chưa có người (PO/SM) hiện ô "Chưa có · chọn người" cho ai có quyền `MANAGE_MEMBERS` (cùng API `PUT /members/:userId` với trang Thành viên; PM/SM hỏi trước khi chuyển người giữ).
- Thông báo lỗi bảng/cột/khoá: service vẫn ném câu tiếng Anh vì controller CSDL phân loại mã HTTP bằng `includes('not found')`…; câu trả ra ngoài dịch qua `features/database/domain/messages.ts` (`viDbMessage`, cũng dùng ở nhập CSDL). Thêm câu lỗi mới thì thêm mẫu ở đó.
- Đầu trang dự án: một nút "N Thành viên · M online" (danh sách người đang online + "Quản lý thành viên" mở hộp chia sẻ). Backlog: hàng lọc chính (tìm, loại, trạng thái, người) + "Bộ lọc khác" (số trên nút = số bộ lọc ẩn đang bật).
- **Tạo dự án chỉ cần tên**: mô tả không bắt buộc (DTO `@IsOptional`, model `default: ''`). Dự án chưa có use case hiện phần "Bắt đầu đặc tả dự án" (3 bước), nút "Thêm đầu vào" mở biểu mẫu ở khung Đầu vào (`InputSidebar.openAddForm`). Tạo lỗi (hết hạn mức…) hiện đúng thông báo của máy chủ, "Thử lại" quay về biểu mẫu.
- `utils/errorMessages.js`: thông báo tiếng Việt từ backend trả nguyên văn (không so từ khoá, tránh "Email không hợp lệ" thành lỗi khoá AI); các câu dự phòng đã viết tiếng Việt. Nhật ký dự án bỏ dòng "Tạo dự án" bên Công việc (trùng với dòng Đặc tả).
- **Quyền dự án ở route use case và nhập liệu**: `usecase` và `handle_*` (text/pdf/docx/image/audio/extraction) gắn `guardProjectResources` — trước đó người ngoài dự án biết mã phiên bản vẫn đọc/ghi được, người xem vẫn tạo được use case.
- **Nhật ký hiển thị chuẩn**: `_query` gắn `project_name`; trang Nhật ký dùng `logMessage` (đổi câu cũ tiếng Anh/có mã sang tiếng Việt có tên) và `logChanges` (bảng Trước/Sau có nhãn, ẩn trường mã). Không ghi id/mã phiên vào `details.message`. Báo cáo mức dùng AI ghi "(tài khoản đã xoá)" thay cho mã.
- **Claude (MCP) làm phân hệ Công việc**: `mcp/domain/work.tools.ts` (`smartspec_work_overview`, `list/get/create/update/comment/delete_task`, `create_stories_from_usecases`, `create_sprint`, `sprint_action`). Module Công việc chỉ nhận JWT nên công cụ gọi `POST /api/work/projects/:projectId/call {method,path,body}` (`work/domain/workProxy.ts`): Lõi ký token Lõi 60 giây cho chính người gọi (`sid = mcp`), chỉ cho các đường dẫn trong `RULES` (không đụng thành viên/cài đặt dự án), task/sprint phải thuộc đúng dự án trên URL (để `claudeTokenGate` áp phạm vi AI theo dự án). Ghi bằng `ssp_` đánh dấu hoạt động Claude (khoá xoá dự án) và phát `spec_changed {entity:"work"}`. `usecase-stories` gọi bằng `ssp_` cũng ký token Lõi; chế độ Bridge trả 409 `BRIDGE_MODE` (Bridge tự tạo story).
- Logo: `public/logo-mark.png`, favicon `public/favicon.png` (thanh bên, trang đăng nhập, trang quản trị).

## 16. Đợt cải tiến 12/2026 (đợt 5–8): quy tắc đã chốt

- **Trợ lý AI thao tác thật** (`ai_copilot/domain/actions.ts`, hàm thuần có test): AI trả đề xuất trong khối ```forgeai-action `{type: create|update|delete, target: usecase|testcase, targetId?, summary?, data?}` (tối đa 5, chỉ id thật có trong ngữ cảnh). Luồng stream gửi `{done:true, actions}`; giao diện hiện thẻ Áp dụng / Bỏ qua. `POST /api/ai-copilot/projects/:projectId/apply-action {versionId, action}`: kiểm tra lại toàn bộ (`validateAction`, chỉ ghi trường trong danh sách cho phép `pickFields`), phiên bản phải thuộc dự án, trùng tên use case → 409. **Áp dụng trên bản đã chốt tự tạo bản nháp mới** (dùng các hàm `*UsecaseInVersion`/`bumpVersion` sẵn có) và trả `versionId` mới để giao diện chuyển sang. Nhật ký `performed_by_ai: true` (trước đây `createLog` bỏ mất trường này với mọi nơi gọi).
- **Test case "cần xem lại"** (`testcase/domain/review.ts`, trường `review` trong model): sửa use case làm đổi phần liên quan kiểm thử (`TEST_RELEVANT_FIELDS`: tên, tác nhân, luồng, điều kiện, quy tắc, đầu vào/ra…) hoặc xoá use case → đánh dấu test case trỏ tới nó (`_id` hoặc `lineage_id`), ghi thẳng bằng driver, không bao giờ làm hỏng việc sửa use case. Sửa/xoá use case trả `reviewFlagged`. Gỡ cờ: sửa test case, hoặc `POST /api/testcases/projects/:projectId/testcases/review-done {testCaseIds}`. Tab Test case: nút "Cần xem lại N", `?review=1`, huy hiệu ở từng dòng.
- **Thao tác hàng loạt test case** (`bulkExecute/bulkUpdate/bulkDelete`): mọi id phải thuộc dự án trên URL (`allInProject`), trước đây sửa được test case của dự án khác.
- **Tác động khi sửa/xoá use case**: `GET /api/usecaseManagement/versions/:versionId/usecases/:usecaseId/impact` (`usecase/domain/impact.ts`) → test case, bảng CSDL, sơ đồ (use case theo tên, tuần tự theo `usecase_ref_id`/tên, hoạt động theo tên), task Công việc. Giao diện: `components/usecase/UsecaseImpact.vue` trong hộp xoá và hộp sửa.
- **So sánh phiên bản**: `GET /api/versions/:versionId/compare/:otherId` (bản mới / bản cũ, `version/domain/compare.ts`, khớp `lineage_id || _id` rồi theo tên). Giao diện: nút "So sánh phiên bản" cuối menu chọn phiên bản (`VersionCompareModal.vue`).
- **Kiểm tra đặc tả không AI**: `GET /api/usecaseManagement/versions/:versionId/quality` (`usecase/domain/quality.ts`, hàm thuần `checkSpecQuality`): điểm 0–100 + vấn đề theo mức lỗi/cảnh báo/gợi ý, mỗi vấn đề có đích (use case/test case/bảng) để mở hoặc sinh test case. Nút "Kiểm tra đặc tả" ở tab Use case (`SpecQualityPanel.vue`).
- **Xuất SRS** (`GET /api/usecaseManagement/versions/:versionId/srs`, `usecase/domain/srs.ts`): dùng chung bộ dựng `workhub/domain/design.export.ts` với tuỳ chọn `{standalone: true}` (không dòng "chỉ đọc ở WorkHub", không cắt bớt, không Mermaid). Giao diện chuyển Markdown → **DOCX thật** (`utils/docx.js` + `utils/zip.js`, tự đóng gói OOXML, không thư viện) và **PDF** qua hộp in của trình duyệt (`utils/srsExport.js`, khung ẩn `sandbox`, HTML qua DOMPurify; font hệ thống nên giữ dấu tiếng Việt). Xuất "Đặc tả use case" dạng DOCX cũ trước đây chỉ là văn bản đổi đuôi (Word không mở được) nay dùng `textToDocx`.
- **Dự án mẫu** (đã bỏ khỏi giao diện 12/2026; endpoint chỉ bật khi `DEV=true`, làm dữ liệu cho e2e/smoke): `POST /api/projects/demo` (`project/domain/demo.ts`): "Cửa hàng sách trực tuyến" 6 use case (1 cái cố ý chưa có test), 6 bảng, 9 test case đủ trạng thái; đi qua hạn mức; đã có (chưa xoá) thì trả lại dự án cũ (`existing: true`). Nút "Dùng thử dự án mẫu" ở trạng thái trống của trang chủ.
- **Trang chủ lọc nhanh** Tất cả / Đã ghim / Cần chú ý (`utils/projectAttention.js`: có test lỗi, test cần xem lại, hoặc có use case mà chưa có test). `GET /api/projects/summary` có thêm `failed`, `review`. Thẻ dự án hiện lý do.
- **Giới hạn đầu vào** (`utils/uploadLimits.js`): tệp ≤ 200 MB (`app.ts` fileUpload, quá cỡ huỷ cả yêu cầu), văn bản dán ≤ 1 MB (busboy mặc định cắt trường dài hơn **mà không báo**) — khung Đầu vào chặn và báo trước.
- **Tiến độ "đang làm" của Claude** (`shared/projectActivity.ts`): ghi cả Redis `forge:claude-activity:<projectId>` (PX = cửa sổ khoá) để nhiều tiến trình backend cùng thấy; Redis lỗi thì dùng bộ nhớ trong như cũ.
- Bảng use case màn ≥1200px dùng `table-layout: fixed` với cột cố định gọn (sticky.css bỏ khung cuộn riêng nên bảng phải vừa khung, kể cả khi có khung Đầu vào): trước đây cột Thao tác bị cắt, không bấm được Sửa/Xoá ở 1280px. Dải "Email chưa xác thực" z-index 900 (dưới hộp thoại ≥1000), trước đây che nút Đóng của các panel.
- `UseCaseMainContent.vue`: CSS ở `UseCaseMainContent.css` (`<style scoped src>`). Một số component nhỏ đã sang `<script setup>` (AppModal, ChangeFieldDisplay, DatabaseStats, ContextMenu, MiniMap); component mới viết bằng `<script setup>`.
- Phụ thuộc: jest 30 (ts-jest 29.4), nodemon 3, bỏ `testcontainers`/`short-uuid`/`@tailwindcss/typography` (không dùng), `overrides.uuid = "$uuid"` (exceljs, gaxios dùng chung uuid 11), vite ≥ 7.3.8. `npm audit` còn moderate ở glob/minimatch cũ trong công cụ đo độ phủ jest, archiver (exceljs) và nodemon — chỉ dùng lúc dev/xuất Excel, không nhận mẫu glob từ người dùng.
- E2E: `frontend/e2e/spec-tools.spec.js` (dự án mẫu, kiểm tra đặc tả, tác động khi xoá, xuất SRS .docx, Trợ lý AI đề xuất → Áp dụng với luồng SSE giả lập, so sánh phiên bản, lọc trang chủ). Chỉ cần `E2E_EMAIL`/`E2E_PASSWORD` của tài khoản chưa có dự án mẫu; `actionTimeout` 15 giây để thao tác bị che báo lỗi ngay thay vì treo.

## 17. Nhiều người cùng sửa một dự án (12/2026)
- **Sửa trên bản đã chốt** → `VersionService.bumpVersion`: bản gốc đã có bản nháp con thì **dùng lại** bản nháp đó (`reuseDraft`, ánh xạ id cũ → id trong nháp theo `lineage_id` cho use case/test case, `name` cho CSDL, hash/tên tệp cho đầu vào). Trước đây bản nháp bị xoá cùng mọi sửa đổi của người khác. Bản con đã chốt (đang mở bản cũ) → 409 "đã có phiên bản mới hơn", `data.latestVersionId`. Các lần bump đồng thời xếp hàng theo id bản gốc (`bumpQueue`, trong một tiến trình; chạy nhiều tiến trình backend thì cần khoá ở DB).
- Bản nháp mới/dùng lại thành bản hiện tại **khi bản gốc đang là bản hiện tại** (`moveCurrentToDraft`, không cần quyền chủ dự án; trước đây gọi `setCurrentVersion` chỉ chủ dự án được nên editor sửa xong thì bản nháp "lạc").
- Nơi gọi bump kiểm tra `bumpRes.data?.newVersion` và ném `bumpRes.message`. idMaps có thêm `databaseMap` (DatabaseCoreService đọc tên này; trước đây undefined → sửa CSDL trên bản chốt luôn lỗi).
- **Khoá lạc quan use case**: client gửi `base_updated_at` (form) hoặc `audit.updated_at` (gửi cả object); khác mốc hiện tại → 409 `{ code: "STALE", current }` kèm tên người vừa sửa. Kiểm tra cả trước bump và trên bản đích sau khi dùng lại nháp. `audit` dựng từ `toObject()` (trải subdocument Mongoose làm mất `updated_at` mới). Cập nhật bỏ `_id/version_id/project_id/lineage_id/audit` client gửi kèm.
- Metadata Version (`updated_at`, `affects_requirement`) ghi bằng `Version.updateOne` ngoài transaction: ghi trong transaction làm hai người sửa hai use case cùng bản bị WriteConflict (500).
- Smoke: `scripts/api-smoke-concurrency.cjs` (`SS_URL` đổi cổng; backend thử cần `DEV=true` vì dùng dự án mẫu).
- `shared/conflict.ts`: `ConflictError` (409), `takeBaseStamp` (chỉ nhận `base_updated_at` gửi rõ từ form; xoá các trường mốc khỏi dữ liệu), `isStale`, `conflictOf` (ConflictError / Mongoose `VersionError` / bump "đã có phiên bản mới hơn" → 409). BaseController và `recoverMiddleware` trả 409 cho các lỗi đó.
- **Test case**: `updateTestCase` so `base_updated_at` với `updatedAt` (bản sao khi bump giữ nguyên `updatedAt`; khi dùng lại nháp so trên bản nháp). Form `TestcaseManagement` gửi mốc, 409 → báo + tải lại.
- **CSDL**: thao tác bảng (`TableManagementService` thêm/sửa/xoá) **ghi vào CSDL của bản nháp** sau khi bump (trước đây ghi thẳng vào bản đã chốt, bản nháp không đổi); từng bảng là `$push`/`$pull`/`tables.$` nguyên tử. `updateDatabase` (thay cả `tables`/`relationships`) có khoá lạc quan theo `updatedAt`; kéo vị trí bảng dùng `timestamps: false` (bố cục không đổi mốc). Frontend `DatabaseManagement`: `saveRelationships` gửi mốc, `syncDbMeta` nhận `_id`/`updatedAt` mới sau mỗi lần tự lưu, `handleDbConflict` xử lý 409. Thêm bảng: phản hồi là cả CSDL (trước đây đẩy nhầm cả document vào danh sách bảng).
- **Sơ đồ UML** (activity/sequence/usecase): schema bật `optimisticConcurrency` → hai lần `save()` đồng thời trên cùng sơ đồ: lần sau nhận 409 thay vì đè mảng `nodes/edges`.
- **Preview**: `createOrUpdatePreview` xếp hàng theo bản (`bumpQueue`, khoá `preview:<id>`), không mất thay đổi khi hai người lưu cùng lúc.
- Chưa có: xung đột theo từng bảng (hai người sửa CÙNG một bảng: người sau thắng); khoá/hàng đợi chỉ trong một tiến trình backend.

## 18. Logo, mời thành viên, đăng ký (12/2026)
- `components/AnimatedLogo.vue`: logo vector (SVG) có chuyển động: 6 biểu tượng chạy quỹ đạo elip (`animateMotion`, luôn đứng thẳng), quầng sáng đổi sắc, vệt sáng chạy trên dải vô cực. `size < 56` thay biểu tượng bằng chấm; `variant="background"` làm nền (AuthShell). Tôn trọng `prefers-reduced-motion`. `public/logo-mark.png`/favicon giữ làm ảnh tĩnh.
- Mời thành viên (`ProjectSharingModal`): ô "Tìm theo tên hoặc email" ở bảng chỉ lọc thành viên hiện có; không khớp ai thì có nút "Tìm & mời" mở khung Mời với từ khoá đó. Tìm người dùng bỏ phản hồi cũ (`searchSeq`), không báo "Không tìm thấy" khi đang tìm.
- Không còn tự đăng ký / dự án mẫu trên giao diện (tài khoản do Admin cấp). `/register` chuyển về `/login`.
- Tài khoản bị xoá rồi được Admin tạo lại cùng email: bản WorkHub còn cờ khoá (xoá người dùng khoá bên Công việc) → liên kết báo "tài khoản bị khoá". Nay: `createUserByAdmin` gửi mở khoá + đặt mật khẩu WorkHub; đăng nhập thành công gửi `setLocked(false)` trước khi liên kết; `autoLink` gặp sai mật khẩu thì đẩy mật khẩu SmartSpec sang rồi thử lại trước khi tạo mới; `/api/workhub/link` với email + mật khẩu ForgeAI của chính mình đi cùng đường tự lành đó.
- Liên kết WorkHub: đăng nhập gọi `linkWorkhub(user, password, true)`: tài khoản Admin cấp chưa có ở WorkHub thì Bridge tạo qua kênh tin cậy (`registerTrusted`, không bị `REGISTRATION_DISABLED`). Trước đây truyền `false` nên người mới luôn gặp modal liên kết tay.
- Thanh tiêu đề trong thẻ (`.activity-logs-section > .section-header`…) dính bằng `assets/sticky.css`: CSS scoped của trang **không được đặt `position`** cho các thanh đó (cùng độ ưu tiên, nạp sau → `top` thành độ lệch, thanh đè lên nội dung; lỗi đã gặp ở Nhật ký).
- **Gói tài khoản** (`admin/domain/plans.ts`, model `account_plans`, `user.plan_id`; trang `/admin/plans` = `admin/PlansView.vue`): Basic/Premium/Pro tạo sẵn ở lần đọc đầu, Admin thêm/sửa/xoá. Gói = giá tháng + số dự án tối đa + bật/tắt AI + trần AI (dùng chung `AiPolicyEditor` với prop `plan`). Gán gói (`PUT /api/admin/users/:id/plan`, khi cấp tài khoản hoặc ở chi tiết người dùng) chép giá trị sang tài khoản, giữ phạm vi dự án dùng AI; sửa gói áp lại cho mọi tài khoản đang dùng; Admin sửa riêng số dự án/giá (có thay đổi thật) hoặc giới hạn AI → tài khoản thành "Tuỳ chỉnh" (`plan_id = null`); xoá gói → tài khoản giữ giá trị, thành Tuỳ chỉnh. Giá gợi ý: hàm thuần `quotePrice` (phí nền + dự án × đơn giá hoặc giá không giới hạn + trần chi phí AI USD × tỷ giá × hệ số), cấu hình ở `billing_settings`, `POST /api/admin/plans/quote`.
- Trang chủ: Thùng rác dùng chung bộ lọc (tìm, ngôn ngữ, sắp xếp, Đã ghim/Cần chú ý) với các mục khác (`currentProjects` có `trash`).
- **Lịch sử & khôi phục use case / test case** (`internal/hooks/revisions.ts` gắn vào hai schema, model `entity_revisions`, API chỉ đọc `GET /api/history/projects/:projectId/:entity/:lineageId`): chụp nội dung TRƯỚC mỗi lần sửa/xoá một mục (bỏ trường meta: mã, mốc, tiến độ WorkHub, kết quả chạy test…), theo `lineage_id`, tối đa 50 bản, bỏ bản trùng; thao tác nhiều mục (`updateMany/deleteMany`) không ghi. Giao diện `components/history/RevisionHistory.vue` (nút lịch sử trong hộp chi tiết use case và test case) khôi phục bằng cách gửi lại nội dung cũ qua API sửa thường (giữ bump bản nháp, khoá lạc quan, realtime). Model mới có `project_id` → thêm vào `project/domain/purge.ts` (test kiểm tra).
- **Bảng lệnh Ctrl+K** còn tìm bảng CSDL theo tên bảng/tên cột; mở `/database?table=<tên>` (DatabaseManagement mở chi tiết bảng rồi bỏ query).
- **Admin – liên kết Công việc** (chế độ Bridge): cột "Công việc" ở Người dùng (`GET /api/admin/workhub-links`, hỏi Bridge song song ≤8) và nút "Mở khoá & đồng bộ" (`POST /api/admin/users/:id/workhub-resync`: bỏ khoá ở Công việc, đồng bộ lại dự án người đó sở hữu, đẩy ảnh). Admin không có mật khẩu nên không tự liên kết thay; liên kết tự diễn ra ở lần đăng nhập tới. Chế độ Lõi ẩn cột.
- Khung "Đầu vào" (InputSidebar) đặt `position: sticky` ngay trong CSS scoped của nó: quy tắc ở `sticky.css` bị CSS scoped (cùng độ ưu tiên, nạp sau) ghi đè.
- CSS của file lớn tách ra file cạnh bên (`<style scoped src="./X.css">`): UmlManagement, TestcaseManagement, OutputManagement, TestcaseFormModal, UseCaseMainContent.
- **CI `smartspec-e2e`** (.github/workflows/ci.yml): Mongo replica set tạm + backend (WorkHub tắt) → mọi `scripts/api-smoke*.cjs` (`SS_URL`) → Playwright `e2e/isolated.spec.js` với frontend proxy WorkHub "chết" (`VITE_WORKHUB_TARGET=http://127.0.0.1:9`).
- `npm audit`: frontend 0 (override `katex` ^0.19 cho mermaid); backend còn moderate ở jest/nodemon (glob/minimatch, chỉ công cụ dev) và archiver của exceljs — sửa phải ép bản major nên giữ nguyên.

## 19. Hỗ trợ người dùng, tiện ích hệ thống, bình luận (12/2026)
- **Khung hỗ trợ** (`components/support/SupportWidget.vue`, gắn ở `App.vue`; nút = logo động của app góc dưới phải, ẩn ở trang đăng nhập/`/admin` và với quản trị viên): tab **Trợ lý hướng dẫn** chỉ hướng dẫn dùng hệ thống — `features/support/domain/helpArticles.ts` (bài viết, sửa khi giao diện đổi) + `helpSearch.ts` (tìm không dấu, IDF, phải khớp tiêu đề/từ khoá) rồi gọi Cổng AI `feature: "support_bot"`, `exemptUser: true` (key server, model `SUPPORT_BOT_MODEL` mặc định haiku, **không trừ hạn mức AI của người dùng**, giới hạn `SUPPORT_BOT_DAILY_LIMIT`/ngày trong bộ nhớ). Ngoài phạm vi → `[[NGOAI_PHAM_VI]]` → gợi ý nhắn admin; AI lỗi → trả bài hướng dẫn khớp nhất. Không lưu hội thoại bot, chỉ lưu câu chưa trả lời được (ẩn danh, `support_questions`). Tab **Nhắn quản trị viên**: một cuộc trò chuyện/người (`support_threads`, `support_messages`), realtime phòng `user_<id>` + `admins` (admin vào phòng `admins` khi gửi `notification`), `support:message|seen|thread|typing`. Admin trả lời → thông báo `SUPPORT` (+ email nếu người dùng offline và chưa tắt). Trang admin `/admin/support` (hộp thư dùng chung mọi admin, ghi chú nội bộ `from: note` không bao giờ trả cho người dùng, mẫu trả lời trong localStorage). Mở khung từ nơi khác: `openSupport(tab, draft)` (`composables/useSupport.js`) hoặc sự kiện `forge:support`. Trang `/help` (`views/HelpCenter.vue`) dùng chung bài viết.
- **Hệ thống** (`/admin/system`, `features/system/`): tình trạng Mongo/Redis/WorkHub/Bridge/AI/mail + lỗi 500 gần đây (`shared/serverErrors.ts`, ghi trong `recoverMiddleware`, bộ nhớ trong); **thông báo chung** (`announcements`: mức, thời gian, theo gói; dải `components/AnnouncementBanner.vue`); **lỗi giao diện** (`utils/errorReporter.js` gửi `/api/system/client-errors`, gộp theo `errorKey`, bỏ lỗi axios). Xuất CSV người dùng `GET /api/system/admin/export/users.csv` (BOM, chặn công thức Excel bằng tiền tố `'`).
- **Bình luận + @nhắc tên** (`features/comment/`, model `spec_comments` theo `lineage_id`, `components/comments/SpecComments.vue` trong hộp chi tiết use case và test case): thành viên đã chấp nhận (cả người xem) đọc/viết; sửa: người viết; xoá: người viết hoặc chủ dự án. Người được nhắc (máy chủ lọc lại theo thành viên) nhận thông báo `MENTION` (link `?open=<_id>`) + email khi offline. Realtime `comment:changed` trong phòng dự án. Route tự kiểm tra quyền (không dùng `guardProjectResources` vì người xem phải POST được).
- **Tuỳ chọn email** (`shared/emailPrefs.ts`, `user.setting.email_off`, `PUT /api/users/me/preferences {emailOff}`; giao diện ở trang `/notifications` → "Email từ Đặc tả"): `invites`, `mentions`, `support`. Email bảo mật không tắt được. Thông báo trong app luôn gửi.
- Trang chủ: ô hạn mức dự án chuyển cảnh báo khi dùng ≥ 80% kèm nút "Xin nâng giới hạn" (mở khung nhắn admin với câu soạn sẵn); trạng thái trống có "Hướng dẫn bắt đầu" (`/help`). `/api/admin/workhub-links` nhớ kết quả 60 giây theo người (`?fresh=1` bỏ qua).
- **UML nền tối**: renderer vẽ màu cứng trong thuộc tính SVG (`fill="#374151"`…) nên đè bằng CSS theo thuộc tính, **phải** viết `:global(:root[data-theme='dark'] .<gốc-renderer> [fill='#xxx'])` — dạng `:global(X) [attr]` của Vue scoped biên dịch thành chỉ `X` và áp cho cả trang. Xuất ảnh tự dựng chuỗi SVG màu sáng nên không bị ảnh hưởng.
- ts-node của backend nhắm ES5 không `downlevelIteration`: không trải/lặp trực tiếp `Set`/`Map` (`[...set]`, `for (x of map.values())`), dùng `Array.from(...)` — lỗi TS2802 làm backend không khởi động.
- Kiểm thử: `scripts/api-smoke-support.cjs`, `api-smoke-system.cjs` (cần quản trị viên `e2e-admin@example.test` trong DB thử; CI tự tạo), `api-smoke-comments.cjs`; `features/support/domain/support.test.ts`.
