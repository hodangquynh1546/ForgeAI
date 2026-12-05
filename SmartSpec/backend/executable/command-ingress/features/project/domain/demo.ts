import { Types } from "mongoose";
import Usecase from "../../../../../internal/model/usecase";
import Testcase from "../../../../../internal/model/testcase";
import Database from "../../../../../internal/model/database";

/**
 * Dữ liệu "dự án mẫu" (Cửa hàng sách trực tuyến) để người mới bấm thử mọi màn hình mà không tốn lượt AI:
 * 6 use case (1 cái cố ý chưa có test case để thấy "Kiểm tra đặc tả" và "Cần chú ý"), thiết kế CSDL 6 bảng,
 * 9 test case với đủ trạng thái đạt / lỗi / chưa chạy.
 */
export const DEMO_PROJECT = {
  name: "Dự án mẫu: Cửa hàng sách trực tuyến",
  description: "Dự án mẫu để làm quen SmartSpec: use case, test case, thiết kế CSDL đã điền sẵn. Có thể sửa, xoá thoải mái.",
};

type Step = [string, string, string?];
const flow = (steps: Step[]) => steps.map(([actor, action, expected_result], i) => ({ step: i + 1, actor, action, expected_result: expected_result ?? "" }));

const UCS = [
  {
    key: "register", name: "Đăng ký tài khoản", module: "Tài khoản", priority: "high", actor: "Khách",
    goal: "Khách tạo tài khoản để mua hàng và theo dõi đơn",
    preconditions: ["Khách chưa đăng nhập", "Email chưa được dùng"],
    main_flow: flow([["Khách", "Mở trang Đăng ký"], ["Khách", "Nhập họ tên, email, mật khẩu"], ["Hệ thống", "Kiểm tra email chưa tồn tại, mật khẩu đủ mạnh"], ["Hệ thống", "Tạo tài khoản và gửi email xác minh", "Hiện thông báo kiểm tra hộp thư"]]),
    alternative_flows: [{ id: "A1", at_step: 3, condition: "Email đã được dùng", system_response: "Báo lỗi và gợi ý đăng nhập", end_state: "Không tạo tài khoản" }],
    rules: [{ id: "BR1", description: "Mật khẩu tối thiểu 8 ký tự, có chữ và số" }],
    postconditions: ["Tài khoản ở trạng thái chờ xác minh"],
  },
  {
    key: "login", name: "Đăng nhập", module: "Tài khoản", priority: "high", actor: "Khách hàng",
    goal: "Khách hàng vào hệ thống bằng email và mật khẩu",
    preconditions: ["Đã có tài khoản đã xác minh"],
    main_flow: flow([["Khách hàng", "Nhập email và mật khẩu"], ["Hệ thống", "Kiểm tra thông tin đăng nhập"], ["Hệ thống", "Tạo phiên đăng nhập", "Chuyển về trang chủ"]]),
    exceptions: [{ id: "E1", at_step: 2, type: "Business", description: "Sai mật khẩu 5 lần liên tiếp", system_response: "Khoá đăng nhập 15 phút" }],
    postconditions: ["Khách hàng đã đăng nhập"],
  },
  {
    key: "search", name: "Tìm kiếm sách", module: "Danh mục", priority: "medium", actor: "Khách",
    goal: "Tìm sách theo tên, tác giả hoặc thể loại",
    preconditions: ["Không cần đăng nhập"],
    main_flow: flow([["Khách", "Nhập từ khoá vào ô tìm kiếm"], ["Hệ thống", "Tìm theo tên sách, tác giả"], ["Hệ thống", "Hiện danh sách kết quả có phân trang", "Mỗi trang 20 sách"]]),
    postconditions: ["Không thay đổi dữ liệu"],
  },
  {
    key: "cart", name: "Thêm sách vào giỏ hàng", module: "Mua hàng", priority: "high", actor: "Khách hàng",
    goal: "Gom sách cần mua trước khi đặt hàng",
    preconditions: ["Đã đăng nhập", "Sách còn hàng"],
    main_flow: flow([["Khách hàng", "Bấm Thêm vào giỏ ở trang sách"], ["Hệ thống", "Tăng số lượng nếu sách đã có trong giỏ"], ["Hệ thống", "Cập nhật tổng tiền", "Biểu tượng giỏ hàng hiện số món"]]),
    rules: [{ id: "BR2", description: "Mỗi sách tối đa 10 cuốn trong một giỏ" }],
    postconditions: ["Giỏ hàng có sách vừa thêm"],
  },
  {
    key: "checkout", name: "Đặt hàng và thanh toán", module: "Mua hàng", priority: "high", actor: "Khách hàng",
    goal: "Chuyển giỏ hàng thành đơn hàng và thanh toán",
    preconditions: ["Đã đăng nhập", "Giỏ hàng không rỗng"],
    main_flow: flow([["Khách hàng", "Mở giỏ hàng, bấm Đặt hàng"], ["Khách hàng", "Nhập địa chỉ giao hàng, chọn cách thanh toán"], ["Hệ thống", "Kiểm tra tồn kho từng sách"], ["Hệ thống", "Tạo đơn hàng, trừ tồn kho, làm rỗng giỏ", "Hiện mã đơn hàng"]]),
    exceptions: [{ id: "E1", at_step: 3, type: "Business", description: "Một sách đã hết hàng", system_response: "Báo sách hết hàng, giữ nguyên giỏ" }],
    postconditions: ["Đơn hàng ở trạng thái Chờ xác nhận"],
  },
  {
    key: "review", name: "Đánh giá sách", module: "Danh mục", priority: "low", actor: "Khách hàng",
    goal: "Khách hàng chấm điểm và nhận xét sách đã mua",
    main_flow: flow([["Khách hàng", "Mở sách đã mua, chọn số sao và viết nhận xét"], ["Hệ thống", "Lưu đánh giá, cập nhật điểm trung bình"]]),
  },
];

