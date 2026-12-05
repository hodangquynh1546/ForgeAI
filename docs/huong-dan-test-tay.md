# Hướng dẫn chạy, sử dụng và test tay ForgeAI

Mỗi bảng là một nhóm chức năng. Làm lần lượt từ trên xuống, đánh dấu cột **Đạt** (✅ / ❌), ghi lỗi vào cột **Ghi chú**.
Các nhóm sau dùng lại dữ liệu nhóm trước tạo ra (dự án, use case…), nên nên làm đúng thứ tự.

---

## 0. Chạy hệ thống

| Bước | Lệnh / thao tác | Kết quả mong đợi |
|---|---|---|
| 1 | Mở Docker Desktop | Docker chạy |
| 2 | `cd ForgeBridge && AUTH_RATE_LIMIT=1000 scripts/dev-all.sh start` | In ra `✓ … is up` cho từng dịch vụ |
| 3 | `scripts/dev-all.sh status` | Tất cả dịch vụ đang chạy |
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
| 1.3 | Không tự đăng ký | Mở `/register`; xem trang đăng nhập | `/register` chuyển về `/login`; trang đăng nhập ghi "Liên hệ quản trị viên để được cấp"; tài khoản do Admin tạo | | |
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
| 2.5 | Một quản trị viên duy nhất | Xem danh sách người dùng, form tạo tài khoản | Không thấy tài khoản quản trị nào, không có lựa chọn "Quản trị viên"; mở `/dashboard` bằng tài khoản quản trị thì về `/admin` | | |
| 2.5b | Hạn mức dự án | Thêm người dùng C với "Số dự án tối đa" = 1 (hoặc sửa ở chi tiết C) | C tự tạo được 1 dự án; tạo dự án thứ 2 hoặc nhận lời mời vào dự án khác thì bị chặn kèm lý do. Admin không có nút thêm người vào dự án (chỉ đổi vai trò/gỡ) | | |
| 2.5c | Doanh thu, lợi nhuận | Tổng quan → Cài đặt doanh thu: giá mặc định, tỷ giá → Lưu; đặt giá riêng cho C ở chi tiết C | Thẻ doanh thu/chi phí AI/lợi nhuận tháng này và biểu đồ theo tháng cập nhật; nhãn tháng đổi theo ngôn ngữ | | |
| 2.5d | Nền và ngôn ngữ | Thanh bên quản trị (hoặc menu tài khoản của người dùng) → Sáng / Tối / Theo hệ thống; Ngôn ngữ → English / 日本語 | Đổi ngay không tải lại trang; đăng nhập máy khác vẫn giữ lựa chọn; nội dung người dùng (tên dự án, use case) không bị dịch | | |
| 2.5e | Tiêu đề và bộ lọc đứng yên | Mở danh sách dài (Người dùng, Nhật ký, Use case, Backlog, Tài liệu) rồi cuộn | Header, thanh tab, bộ lọc và dòng tiêu đề bảng đứng yên; chỉ nội dung cuộn; chữ không bị ngắt giữa từ | | |
| 2.5f | Bảng lệnh nhanh | Bấm Ctrl+K (⌘K) ở trang chủ và trong dự án; gõ "csdl", tên dự án không dấu, "tao du an" | Mở đúng tab/dự án; "Tạo dự án mới" mở hộp tạo; Esc đóng; ↑/↓/Enter chọn được | | |
| 2.5g | Tạo dự án chỉ với tên | Dự án mới, chỉ nhập tên, bấm Tạo | Tạo được; tab Use case hiện "Bắt đầu đặc tả dự án", nút Thêm đầu vào mở khung tải tệp bên phải | | |
| 2.5h | Tìm use case / test case bằng Ctrl+K | Trong dự án có dữ liệu, Ctrl+K, gõ tên một use case không dấu, Enter; lặp lại với một test case | Mở đúng tab và hộp chi tiết của mục đó | | |
| 2.5i | Duyệt chi tiết use case | Mở chi tiết một use case, bấm › hoặc phím → / ← | Chuyển sang use case sau/trước theo thứ tự đang hiển thị, góc trên ghi "2/12" | | |
| 2.5j | Gộp nhật ký | Nhập nhiều use case một lần (Claude hoặc nhập JSON), mở Nhật ký | Một dòng "… đã tạo use case (12): A, B, C…", bấm mở ra 12 dòng | | |
| 2.5l | Đường quan hệ CSDL | Mở Dạng sơ đồ với lược đồ có khoá ngoại; kéo một bảng chắn giữa hai bảng có quan hệ | Đường đi từ dòng cột FK tới dòng khoá chính, vòng quanh bảng chắn, không cắt qua thẻ nào | | |
| 2.5m | Vừa màn hình / tìm bảng | Bấm nút Vừa màn hình; gõ tên bảng vào ô Tìm bảng rồi Enter | Thấy toàn bộ các bảng; bảng khớp được đưa vào giữa và chọn | | |
| 2.5n | Giao vai ở Tổng quan Công việc | Dự án có ≥2 thành viên, PO/SM chưa có; chọn người ở ô "Chưa có · chọn người" | Lưu ngay, tên hiện ở Đội ngũ chính và trang Thành viên | | |
| 2.5k | Sơ đồ CSDL không đè | Mở Cơ sở dữ liệu > Dạng sơ đồ với lược đồ ≥6 bảng; bấm Tự sắp xếp; đổi sang giao diện tối | Không bảng nào chồng lên nhau; tên bảng, nhãn FK đọc được ở nền tối | | |
| 2.5o | Sửa hàng loạt ở Backlog | Công việc > Backlog: tích 3 dòng (bấm dòng 1, giữ Shift bấm dòng 3); đổi Độ ưu tiên ở thanh "Đã chọn 3"; thử Giao cho, Đưa vào Sprint, Xoá | Cả 3 việc đổi cùng lúc, hiện câu "Đã … 3 công việc"; Xoá hỏi xác nhận; người không có quyền sửa không thấy ô chọn | | |
| 2.5p | Ô thống kê Test case | Có test case Đạt/Thất bại/chưa chạy; bấm lần lượt các ô Đạt, Thất bại, Chưa chạy, Tổng | Danh sách lọc theo ô bấm, ô đang chọn có viền; số trên các ô không đổi khi lọc; ô Tổng có thanh tỉ lệ và "Đã chạy x/y" | | |
| 2.5q | Phím tắt | Trong dự án, bấm ra vùng trống rồi bấm Alt(⌥)+3, Alt+5; bấm `/`; bấm `?` | Chuyển sang tab CSDL, Công việc; con trỏ vào ô tìm kiếm của trang; hiện bảng Phím tắt, Esc đóng | | |
| 2.5r | Thẻ bảng gọn | Cơ sở dữ liệu > Dạng sơ đồ, bấm Tự động bố trí | Bảng ít cột không còn khoảng trống thừa; sơ đồ tự vừa khung nhìn | | |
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
| 3.7 | Số liệu trên thẻ | Xem thẻ dự án có use case/test case | Thẻ hiện "N use case", "N test · x% đạt", số bảng CSDL, "x/y xong" (khi có task) | | |
| 3.8 | Ghim dự án | Rê chuột lên thẻ → bấm ghim; tải lại trang; đăng nhập máy khác | Dự án ghim lên đầu, vẫn ghim sau khi tải lại/đổi máy; bấm lần nữa để bỏ ghim | | |
| 3.9 | Màn hình điện thoại | Mở dự án ở bề ngang 390px (DevTools) → các tab Use case, Test case, CSDL, UML, Công việc | Không có thanh cuộn ngang; header gọn (nút quay lại chỉ còn biểu tượng); bảng test case thành thẻ | | |

