/**
 * Dịch thông báo lỗi kiểm tra bảng/cột/khoá sang tiếng Việt ở bước trả về cho người dùng.
 *
 * Các service ném lỗi bằng câu tiếng Anh và controller phân loại mã HTTP bằng cách dò chữ trong câu
 * (`includes('not found')`, `'primary key'`…), nên câu gốc giữ nguyên; chỉ câu gửi ra ngoài được dịch.
 * Câu không khớp mẫu nào thì trả nguyên văn.
 */
const RULES: Array<[RegExp, (...m: string[]) => string]> = [
  [/^Database not found.*$/, () => "Không tìm thấy thiết kế cơ sở dữ liệu"],
  [/^Version not found$/, () => "Không tìm thấy phiên bản"],
  [/^Table not found( in database)?$/, () => "Không tìm thấy bảng"],
  [/^Table '(.+)' already exists in database$/, (_, t) => `Bảng "${t}" đã tồn tại`],
  [/^Table '(.+)' must have at least one primary key$/, (_, t) => `Bảng "${t}" cần ít nhất một khoá chính`],
  [/^Table (.+) has no primary key$/, (_, t) => `Bảng "${t}" chưa có khoá chính`],
  [/^Composite primary key must have unique primary_key_order values$/, () => "Thứ tự các cột trong khoá chính phức hợp không được trùng nhau"],
  [/^Duplicate primary_key_order values in composite key$/, () => "Thứ tự các cột trong khoá chính phức hợp không được trùng nhau"],
  [/^Referenced table '(.+)' does not exist$/, (_, t) => `Bảng được tham chiếu "${t}" không tồn tại`],
  [/^Referenced table '(.+)' has no primary key$/, (_, t) => `Bảng được tham chiếu "${t}" chưa có khoá chính`],
  [/^Circular reference detected: Table '(.+)' cannot reference itself$/, (_, t) => `Bảng "${t}" không thể tự tham chiếu chính nó`],
  [/^Invalid table name: '(.*)'.*$/, (_, t) => `Tên bảng "${t}" không hợp lệ: phải bắt đầu bằng chữ cái hoặc dấu gạch dưới, chỉ gồm chữ, số và dấu gạch dưới`],
  [/^Table name '(.+)' is a SQL reserved word.*$/, (_, t) => `Tên bảng "${t}" trùng từ khoá SQL, hãy đặt tên khác`],
  [/^Table name '(.+)' exceeds 64 character limit$/, (_, t) => `Tên bảng "${t}" dài quá 64 ký tự`],
  [/^Duplicate column names found: (.+)$/, (_, c) => `Trùng tên cột: ${c}`],
  [/^Duplicate column names in composite key: (.+)$/, (_, c) => `Khoá phức hợp có cột trùng: ${c}`],
  [/^Table must have at least one column$/, () => "Bảng cần ít nhất một cột"],
  [/^Table must have at least one primary key column$/, () => "Bảng cần ít nhất một cột khoá chính"],
  [/^Primary key cannot be nullable$/, () => "Cột khoá chính không được để trống (NULL)"],
  [/^Primary key column '(.+)' cannot be nullable$/, (_, c) => `Cột khoá chính "${c}" không được để trống (NULL)`],
  [/^Column '(.+)' cannot be nullable for primary key$/, (_, c) => `Cột "${c}" làm khoá chính nên không được để trống (NULL)`],
  [/^Column '(.+)' not found in table '(.+)'$/, (_, c, t) => `Không có cột "${c}" trong bảng "${t}"`],
  [/^Column name '(.+)' exceeds 64 character limit$/, (_, c) => `Tên cột "${c}" dài quá 64 ký tự`],
  [/^Column name '(.+)' is a SQL reserved word.*$/, (_, c) => `Tên cột "${c}" trùng từ khoá SQL, hãy đặt tên khác`],
  [/^Column '(.+)' cannot have both DEFAULT and AUTO_INCREMENT$/, (_, c) => `Cột "${c}" không thể vừa có giá trị mặc định vừa tự tăng`],
  [/^Invalid DEFAULT value '(.*)' for numeric column '(.+)'$/, (_, v, c) => `Giá trị mặc định "${v}" không hợp lệ cho cột số "${c}"`],
  [/^Invalid DEFAULT value '(.*)' for boolean column '(.+)'$/, (_, v, c) => `Giá trị mặc định "${v}" không hợp lệ cho cột đúng/sai "${c}"`],
  [/^Foreign key column '(.+)' must reference a table$/, (_, c) => `Cột khoá ngoại "${c}" phải tham chiếu tới một bảng`],
  [/^Data type '(.+)' cannot have length specification$/, (_, t) => `Kiểu dữ liệu ${t} không có độ dài`],
  [/^Invalid length (.+) for integer type '(.+)'$/, (_, l, t) => `Độ dài ${l} không hợp lệ cho kiểu số nguyên ${t}`],
  [/^Invalid length (.+) for string type '(.+)'$/, (_, l, t) => `Độ dài ${l} không hợp lệ cho kiểu chuỗi ${t}`],
  [/^DECIMAL requires format 'precision,scale'$/, () => "Kiểu DECIMAL cần độ dài dạng 'độ chính xác,số chữ số thập phân' (ví dụ 10,2)"],
  [/^Invalid DECIMAL specification: (.+)$/, (_, v) => `Độ dài DECIMAL "${v}" không hợp lệ`],
  [/^Composite key requires at least 2 columns$/, () => "Khoá phức hợp cần ít nhất 2 cột"],
  [/^Failed to create composite key$/, () => "Không tạo được khoá phức hợp"],
  [/^Failed to convert to single key$/, () => "Không chuyển được về khoá đơn"],
  [/^Auto bump failed$/, () => "Không tạo được phiên bản mới để lưu thay đổi"],
];

export function viDbMessage(message: unknown): string {
  const text = String(message ?? "");
  for (const [re, fn] of RULES) {
    const m = text.match(re);
    if (m) return fn(...m);
  }
  return text;
}