const col = (name: string, type: string, extra: Record<string, any> = {}) => ({ name, type, nullable: !extra.is_primary_key, ...extra });
const TABLES = [
  { name: "users", description: "Tài khoản khách hàng", columns: [col("id", "uuid", { is_primary_key: true }), col("email", "varchar", { length: 255, unique: true, nullable: false }), col("password_hash", "varchar", { length: 255, nullable: false }), col("full_name", "varchar", { length: 120 }), col("verified_at", "timestamp")] },
  { name: "books", description: "Sách đang bán", columns: [col("id", "uuid", { is_primary_key: true }), col("title", "varchar", { length: 255, nullable: false }), col("author", "varchar", { length: 120 }), col("price", "decimal", { nullable: false }), col("stock", "int", { nullable: false })] },
  { name: "carts", description: "Giỏ hàng của khách", columns: [col("id", "uuid", { is_primary_key: true }), col("user_id", "uuid", { is_foreign_key: true, references: "users.id", nullable: false })] },
  { name: "cart_items", description: "Sách trong giỏ", columns: [col("cart_id", "uuid", { is_primary_key: true, is_foreign_key: true, references: "carts.id", primary_key_order: 1 }), col("book_id", "uuid", { is_primary_key: true, is_foreign_key: true, references: "books.id", primary_key_order: 2 }), col("quantity", "int", { nullable: false })] },
  { name: "orders", description: "Đơn hàng", columns: [col("id", "uuid", { is_primary_key: true }), col("user_id", "uuid", { is_foreign_key: true, references: "users.id", nullable: false }), col("status", "varchar", { length: 30, nullable: false }), col("total", "decimal", { nullable: false }), col("shipping_address", "text")] },
  { name: "order_items", description: "Sách trong đơn", columns: [col("order_id", "uuid", { is_primary_key: true, is_foreign_key: true, references: "orders.id", primary_key_order: 1 }), col("book_id", "uuid", { is_primary_key: true, is_foreign_key: true, references: "books.id", primary_key_order: 2 }), col("quantity", "int", { nullable: false }), col("unit_price", "decimal", { nullable: false })] },
].map((t, i) => ({ ...t, position: { x: 60 + (i % 3) * 320, y: 60 + Math.floor(i / 3) * 280 } }));
const RELATIONSHIPS = [
  { from_table: "users", to_table: "carts", type: "one-to-one" },
  { from_table: "carts", to_table: "cart_items", type: "one-to-many" },
  { from_table: "books", to_table: "cart_items", type: "one-to-many" },
  { from_table: "users", to_table: "orders", type: "one-to-many" },
  { from_table: "orders", to_table: "order_items", type: "one-to-many" },
  { from_table: "books", to_table: "order_items", type: "one-to-many" },
];