---

## 3b. Trang chủ: lọc nhanh

| # | Chức năng | Bước | Kết quả mong đợi | Đạt | Ghi chú |
|---|---|---|---|---|---|
| 3b.2 | Lọc nhanh | Bấm "Đã ghim", "Cần chú ý", "Tất cả" | Đúng dự án; không có dự án phù hợp thì báo và có nút "Xem tất cả" | | |

## 3c. Nhiều người cùng sửa (2 trình duyệt, 2 tài khoản cùng dự án)

| # | Chức năng | Thao tác | Kết quả mong đợi | Đạt? | Ghi chú |
|---|---|---|---|---|---|
| 3c.1 | Mời bằng email | Chia sẻ → "Quản lý thành viên" → gõ email người cần mời vào ô lọc → "Tìm & mời" | Khung Mời mở, đã điền email, gợi ý hiện người dùng | | |
| 3c.2 | Sửa cùng use case | A và B cùng mở sửa một use case; A lưu trước, B lưu sau | B nhận thông báo "… vừa sửa use case … Hãy tải lại", danh sách tự tải lại; sửa của A còn nguyên | | |
| 3c.3 | Sửa trên bản đã chốt | Bản hiện tại đã chốt; A sửa use case X, B (chưa tải lại) sửa use case Y | Cùng một bản nháp mới chứa cả hai sửa đổi; bản nháp thành bản hiện tại; không mất sửa đổi của A | | |

