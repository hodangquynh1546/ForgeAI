# Hướng dẫn chạy, sử dụng và test tay ForgeAI

Mỗi bảng là một nhóm chức năng. Làm lần lượt từ trên xuống, đánh dấu cột **Đạt** (✅ / ❌), ghi lỗi vào cột **Ghi chú**.
Các nhóm sau dùng lại dữ liệu nhóm trước tạo ra (dự án, use case…), nên nên làm đúng thứ tự.

---

## 0. Chạy hệ thống

| Bước | Lệnh / thao tác | Kết quả mong đợi |
|---|---|---|
| 1 | Mở Docker Desktop | Docker chạy |
| 2 | macOS/Linux: `cd ForgeBridge && AUTH_RATE_LIMIT=1000 scripts/dev-all.sh start` · **Windows (PowerShell)**: `$env:AUTH_RATE_LIMIT="1000"; .\ForgeBridge\scripts\dev-all.ps1 start -Mode core` | In ra `✓ … is up` / `✓ … đã lên` cho từng dịch vụ |
| 3 | `scripts/dev-all.sh status` (Windows: `.\ForgeBridge\scripts\dev-all.ps1 status`) | Tất cả dịch vụ đang chạy |
| — | Lần đầu, cơ sở dữ liệu mới: tạo Admin `cd SmartSpec/backend && npx ts-node --transpile-only scripts/create-admin.ts <email>` (in mật khẩu tạm một lần) | Đăng nhập được, bị yêu cầu đổi mật khẩu |
| — | Chưa có key Claude: thêm `$env:AI_GATEWAY_FAKE="true"` trước khi `start` để AI trả lời giả (không tốn tiền) | Các luồng AI chạy được nhưng nội dung là giả |
| 4 | Mở http://localhost:5174 | Trang đăng nhập |
| — | Xem log một dịch vụ: `scripts/dev-all.sh logs smartspec-backend` (hoặc `smartspec-frontend`, `workhub-backend`, `workhub-frontend`, `forgebridge`) | — |
| — | Tắt: `scripts/dev-all.sh stop` | — |

**Cổng:** Web 5174 · Lõi (SmartSpec backend) 8000 · Công việc (WorkHub) 8080 · ForgeBridge 8090.
**Lưu ý:** backend không tự nạp lại khi sửa code → sửa backend xong phải `stop` rồi `start`.

**Tài khoản cần có để test:**
- **A – Quản trị viên** (tài khoản admin của bạn).
- **B – Người dùng thường** (tài khoản user của bạn).
- **C – Thành viên được mời**: tạo ở bước 2.1, xoá ở bước 9.

Mẹo: mở B và C ở cửa sổ ẩn danh hoặc trình duyệt khác để đăng nhập song song với A.

---

## 1. Đăng nhập & tài khoản

| # | Chức năng | Bước | Kết quả mong đợi | Đạt | Ghi chú |
|---|---|---|---|---|---|
| 1.1 | Đăng nhập | Nhập email + mật khẩu của B → Đăng nhập | Vào `/dashboard` (danh sách dự án) | | |
| 1.2 | Sai mật khẩu | Nhập sai mật khẩu | Báo lỗi tiếng Việt, không vào được | | |
| 1.3 | Đăng ký | `/register` → điền thông tin | Chuyển sang xác thực email / OTP | | |
| 1.4 | Quên mật khẩu | `/forgot-password` → nhập email | Báo đã gửi email đặt lại | | |
| 1.5 | Bắt đổi mật khẩu | Đăng nhập bằng tài khoản admin tạo có tick "Bắt đổi mật khẩu" (bước 2.1) | Bị chuyển tới `/change-password`, đổi xong mới vào được | | |
| 1.6 | Menu tài khoản | Góc dưới thanh bên → Tài khoản | Xem/sửa thông tin cá nhân | | |
| 1.7 | Chọn mô hình AI | Menu tài khoản → Chọn mô hình AI | Mở hộp chọn mô hình, lưu được | | |
| 1.8 | Đăng xuất | Menu tài khoản → Đăng xuất | Về trang đăng nhập; vào lại `/dashboard` bị đẩy về `/login` | | |
| 1.9 | Trang 404 | Mở `http://localhost:5174/abcxyz` | Trang "Không tìm thấy trang" kèm nút quay về | | |

---

## 2. Quản trị (đăng nhập A, vào `/admin`)