type TC = { uc: string; title: string; type: string; priority: string; status: string; steps: [string, string][]; tables: string[]; ops: string[]; ui: string[] };
const TCS: TC[] = [
  { uc: "register", title: "Đăng ký thành công với email mới", type: "ui", priority: "high", status: "passed", steps: [["Mở trang Đăng ký", "Hiện form"], ["Nhập họ tên, email mới, mật khẩu hợp lệ rồi bấm Đăng ký", "Hiện thông báo kiểm tra email"]], tables: ["users"], ops: ["insert"], ui: ["Thông báo 'Kiểm tra hộp thư để xác minh'"] },
  { uc: "register", title: "Đăng ký bằng email đã tồn tại bị từ chối", type: "api", priority: "medium", status: "passed", steps: [["Gửi yêu cầu đăng ký với email đã có", "Trả lỗi 409"]], tables: ["users"], ops: ["select"], ui: ["Báo 'Email đã được dùng'"] },
  { uc: "login", title: "Đăng nhập đúng email và mật khẩu", type: "ui", priority: "high", status: "passed", steps: [["Nhập email, mật khẩu đúng", "Vào trang chủ"]], tables: ["users"], ops: ["select"], ui: ["Thấy tên khách ở góc phải"] },
  { uc: "login", title: "Khoá đăng nhập sau 5 lần sai mật khẩu", type: "security", priority: "high", status: "failed", steps: [["Nhập sai mật khẩu 5 lần", "Lần thứ 5 báo khoá 15 phút"], ["Nhập đúng mật khẩu ngay sau đó", "Vẫn bị từ chối"]], tables: ["users"], ops: ["select", "update"], ui: ["Thông báo thời gian mở khoá"] },
  { uc: "search", title: "Tìm sách theo tên tác giả", type: "integration", priority: "medium", status: "passed", steps: [["Nhập 'Nguyễn Nhật Ánh' vào ô tìm kiếm", "Danh sách chỉ có sách của tác giả này"]], tables: ["books"], ops: ["select"], ui: ["Có phân trang khi quá 20 kết quả"] },
  { uc: "cart", title: "Thêm cùng một sách hai lần tăng số lượng", type: "integration", priority: "medium", status: "not_executed", steps: [["Thêm sách A vào giỏ", "Giỏ có 1 cuốn A"], ["Thêm sách A lần nữa", "Giỏ có 2 cuốn A, không tạo dòng mới"]], tables: ["carts", "cart_items"], ops: ["insert", "update"], ui: ["Biểu tượng giỏ hiện 2"] },
  { uc: "cart", title: "Không thêm quá 10 cuốn một sách", type: "unit", priority: "low", status: "not_executed", steps: [["Đặt số lượng sách A là 11", "Báo vượt giới hạn, giữ 10"]], tables: ["cart_items"], ops: ["update"], ui: [] },
  { uc: "checkout", title: "Đặt hàng thành công trừ tồn kho", type: "integration", priority: "critical", status: "failed", steps: [["Có 2 sách trong giỏ, bấm Đặt hàng", "Hiện form giao hàng"], ["Nhập địa chỉ, chọn COD, xác nhận", "Hiện mã đơn hàng"]], tables: ["orders", "order_items", "books", "cart_items"], ops: ["insert", "update", "delete"], ui: ["Giỏ hàng trống sau khi đặt"] },
  { uc: "checkout", title: "Sách hết hàng khi đặt thì giữ nguyên giỏ", type: "api", priority: "high", status: "not_executed", steps: [["Đặt hàng khi một sách có stock = 0", "Trả lỗi kèm tên sách hết hàng"]], tables: ["books", "orders"], ops: ["select"], ui: ["Báo 'Sách X đã hết hàng'"] },
];

/** Ghi dữ liệu mẫu vào phiên bản vừa tạo. Trả số mục đã tạo. */
export async function seedDemoProject(projectId: string, versionId: string, userId: string) {
  const pid = new Types.ObjectId(projectId);
  const vid = new Types.ObjectId(versionId);
  const ucDocs = await Usecase.insertMany(
    UCS.map((u) => ({
      project_id: pid, version_id: vid, name: u.name, priority: u.priority, goal: u.goal,
      description: u.goal, actor: { name: u.actor }, context: { module: u.module },
      preconditions: u.preconditions ?? [], postconditions: u.postconditions ?? [], main_flow: u.main_flow,
      alternative_flows: u.alternative_flows ?? [], exceptions: u.exceptions ?? [], rules: u.rules ?? [],
      created_by: new Types.ObjectId(userId),
    })),
  );
  const idOf = new Map(UCS.map((u, i) => [u.key, String(ucDocs[i]._id)]));
  await Database.create({ project_id: pid, version_id: vid, name: "bookstore", description: "CSDL cửa hàng sách", tables: TABLES, relationships: RELATIONSHIPS, generated_by: new Types.ObjectId(userId) });
  const now = new Date();
  await Testcase.insertMany(
    TCS.map((t) => ({
      project_id: pid, version_id: vid, title: t.title, test_type: t.type, priority: t.priority, status: t.status,
      source_requirement_ids: [idOf.get(t.uc)], database_tables: t.tables, database_operations: t.ops,
      steps: t.steps.map(([action, expected], i) => ({ step_number: i + 1, action, expected_immediate_result: expected })),
      expected_results: { ui_level: t.ui, database_level: [] },
      ...(t.status !== "not_executed" ? { executed_at: now } : {}),
      created_by: new Types.ObjectId(userId),
    })),
  );
  return { usecases: UCS.length, testcases: TCS.length, tables: TABLES.length };
}