## 4. Các tab trong dự án

| # | Tab | Bước | Kết quả mong đợi | Đạt | Ghi chú |
|---|---|---|---|---|---|
| 4.1 | Use case | Mở tab → xem danh sách | Danh sách use case, trạng thái hiển thị tiếng Việt | | |
| 4.2 | Use case – tạo | Thêm use case → nhập tên, tác nhân, luồng chính → Lưu | Lưu được, **tác nhân không bị mất** khi mở lại | | |
| 4.3 | Use case – sửa/xoá | Sửa một use case, đổi tác nhân → Lưu; rồi xoá | Giữ đúng thay đổi; xoá có hộp xác nhận | | |
| 4.3b | Use case – số test case | Xem danh sách use case; mở chi tiết một use case | Cạnh tên có số test case (vàng khi chưa có, đỏ khi có lỗi); chi tiết có "Xem test case" và "Sinh test case cho use case này" (mở hộp sinh, chỉ chọn sẵn use case đó) | | |
| 4.3c | Đầu vào – kéo thả/dán | Kéo một file PDF/ảnh vào khung Đầu vào; chụp màn hình rồi Ctrl+V; dán đoạn chữ ngoài ô nhập | Biểu mẫu tự mở, tệp được thêm (ảnh dán có tên `anh-dan-…`), chữ được nối vào ô văn bản; tệp không hỗ trợ bị bỏ qua có báo | | |
| 4.3d | Use case – tác động | Bấm Xoá một use case có test case; bấm Sửa use case đó | Hộp thoại liệt kê số test case, bảng CSDL, sơ đồ, task bị ảnh hưởng | | |
| 4.3e | Test case cần xem lại | Sửa luồng chính của một use case có test case → Lưu; sang tab Test case | Báo "N test case được đánh dấu cần xem lại"; tab Test case có nút "Cần xem lại N", dòng có huy hiệu kèm lý do; bấm huy hiệu hoặc "Đã xem lại" thì hết cờ. Chỉ đổi mô tả thì không đánh dấu | | |
| 4.3f | Kiểm tra đặc tả | Tab Use case → "Kiểm tra đặc tả" | Panel có điểm /100, lọc Lỗi/Cảnh báo/Gợi ý; "Mở" mở đúng use case/test case, "Sinh test case" mở hộp sinh cho đúng use case; không tốn lượt AI | | |
| 4.3g | Xuất SRS | Tab Use case → Xuất → "Tải SRS (.docx)" và "In / lưu PDF" | Tệp .docx mở được bằng Word/Pages (tiêu đề, danh sách, bảng, tiếng Việt đúng); PDF có đủ use case, từ điển dữ liệu, kế hoạch kiểm thử | | |
| 4.3h | So sánh phiên bản | Chốt phiên bản, sửa một use case (tạo bản nháp) → menu Phiên bản → "So sánh phiên bản" | Thấy use case thêm/bỏ/đổi; bấm dòng "Đổi" xem trước/sau từng trường | | |
| 4.3i | Đầu vào quá cỡ | Kéo tệp > 200 MB; dán văn bản > 1 MB vào ô văn bản | Tệp bị bỏ qua có báo; văn bản quá dài báo và không cho gửi | | |
| 4.4 | Test case – tạo | Tab Test case → thêm → chọn loại (cả loại "Đơn vị"), độ ưu tiên, các bước → Lưu | Lưu thật (mở lại vẫn còn); độ ưu tiên/loại hiển thị tiếng Việt | | |
| 4.5 | Test case – kiểm tra dữ liệu | Thử lưu khi không có bước nào / bỏ trống tiêu đề | Báo lỗi rõ ràng, không lưu | | |
| 4.6 | Test case – AI | Sinh test case bằng AI / Cải thiện test case | Có kết quả hoặc báo lỗi hết lượt AI | | |
| 4.7 | Test case – xuất | Xuất test case → chọn trường, cấu hình trang tính → Xuất | Tải về file bảng tính đúng các trường đã chọn | | |
| 4.7b | Test case – độ phủ | Tab Test case → nút độ phủ (biểu tượng ✓ danh sách) | Bảng mỗi use case: số test case, kết quả, bảng CSDL, công việc; lọc "chỉ use case chưa có test case"; "Xem N" lọc danh sách; "Sinh test case" cho đúng use case; Xuất CSV mở được bằng Excel (tiếng Việt đúng) | | |
| 4.8 | Cơ sở dữ liệu | Tab Cơ sở dữ liệu → Sinh schema bằng AI; thêm bảng, khoá ghép, quan hệ | Bảng và quan hệ hiện đúng | | |
| 4.9 | Cơ sở dữ liệu – xuất | Xuất schema / Xuất SQL | Tải về được | | |
| 4.10 | UML – dựng | Tab UML → "Dựng từ use case" | Sinh sơ đồ use case; bấm lại thì **thay thế**, không nhân đôi | | |
| 4.11 | UML – hiển thị | Mở sơ đồ; bấm nút vừa khung | Sơ đồ vừa khung, kéo/zoom được | | |
| 4.12 | Trợ lý AI | Tab Trợ lý AI → hỏi về dự án | AI trả lời dựa trên dữ liệu dự án; thu/mở các cột được | | |
| 4.12b | Trợ lý AI – thao tác | Nhờ AI "thêm use case Quên mật khẩu" / "sửa độ ưu tiên test case X" | Hiện thẻ đề xuất (Tạo/Sửa/Xoá, xem chi tiết); Áp dụng → hỏi xác nhận → ghi thật, cây bên trái cập nhật; trên phiên bản đã chốt thì tạo bản nháp mới và chuyển sang đó; người xem không áp dụng được | | |
| 4.13 | Nhật ký | Tab Nhật ký | Lịch sử thao tác / đầu ra của dự án | | |
| 4.14 | Đường dẫn sai trong dự án | Mở `/project/<id>/abc` | Tự chuyển về trang dự án | | |