| # | Chức năng | Bước | Kết quả mong đợi | Đạt | Ghi chú |
|---|---|---|---|---|---|
| 2.0 | Chặn người thường | Đăng nhập B, mở `/admin` | Trang "không có quyền" | | |
| 2.1 | Cấp tài khoản | Người dùng → Cấp tài khoản mới → nhập email C, để trống mật khẩu, tick "Bắt đổi mật khẩu" → Tạo | Hiện mật khẩu tự sinh + nút Chép; C xuất hiện trong bảng | | |
| 2.2 | Tạo kèm giới hạn AI | Khi tạo, tick "Đặt giới hạn AI ngay" → chọn dự án được dùng, trần ngày/tuần/tháng | Tạo xong, C có nhãn giới hạn | | |
| 2.3 | Tìm & lọc | Gõ tên/email; lọc vai trò, trạng thái, "Chỉ người có giới hạn AI" | Bảng lọc đúng | | |
| 2.4 | Kỳ thống kê | Bấm Ngày / Tuần / Tháng | Cột mức dùng AI đổi theo kỳ | | |
| 2.5 | Cấp/bỏ quyền quản trị | Nút khiên ở dòng C | Vai trò đổi; không bỏ được quyền của chính mình | | |
| 2.6 | Khoá / mở khoá | Nút ổ khoá ở dòng C → thử đăng nhập C | Bị khoá thì C không đăng nhập được; mở khoá thì được | | |
| 2.7 | Đặt lại mật khẩu | Nút "Đặt lại mật khẩu" ở dòng C | Hiện mật khẩu mới | | |
| 2.8 | Thao tác hàng loạt | Tick nhiều dòng → Khoá / Mở khoá / Xoá | Báo số tài khoản đã xử lý và số bị bỏ qua (chính bạn, admin cuối, còn sở hữu dự án) | | |
| 2.9 | Chi tiết người dùng | Bấm vào tên C | Thấy: mức dùng theo kỳ, biểu đồ 30 ngày, dự án đang tham gia, task được giao ở Công việc, AI theo tính năng, giới hạn AI, lượt chạy AI, hoạt động gần đây | | |
| 2.10 | Sửa giới hạn AI | Trong chi tiết C → Giới hạn AI → đổi trần / tắt AI → Lưu | Lưu thành công; C dùng AI vượt trần thì bị chặn | | |
| 2.11 | Tổng quan | `/admin` | Số liệu tổng + Hoạt động gần đây | | |
| 2.12 | Dự án | `/admin/projects` | Danh sách dự án, chủ, thành viên; chuyển vào thùng rác / khôi phục / xoá vĩnh viễn được | | |
| 2.13 | AI và API key | `/admin/ai` → Thêm key → nhập key Claude → Kiểm tra | Key được lưu (che bớt), nút kiểm tra báo thành công/lỗi | | |
| 2.14 | Nhật ký | `/admin/logs` → lọc theo loại | Thấy các thao tác vừa làm ở trên | | |

---

## 3. Dự án (đăng nhập B, trang `/dashboard`)

| # | Chức năng | Bước | Kết quả mong đợi | Đạt | Ghi chú |
|---|---|---|---|---|---|
| 3.1 | Tạo dự án | Tạo dự án mới → nhập Tên + Mô tả (vài câu yêu cầu) → Tạo dự án | Thanh xử lý chạy → "Dự án đã sẵn sàng!" → Xem chi tiết | | |
| 3.2 | Tạo lỗi | Thử khi AI hết lượt / tắt AI | Hiện "Xử lý thất bại" + nút Thử lại | | |
| 3.3 | Tìm/lọc dự án | Ô tìm kiếm trên dashboard | Lọc đúng | | |
| 3.4 | Menu ⋮ của thẻ | Bấm ⋮ trên thẻ dự án | Có các thao tác: mở, chia sẻ, chuyển vào thùng rác… | | |
| 3.5 | Phiên bản | Trong dự án → ô "Phiên bản" trên header → chọn phiên bản khác / quay về phiên bản cha | Dữ liệu đổi theo phiên bản | | |
| 3.6 | Người online | Header → Đang online | Thấy ai đang mở dự án (mở bằng 2 tài khoản để thử) | | |

---

## 4. Các tab trong dự án

