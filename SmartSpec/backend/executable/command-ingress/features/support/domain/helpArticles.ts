/**
 * Kho hướng dẫn sử dụng (nguồn duy nhất): bot hỗ trợ trích từ đây để trả lời, trang /help hiển thị y nguyên.
 * Viết cho NGƯỜI DÙNG (không phải người test): ngắn, theo bước, đúng tên nút trên giao diện.
 * `tab` = tab trong dự án (/project/:id/<tab>); `to` = trang ngoài dự án. Sửa giao diện thì sửa bài tương ứng.
 */
export interface HelpArticle {
  id: string;
  group: string;
  title: string;
  keywords: string[];
  body: string;
  tab?: string;
  to?: string;
}

export const HELP_ARTICLES: HelpArticle[] = [
  // ---------------------------------------------------------------- tài khoản
  {
    id: "login", group: "Tài khoản", title: "Đăng nhập, quên mật khẩu, đổi mật khẩu", to: "/login",
    keywords: ["đăng nhập", "mật khẩu", "quên", "đăng ký", "tài khoản", "otp", "khoá", "bị khoá"],
    body: `- Tài khoản do quản trị viên cấp; hệ thống không cho tự đăng ký. Cần tài khoản thì nhắn cho admin (tab "Nhắn admin" trong khung chat này).
- Quên mật khẩu: ở trang đăng nhập bấm "Quên mật khẩu", nhập email rồi mở thư đặt lại.
- Tài khoản mới có thể bị yêu cầu đổi mật khẩu ở lần đăng nhập đầu: đổi xong mới vào được.
- Không đăng nhập được dù đúng mật khẩu: có thể tài khoản đang bị khoá, hãy nhắn admin.`,
  },
  {
    id: "account-menu", group: "Tài khoản", title: "Thông tin cá nhân, ảnh đại diện, giao diện, ngôn ngữ", to: "/dashboard",
    keywords: ["ảnh đại diện", "avatar", "tên", "cá nhân", "giao diện tối", "dark", "sáng", "ngôn ngữ", "english", "tiếng nhật", "đăng xuất", "menu tài khoản"],
    body: `- Mở menu tài khoản: nút tròn có ảnh/chữ cái đầu tên ở góc trên bên phải.
- "Thông tin cá nhân": sửa họ tên, ảnh đại diện (ảnh được dùng cả ở phần Công việc), xem mức dùng AI.
- Giao diện Sáng / Tối / Theo hệ thống và Ngôn ngữ (Tiếng Việt, English, 日本語) chọn ngay trong menu, được nhớ khi đăng nhập máy khác.
- Menu còn có: Tìm nhanh (Ctrl+K), Workspace và team, Thông báo, Kết nối Claude.
- "Đăng xuất" ở cuối menu.`,
  },
  {
    id: "ai-model", group: "Tài khoản", title: "Chọn mô hình AI và xem mức dùng AI", to: "/dashboard",
    keywords: ["mô hình", "model", "claude", "mức dùng", "hết lượt", "giới hạn ai", "quota", "credit", "ai bị tắt"],
    body: `- Menu tài khoản → "Chọn mô hình AI" để đổi mô hình dùng khi sinh đặc tả, test case, sơ đồ.
- Menu tài khoản → "Thông tin cá nhân" → phần "Mức dùng AI": xem số lượt, chi phí đã dùng theo ngày/tuần/tháng và giới hạn của gói.
- Báo "hết lượt AI" hoặc "AI đã bị tắt": giới hạn do quản trị viên đặt theo gói tài khoản. Muốn nâng gói, nhắn admin.`,
  },
  // ---------------------------------------------------------------- dự án
  {
    id: "create-project", group: "Dự án", title: "Tạo dự án mới", to: "/dashboard",
    keywords: ["tạo dự án", "dự án mới", "project", "bắt đầu", "mô tả", "giới hạn dự án", "số dự án"],
    body: `1. Trang chủ (/dashboard) → "Tạo dự án mới" (hoặc Ctrl+K gõ "tạo dự án").
2. Nhập tên (bắt buộc) và mô tả yêu cầu (không bắt buộc). Có mô tả thì AI dựng sẵn use case ban đầu.
3. Bấm "Tạo dự án", chờ thanh xử lý báo "Dự án đã sẵn sàng" rồi "Xem chi tiết".
- Không tạo thêm được: bạn đã chạm số dự án tối đa của gói; nhắn admin để nâng gói.
- Tạo lỗi do AI: bấm "Thử lại", hoặc tạo dự án chỉ với tên rồi thêm đầu vào sau.`,
  },
  {
    id: "home-filters", group: "Dự án", title: "Tìm, lọc, ghim dự án ở trang chủ", to: "/dashboard",
    keywords: ["tìm dự án", "lọc", "ghim", "cần chú ý", "sắp xếp", "trang chủ", "dashboard"],
    body: `- Ô tìm kiếm lọc theo tên dự án (gõ không dấu cũng được).
- Rê chuột lên thẻ dự án → biểu tượng ghim để đưa dự án lên đầu; ghim được nhớ trên mọi máy.
- Bộ lọc nhanh: "Tất cả", "Đã ghim", "Cần chú ý" (dự án có test lỗi, việc quá hạn…).
- Thẻ dự án cho biết số use case, tỉ lệ test đạt, số bảng CSDL và tiến độ công việc.`,
  },
  {
    id: "trash", group: "Dự án", title: "Thùng rác: xoá, khôi phục dự án", to: "/dashboard",
    keywords: ["xoá dự án", "thùng rác", "khôi phục", "xoá vĩnh viễn", "trash", "lấy lại"],
    body: `- Thẻ dự án → nút ⋮ → "Chuyển vào thùng rác" (chỉ chủ dự án).
- Trang chủ → mục "Thùng rác": bấm "Khôi phục" để lấy lại, hoặc xoá vĩnh viễn (không lấy lại được).
- Thùng rác có ô tìm kiếm và bộ lọc như danh sách chính; chọn nhiều dự án để xoá hàng loạt.
- Không chuyển vào thùng rác được khi Claude đang ghi vào dự án: chờ vài giây rồi thử lại.`,
  },
  {
    id: "versions", group: "Dự án", title: "Phiên bản: bản nháp, chốt bản, so sánh", tab: "editor",
    keywords: ["phiên bản", "version", "bản nháp", "chốt", "final", "draft", "so sánh phiên bản", "quay lại bản cũ"],
    body: `- Ô "Phiên bản" trên đầu trang dự án cho biết bạn đang xem bản nào (Nháp hay Đã chốt).
- Sửa trên bản đã chốt thì hệ thống tự tạo bản nháp mới chứa thay đổi; bản chốt giữ nguyên.
- Menu Phiên bản → "So sánh phiên bản": xem use case thêm/bỏ/đổi, bấm dòng "Đổi" để xem trước/sau từng trường.
- Chọn phiên bản khác trong danh sách để xem dữ liệu của bản đó.`,
  },
  {
    id: "sharing", group: "Dự án", title: "Mời thành viên, vai trò, rời dự án", tab: "editor",
    keywords: ["chia sẻ", "mời", "thành viên", "vai trò", "người xem", "người chỉnh sửa", "lời mời", "rời dự án", "gỡ thành viên", "share"],
    body: `- Đầu trang dự án → "Thành viên" (Chia sẻ) → nhập email → chọn vai trò → "Gửi lời mời".
- Vai trò: Người xem (chỉ đọc), Người chỉnh sửa (sửa nội dung), Chủ dự án (toàn quyền).
- Người được mời nhận thông báo ở chuông và qua email; bấm Chấp nhận để vào dự án.
- Email chưa có tài khoản thì không mời được: nhờ admin cấp tài khoản rồi mời lại.
- Thành viên có thể tự "Rời dự án"; chủ dự án không bị gỡ được.`,
  },
  {
    id: "collaboration", group: "Dự án", title: "Nhiều người cùng sửa, ai đang online", tab: "editor",
    keywords: ["online", "cùng sửa", "xung đột", "tải lại", "đang sửa", "realtime", "người khác vừa sửa"],
    body: `- Đầu trang dự án hiện những ai đang mở dự án.
- Mục đang có người khác sửa sẽ ghi "X đang sửa".
- Nếu người khác lưu trước bạn, bạn sẽ được báo "… vừa sửa … Hãy tải lại": tải lại rồi sửa tiếp, thay đổi của người kia không bị ghi đè.`,
  },
  // ---------------------------------------------------------------- đặc tả
  {
    id: "input", group: "Đặc tả", title: "Thêm đầu vào (tài liệu, ảnh, ghi âm, văn bản)", tab: "editor",
    keywords: ["đầu vào", "tải tệp", "upload", "pdf", "docx", "ảnh", "ghi âm", "audio", "dán", "kéo thả", "input"],
    body: `- Tab Use case → khung "Đầu vào" bên trái → "Thêm đầu vào".
- Hỗ trợ PDF, Word, ảnh, âm thanh, văn bản. Có thể kéo thả tệp vào khung, Ctrl+V để dán ảnh chụp màn hình hoặc đoạn chữ.
- Tệp quá 200 MB hoặc văn bản quá 1 MB bị bỏ qua kèm thông báo.
- Sau khi thêm, AI phân tích và cập nhật use case; tiến trình hiện ngay trong khung.`,
  },
  {
    id: "usecases", group: "Đặc tả", title: "Use case: thêm, sửa, xoá, xem chi tiết", tab: "editor",
    keywords: ["use case", "usecase", "tác nhân", "actor", "luồng chính", "luồng phụ", "thêm use case", "sửa use case", "xoá use case"],
    body: `- Tab Use case: danh sách use case của phiên bản đang xem.
- "Thêm use case" → nhập tên, tác nhân, luồng chính… → Lưu.
- Bấm vào một use case để mở chi tiết; phím ← → chuyển use case trước/sau.
- Xoá hoặc sửa một use case có liên quan test case, bảng CSDL, công việc: hộp thoại liệt kê những gì bị ảnh hưởng trước khi bạn xác nhận.
- Sửa luồng của use case có test case: các test case đó được đánh dấu "Cần xem lại".`,
  },
  {
    id: "history", group: "Đặc tả", title: "Lịch sử chỉnh sửa và khôi phục bản cũ", tab: "editor",
    keywords: ["lịch sử", "khôi phục", "bản cũ", "hoàn tác", "undo", "ai đã sửa", "lỡ xoá", "restore"],
    body: `- Mở chi tiết use case → nút đồng hồ (Lịch sử); với test case: nút "Lịch sử" trong hộp chi tiết.
- Mỗi dòng là nội dung trước một lần sửa/xoá: thời điểm, người sửa, các trường khác bản hiện tại.
- "Khôi phục bản này" đưa nội dung cũ về (lần khôi phục cũng được lưu, có thể khôi phục ngược).
- Giữ tối đa 50 bản gần nhất cho mỗi mục.`,
  },
  {
    id: "spec-check", group: "Đặc tả", title: "Kiểm tra đặc tả và xuất SRS (Word/PDF)", tab: "editor",
    keywords: ["kiểm tra đặc tả", "điểm", "lỗi đặc tả", "xuất", "srs", "word", "docx", "pdf", "in"],
    body: `- Tab Use case → "Kiểm tra đặc tả": chấm điểm /100, liệt kê Lỗi/Cảnh báo/Gợi ý; "Mở" đưa tới đúng mục cần sửa. Không tốn lượt AI.
- Tab Use case → "Xuất" → "Tải SRS (.docx)" hoặc "In / lưu PDF" (gồm use case, từ điển dữ liệu, kế hoạch kiểm thử).`,
  },
  {
    id: "testcases", group: "Kiểm thử", title: "Test case: tạo, sinh bằng AI, chạy, xuất", tab: "testcases",
    keywords: ["test case", "testcase", "kiểm thử", "sinh test", "đạt", "thất bại", "xuất excel", "độ phủ", "cần xem lại", "bug"],
    body: `- Tab Test case → "Thêm" để tạo tay (tiêu đề và ít nhất một bước là bắt buộc), hoặc "Sinh bằng AI" chọn use case cần sinh.
- Các ô thống kê Đạt / Thất bại / Chưa chạy / Tổng bấm được để lọc danh sách.
- Nút độ phủ: mỗi use case có bao nhiêu test case, use case nào chưa có; xuất CSV được.
- "Xuất" → chọn trường cần xuất → tải bảng tính.
- Huy hiệu "Cần xem lại" xuất hiện khi use case liên quan vừa đổi; bấm "Đã xem lại" khi đã kiểm tra.`,
  },
  {
    id: "database", group: "Thiết kế", title: "Cơ sở dữ liệu: sinh schema, sơ đồ, xuất SQL", tab: "database",
    keywords: ["cơ sở dữ liệu", "csdl", "database", "bảng", "cột", "khoá ngoại", "quan hệ", "schema", "sql", "erd", "sơ đồ csdl"],
    body: `- Tab CSDL → "Sinh schema bằng AI" từ use case, hoặc thêm bảng/cột/quan hệ bằng tay.
- "Dạng sơ đồ": kéo bảng, "Tự sắp xếp", "Vừa màn hình", ô "Tìm bảng".
- "Xuất" để tải schema hoặc file SQL.
- Ctrl+K gõ tên bảng hoặc tên cột (ví dụ "email") để mở thẳng bảng đó.`,
  },
  {
    id: "uml", group: "Thiết kế", title: "Sơ đồ UML (use case, hoạt động, tuần tự)", tab: "uml",
    keywords: ["uml", "sơ đồ", "diagram", "activity", "sequence", "tuần tự", "hoạt động", "dựng sơ đồ"],
    body: `- Tab UML → "Dựng từ use case" để AI sinh sơ đồ; dựng lại sẽ thay thế sơ đồ cũ, không nhân đôi.
- Kéo, thu phóng, nút vừa khung để xem toàn bộ; xuất ảnh từ thanh công cụ của sơ đồ.`,
  },
  {
    id: "copilot", group: "Thiết kế", title: "Trợ lý AI trong dự án", tab: "ai-copilot",
    keywords: ["trợ lý ai", "copilot", "hỏi ai", "chat ai", "đề xuất", "áp dụng"],
    body: `- Tab Trợ lý AI: hỏi về dữ liệu của dự án, hoặc nhờ "thêm use case…", "sửa độ ưu tiên test case…".
- AI trả về thẻ đề xuất (Tạo/Sửa/Xoá); bấm "Áp dụng" và xác nhận thì mới ghi thật.
- Người xem (chỉ đọc) không áp dụng được đề xuất. Mỗi câu hỏi tính vào mức dùng AI của bạn.
- Khác với bot hỗ trợ này: bot chỉ hướng dẫn cách dùng hệ thống, không đọc dữ liệu dự án.`,
  },
  // ---------------------------------------------------------------- công việc
  {
    id: "work", group: "Công việc", title: "Công việc: backlog, board, sprint", tab: "work",
    keywords: ["công việc", "task", "backlog", "board", "sprint", "kanban", "giao việc", "story point", "workhub", "việc con", "subtask"],
    body: `- Tab Công việc → Backlog: thêm công việc (mã <KEY>-n), sửa người làm, độ ưu tiên, Story Points ngay trên dòng.
- Chọn nhiều dòng (Shift để chọn dải) để đổi hàng loạt, đưa vào sprint, xoá.
- Board: kéo thẻ giữa các cột trạng thái.
- Sprint (dự án Scrum): tạo sprint, thêm việc, "Bắt đầu Sprint" (bị khoá khi sprint chưa có việc).
- Việc con được giao cho người làm của việc cha nếu chưa chọn người.
- Lần đầu vào tab có thể hiện "Đang chuẩn bị quyền truy cập…" vài giây.`,
  },
  {
    id: "work-more", group: "Công việc", title: "Tài liệu, cuộc họp, trao đổi, báo cáo", tab: "work",
    keywords: ["tài liệu", "cuộc họp", "lịch", "trao đổi", "chat nhóm", "báo cáo", "biểu đồ", "phát hành", "deploy", "release"],
    body: `- Trong tab Công việc: Tài liệu (soạn và lưu tài liệu nhóm), Cuộc họp & Lịch, Trao đổi (nhắn tin nhóm theo thời gian thực), Báo cáo (biểu đồ tiến độ).
- Phát hành: tạo bản phát hành, ghi deploy; lỗi của bản deploy tự thành Bug.
- Sửa use case làm các công việc liên quan có cờ "Yêu cầu đã thay đổi".`,
  },
  // ---------------------------------------------------------------- tiện ích
  {
    id: "shortcuts", group: "Mẹo", title: "Bảng lệnh Ctrl+K và phím tắt", to: "/dashboard",
    keywords: ["ctrl+k", "phím tắt", "tìm nhanh", "bảng lệnh", "command", "shortcut", "alt"],
    body: `- Ctrl+K (⌘K trên Mac): tìm và mở nhanh dự án, tab, use case, test case, bảng CSDL; gõ không dấu cũng được.
- Trong dự án: Alt(⌥)+1…7 chuyển tab (Use case … Nhật ký), "/" vào ô tìm kiếm, "?" xem toàn bộ phím tắt.`,
  },
  {
    id: "claude-connect", group: "Mẹo", title: "Kết nối Claude Code và thiết bị", to: "/connect-claude",
    keywords: ["claude code", "mcp", "token", "kết nối claude", "vs code", "extension", "thiết bị", "agent"],
    body: `- Trang "Kết nối Claude" (/connect-claude) → "Tạo token" (chỉ hiện một lần, hãy sao chép ngay) → chạy lệnh ở bước 2 trong terminal.
- Sau đó hỏi Claude Code "liệt kê dự án ForgeAI của tôi"; Claude thêm/sửa use case thì trang web tự cập nhật.
- Thu hồi token bất cứ lúc nào ở cùng trang. Extension VS Code đăng nhập qua trang /devices.`,
  },
  {
    id: "notifications", group: "Mẹo", title: "Thông báo", to: "/dashboard",
    keywords: ["thông báo", "chuông", "notification", "email thông báo"],
    body: `- Chuông cạnh nút tài khoản (góc trên bên phải): lời mời, đổi vai trò, AI chạy xong/lỗi, admin trả lời hỗ trợ…
- Thông báo của phần Công việc xem ở trang /notifications.`,
  },
  {
    id: "support", group: "Mẹo", title: "Liên hệ quản trị viên", to: "/help",
    keywords: ["admin", "quản trị", "liên hệ", "hỗ trợ", "báo lỗi", "nâng gói", "gói", "giá"],
    body: `- Khung chat góc dưới bên phải → tab "Nhắn admin": gửi câu hỏi, báo lỗi, xin nâng gói hoặc cấp tài khoản.
- Tin nhắn kèm trang bạn đang mở để admin dễ xử lý (tắt được ở ô "Gửi kèm trang đang mở").
- Admin trả lời sẽ hiện trong khung chat và ở chuông thông báo; nếu bạn không online, bạn nhận thêm email.`,
  },
];