---

## 5. Chia sẻ dự án & lời mời (A hoặc B là chủ, C là người được mời)

| # | Chức năng | Bước | Kết quả mong đợi | Đạt | Ghi chú |
|---|---|---|---|---|---|
| 5.1 | Mở hộp chia sẻ | Header dự án → Thành viên | Hộp chia sẻ nằm trên cùng (không bị header che), chữ tiếng Việt | | |
| 5.2 | Mời | Nhập email C (thử cả chữ HOA và dấu cách thừa), chọn vai trò "Người chỉnh sửa" → Gửi lời mời | Dòng C hiện trạng thái "Đang chờ"; email lỗi gửi thì vẫn mời được (C vẫn nhận thông báo trong app) | | |
| 5.2b | Mời email chưa có tài khoản | Nhập email chưa đăng ký | Báo "Chưa có tài khoản… Nhờ quản trị viên cấp tài khoản rồi mời lại" | | |
| 5.2c | Link trong email | C bấm "Chấp nhận" trong email (đăng nhập hay chưa đều được) | Về trang `/dashboard` của web, hiện thông báo đã tham gia; bấm lại link lần nữa → "Bạn đã là thành viên" | | |
| 5.2d | Admin cấp tài khoản rồi mời | Admin tạo tài khoản D → chủ mời D → D đăng nhập lần đầu, chấp nhận → tab Công việc | D vào được dự án và tab Công việc (tài khoản Công việc tự liên kết khi đăng nhập) | | |
| 5.3 | Nhận lời mời | Đăng nhập C → chuông thông báo | Thấy tên dự án, **tên người mời**, vai trò tiếng Việt | | |
| 5.4 | Chấp nhận | C bấm Chấp nhận | Dự án hiện trong danh sách của C; bên chủ thấy "Đã tham gia" | | |
| 5.5 | Từ chối | Mời lại một email khác rồi từ chối | Trạng thái "Đã từ chối" | | |
| 5.6 | Đổi vai trò / gỡ | Chủ chọn vai trò "Người xem" ở ô vai trò của C, rồi gỡ C | C nhận thông báo "Vai trò trong dự án đã đổi", bị giới hạn quyền sửa (cả bên Công việc sau vài giây); gỡ xong C mất dự án | | |
| 5.6b | Không gỡ được chủ | Thử gỡ chủ dự án (qua API) | Báo "Không gỡ được chủ dự án khỏi dự án" | | |
| 5.7 | Rời dự án | C tự rời dự án | C được đưa về `/dashboard` | | |
| 5.8 | Quyền Công việc | C vừa chấp nhận → vào tab Công việc ngay | Hiện "Đang chuẩn bị quyền truy cập…" vài giây rồi vào được | | |