| # | Tab | Bước | Kết quả mong đợi | Đạt | Ghi chú |
|---|---|---|---|---|---|
| 4.1 | Use case | Mở tab → xem danh sách | Danh sách use case, trạng thái hiển thị tiếng Việt | | |
| 4.2 | Use case – tạo | Thêm use case → nhập tên, tác nhân, luồng chính → Lưu | Lưu được, **tác nhân không bị mất** khi mở lại | | |
| 4.3 | Use case – sửa/xoá | Sửa một use case, đổi tác nhân → Lưu; rồi xoá | Giữ đúng thay đổi; xoá có hộp xác nhận | | |
| 4.4 | Test case – tạo | Tab Test case → thêm → chọn loại (cả loại "Đơn vị"), độ ưu tiên, các bước → Lưu | Lưu thật (mở lại vẫn còn); độ ưu tiên/loại hiển thị tiếng Việt | | |
| 4.5 | Test case – kiểm tra dữ liệu | Thử lưu khi không có bước nào / bỏ trống tiêu đề | Báo lỗi rõ ràng, không lưu | | |
| 4.6 | Test case – AI | Sinh test case bằng AI / Cải thiện test case | Có kết quả hoặc báo lỗi hết lượt AI | | |
| 4.7 | Test case – xuất | Xuất test case → chọn trường, cấu hình trang tính → Xuất | Tải về file bảng tính đúng các trường đã chọn | | |
| 4.8 | Cơ sở dữ liệu | Tab Cơ sở dữ liệu → Sinh schema bằng AI; thêm bảng, khoá ghép, quan hệ | Bảng và quan hệ hiện đúng | | |
| 4.9 | Cơ sở dữ liệu – xuất | Xuất schema / Xuất SQL | Tải về được | | |
| 4.10 | UML – dựng | Tab UML → "Dựng từ use case" | Sinh sơ đồ use case; bấm lại thì **thay thế**, không nhân đôi | | |
| 4.11 | UML – hiển thị | Mở sơ đồ; bấm nút vừa khung | Sơ đồ vừa khung, kéo/zoom được | | |
| 4.12 | Trợ lý AI | Tab Trợ lý AI → hỏi về dự án | AI trả lời dựa trên dữ liệu dự án; thu/mở các cột được | | |
| 4.13 | Nhật ký | Tab Nhật ký | Lịch sử thao tác / đầu ra của dự án | | |
| 4.14 | Đường dẫn sai trong dự án | Mở `/project/<id>/abc` | Tự chuyển về trang dự án | | |

---

## 5. Chia sẻ dự án & lời mời (A hoặc B là chủ, C là người được mời)

| # | Chức năng | Bước | Kết quả mong đợi | Đạt | Ghi chú |
|---|---|---|---|---|---|
| 5.1 | Mở hộp chia sẻ | Header dự án → Thành viên | Hộp chia sẻ nằm trên cùng (không bị header che), chữ tiếng Việt | | |
| 5.2 | Mời | Nhập email C, chọn vai trò "Người chỉnh sửa" → Gửi lời mời | Dòng C hiện trạng thái "Đang chờ" | | |
| 5.3 | Nhận lời mời | Đăng nhập C → chuông thông báo | Thấy tên dự án, **tên người mời**, vai trò tiếng Việt | | |
| 5.4 | Chấp nhận | C bấm Chấp nhận | Dự án hiện trong danh sách của C; bên chủ thấy "Đã tham gia" | | |
| 5.5 | Từ chối | Mời lại một email khác rồi từ chối | Trạng thái "Đã từ chối" | | |
| 5.6 | Đổi vai trò / gỡ | Chủ đổi C sang "Người xem", rồi gỡ C | C bị giới hạn quyền sửa; gỡ xong C mất dự án | | |
| 5.7 | Rời dự án | C tự rời dự án | C được đưa về `/dashboard` | | |
| 5.8 | Quyền Công việc | C vừa chấp nhận → vào tab Công việc ngay | Hiện "Đang chuẩn bị quyền truy cập…" vài giây rồi vào được | | |

---

## 6. Công việc (tab "Công việc" trong dự án)

