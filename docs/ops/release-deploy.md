# Phát hành, deploy thử và lỗi bản deploy (Cổng 5)

Mục **Công việc → Phát hành** của mỗi dự án có ba tab: **Phát hành**, **Deploy**, **Lỗi bản deploy**. API ở Lõi:
`/api/deploy/projects/:id/*` (thành viên đọc; chủ + biên tập viên thao tác; chỉ chủ đổi cấu hình/khoá) và
`/api/deploy/ingest/*` (bản đã deploy/CI gọi bằng khoá dự án, CORS mở, 300 lần/phút/khoá).

## 1. Phát hành theo sprint

1. Tab Phát hành → chọn sprint → **Tạo bản phát hành**. Phiên bản tự đánh số (tăng minor: 0.1.0, 0.2.0…) hoặc tự nhập.
2. Ghi chú phát hành sinh tự động: việc đã xong của sprint theo nhóm (Tính năng mới / Sửa lỗi / Cải tiến), use case được
   đáp ứng (theo phiên bản đặc tả mới nhất). Sửa được khi còn là bản nháp; **Lấy lại từ sprint** sinh lại.
3. **Phát hành**: chốt nội dung. Dự án đã liên kết kho GitHub → tạo tag `v<phiên bản>` ở đầu nhánh mặc định (cần quyền
   Contents: write — đã có cho agent). Thiếu quyền / tag đã có → vẫn phát hành, kèm cảnh báo.

## 2. Deploy thử qua GitHub Actions

Một lần cho mỗi kho:

1. GitHub App của ForgeAI: **Settings → Developer settings → GitHub Apps → <app> → Permissions → Repository →
   Actions: Read and write**, lưu; chủ kho chấp nhận quyền mới ở trang cài đặt app (GitHub gửi email).
2. Tab Deploy → **Xem workflow mẫu** → lưu vào `.github/workflows/forgeai-deploy.yml` của kho, thay bước Build/Deploy
   bằng cách deploy thật của dự án (Vercel, Fly, Render, server riêng…). Giữ `run-name: forgeai-deploy ${{ inputs.deployment_id }}`
   (ForgeAI nhận ra lần chạy qua tiêu đề) và ba input `environment`, `release`, `deployment_id`.
3. Thêm secret `FORGEAI_KEY` = khoá dự án (tab Lỗi bản deploy, chỉ chủ dự án thấy) để bước cuối báo địa chỉ bản deploy.

Sau đó: tab Deploy → chọn môi trường + bản phát hành (hoặc nhánh) → **Deploy**, hoặc nút **Deploy preview/staging** ở
bản đã phát hành. Trạng thái (Đang chờ → Đang deploy → Thành công/Thất bại) đến từ webhook `workflow_run`.
Cấu hình (tên file workflow, danh sách môi trường, địa chỉ ứng dụng): nút **Cấu hình**, chỉ chủ dự án.

CI khác (GitLab, Jenkins…): báo một lần deploy bằng khoá dự án:

```sh
curl -X POST "$FORGEAI/api/deploy/ingest/deployments" -H "X-ForgeAI-Key: $FORGEAI_KEY" -H "Content-Type: application/json" \
  -d '{"environment":"staging","ref":"main","sha":"…","status":"SUCCESS","url":"https://staging.example.com","version":"1.2.0"}'
```

## 3. Lỗi từ bản deploy → Bug

- Ứng dụng web: chép **Đoạn mã cho ứng dụng web** ở tab Lỗi bản deploy vào trang (bắt `error` và
  `unhandledrejection`, gửi bằng `sendBeacon`). Máy chủ/khác: `POST /api/deploy/ingest/errors` với header
  `X-ForgeAI-Key` (hoặc `?key=`), body `{message, type, stack, environment, release, url, userAgent}` hoặc `{errors: [...]}`
  (tối đa 20/lần).
- Lỗi gom theo dấu vân tay (thông điệp đã bỏ số/id/chuỗi/URL + khung stack đầu, bỏ số dòng và băm tên file bundle).
- **Tạo Bug**: BUG ở mục Công việc, nhãn `deploy-error`, `externalRef = err:<dấu vân tay>`, mô tả có số lần, môi trường,
  phiên bản, trang, stack. Bật **Tự tạo Bug** để lỗi mới (và lỗi đã đánh dấu **Đã sửa** mà gặp lại) tự thành Bug, thay
  mặt chủ dự án.
- **Đổi khoá** khi lộ khoá: ứng dụng và secret CI phải cập nhật khoá mới.
