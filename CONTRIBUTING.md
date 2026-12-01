# Quy ước làm việc ForgeAI

## Nhánh

- `main` được bảo vệ: không push thẳng, chỉ merge qua Pull Request.
- Mỗi task một nhánh, tên `<loại>/<mã task>-<mô tả ngắn>`: `feat/FAI-42-core-token`, `fix/FAI-57-ws-origin`,
  `chore/…`, `docs/…`. Nhánh dài hạn theo người (`devA`, `devB`) chỉ dùng để gom việc của một sprint, vẫn vào `main` qua PR.
- Nhánh do AI tạo khi thực thi task: `forgeai/<mã task>` (agent không bao giờ push lên `main`).

## Commit

- Câu đầu ngắn, thì hiện tại, có mã task khi có: `FAI-42 Lõi cấp token cho module Công việc`.
- Không commit `.env`, khoá, token, dữ liệu thật.

## Pull Request

- Cần **CI xanh** (status check `ci-ok`) và **một lượt duyệt** của dev còn lại, kể cả code do Claude Code viết.
- Khu vực nào có người chịu trách nhiệm chính thì người còn lại review (bảng ở kế hoạch phát triển, mục 1).
- Dùng mẫu PR (`.github/pull_request_template.md`); PR lớn tách nhỏ theo từng bước chạy được.
- Merge kiểu **squash**; xoá nhánh sau khi merge.

## Tiêu chí xong

Code có test (unit; e2e cho luồng chính), không lỗi lint và kiểm tra kiểu, giao diện tiếng Việt, tài liệu
(`CLAUDE.md`, README) cập nhật, chạy được trên staging. Màn hình và đường dữ liệu cũ giữ nguyên tới khi cổng của giai
đoạn được duyệt.

## Hợp đồng API

Việc cần cả hai người: devB viết hợp đồng API (OpenAPI, `docs/api/`) ngay ngày đầu sprint, devA dựng giao diện trên
dữ liệu giả trong lúc chờ.

## Cài đặt bảo vệ nhánh (một lần, chủ repo làm)

Settings → Branches → `main`: Require a pull request (1 approval), Require status checks: `ci-ok`, Require branches
to be up to date, Do not allow bypassing. Settings → Environments → `staging`: secrets `STAGING_HOST`, `STAGING_USER`,
`STAGING_SSH_KEY`; variables `STAGING_URL`, `STAGING_DIR`.

## CI và staging

- CI: `.github/workflows/ci.yml` (một workflow cho cả monorepo, mỗi job chỉ chạy khi thư mục của nó đổi).
- Staging: `deploy/staging/` (docker compose một domain), tự deploy sau mỗi lần `main` xanh
  (`.github/workflows/deploy-staging.yml`). Xem `deploy/staging/README.md`.