| # | Chức năng | Bước | Kết quả mong đợi | Đạt | Ghi chú |
|---|---|---|---|---|---|
| 6.1 | Tổng quan | Tổng quan | Số liệu task, tiến độ | | |
| 6.2 | Backlog – thêm việc | Backlog → thêm công việc | Task mới có mã `<KEY>-n`; ô tìm kiếm gợi ý theo mã dự án | | |
| 6.3 | Chi tiết task | Bấm vào task → sửa mô tả, người làm, trạng thái; thêm bình luận | Lưu đúng, bình luận hiện ngay | | |
| 6.4 | Sprint (dự án Scrum) | Sprint → tạo sprint | Sprint mới; nút "Bắt đầu" **bị khoá** khi chưa có việc | | |
| 6.5 | Đưa việc vào sprint | Trong sprint → "Thêm N vào Sprint" → Bắt đầu Sprint | Sprint chuyển sang đang chạy | | |
| 6.6 | Board | Board → kéo thẻ sang "Đang làm" | Thẻ đổi cột, tải lại vẫn giữ | | |
| 6.7 | AI – Lập kế hoạch | AI → Lập kế hoạch | AI đề xuất danh sách task | | |
| 6.8 | AI – Chạy task | AI → AI chạy task | Xem/khởi chạy lượt AI làm task (cần agent Claude Code, xem mục 8) | | |
| 6.9 | AI – Kiểm thử | AI → Kiểm thử | Kết quả chạy test; test hỏng tạo Bug | | |
| 6.10 | Phát hành | Phát hành → Phát hành / Deploy / Lỗi bản deploy | Tạo bản phát hành, ghi deploy; lỗi deploy tạo Bug | | |
| 6.11 | Báo cáo | Báo cáo | Biểu đồ tiến độ | | |
| 6.12 | Tài liệu | Tài liệu → tạo tài liệu → sửa | Lưu được | | |
| 6.13 | Cuộc họp & lịch | Cuộc họp → tạo cuộc họp; mở lịch | Cuộc họp hiện trên lịch | | |
| 6.14 | Trao đổi | Trao đổi → gửi tin nhắn | Tin hiện ngay (mở 2 tài khoản để thấy thời gian thực) | | |
| 6.15 | Theo use case | Quản lý → Theo use case | Task nhóm theo use case | | |
| 6.16 | Thành viên / Nhật ký / Cài đặt | Quản lý → từng mục | Thành viên đã đồng bộ; nhật ký có thao tác; cài đặt lưu được (chỉ chủ thấy Nhật ký, Cài đặt) | | |
| 6.17 | Đổi use case → cờ | Sửa một use case ở tab Use case → quay lại Công việc | Task liên quan có cờ "Yêu cầu đã thay đổi" | | |
| 6.18 | Tổ chức | `/org` → workspace, team, nhật ký tổ chức | Mở được, thao tác lưu được | | |
| 6.19 | Thông báo | `/notifications` | Danh sách thông báo phần Công việc | | |

---

## 7. Thùng rác (trang `/dashboard`)

| # | Chức năng | Bước | Kết quả mong đợi | Đạt | Ghi chú |
|---|---|---|---|---|---|
| 7.1 | Chuyển vào thùng rác | ⋮ trên thẻ → Chuyển vào thùng rác → xác nhận | Hộp xác nhận nền sáng, tiếng Việt; dự án sang mục Thùng rác | | |
| 7.2 | Khôi phục | Thùng rác → nút "Khôi phục" | Dự án quay lại danh sách | | |
| 7.3 | Xoá vĩnh viễn | Thùng rác → nút xoá vĩnh viễn → xác nhận (nút đỏ) | Dự án biến mất hẳn | | |
| 7.4 | Xoá hàng loạt | Chọn nhiều dự án trong thùng rác → xoá vĩnh viễn | Xoá hết các dự án đã chọn | | |

---

## 8. Kết nối Claude & thiết bị

| # | Chức năng | Bước | Kết quả mong đợi | Đạt | Ghi chú |
|---|---|---|---|---|---|
| 8.1 | Tạo token | `/connect-claude` → Tạo token | Token hiện **một lần**, có nút Sao chép | | |
| 8.2 | Thêm vào Claude Code | Sao chép lệnh ở bước 2 → chạy trong terminal | `claude mcp list` thấy máy chủ ForgeAI | | |
| 8.3 | Dùng thử | Trong Claude Code hỏi "liệt kê dự án ForgeAI của tôi" | Trả về danh sách dự án | | |
| 8.4 | Thu hồi | Bấm Thu hồi token | Claude Code không gọi được nữa | | |
| 8.5 | Duyệt thiết bị | Đăng nhập từ extension VS Code ForgeAI Agent → mở `/devices` → duyệt | Extension đăng nhập được, thấy "Việc của tôi" | | |

---

## 9. Dọn dẹp sau khi test

| Bước | Thao tác |
|---|---|
| 1 | Xoá vĩnh viễn các dự án test (mục 7.3) |
| 2 | Quản trị → Người dùng → xoá tài khoản C và các tài khoản tạm khác |
| 3 | Không ghi mật khẩu, token vào file trong repo |

---

## Mẫu ghi lỗi

| Mục # | Mô tả lỗi | Bước tái hiện | Ảnh chụp / log | Mức độ (cao / vừa / thấp) |
|---|---|---|---|---|
| | | | | |