---

## 6. Công việc (tab "Công việc" trong dự án)

| # | Chức năng | Bước | Kết quả mong đợi | Đạt | Ghi chú |
|---|---|---|---|---|---|
| 6.1 | Tổng quan | Tổng quan | Số liệu task, tiến độ | | |
| 6.2 | Backlog – thêm việc | Backlog → thêm công việc | Task mới có mã `<KEY>-n`; ô tìm kiếm gợi ý theo mã dự án | | |
| 6.3 | Chi tiết task | Bấm vào task → sửa mô tả, người làm, trạng thái; thêm bình luận | Lưu đúng, bình luận hiện ngay | | |
| 6.3b | Story Points trên Backlog | Backlog → gõ số vào ô "SP" của một task → Enter (Esc để huỷ) | Lưu ngay, tải lại vẫn giữ; số ngoài 0–100 bị từ chối | | |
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
| 8.4 | Web tự cập nhật | Mở tab Use case của dự án, bảo Claude thêm use case | Use case hiện ngay, có thông báo "Claude vừa cập nhật use case" (không cần F5) | | |
| 8.5b | Không xoá khi Claude đang ghi | Trong lúc Claude đang ghi, chuyển dự án vào thùng rác | Bị từ chối, báo "Claude đang ghi vào dự án này…" | | |
| 8.5c | Luật AI của admin | Admin tắt AI của tài khoản (hoặc chỉ cho dự án khác) → bảo Claude đọc dự án | Claude nhận lỗi "Quản trị viên đã tắt AI…" / "không được dùng AI trong dự án này" | | |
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
