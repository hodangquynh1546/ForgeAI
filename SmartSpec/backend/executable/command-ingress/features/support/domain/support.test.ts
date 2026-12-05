import { fold, searchHelp, tokens } from "./helpSearch";
import { HELP_ARTICLES } from "./helpArticles";
import { BOT_DAILY_LIMIT, resetBotQuota, takeBotQuota } from "./service";

describe("support: tìm hướng dẫn", () => {
  it("bỏ dấu tiếng Việt và từ phổ biến", () => {
    expect(fold("Đăng nhập")).toBe("dang nhap");
    expect(tokens("Làm sao để tạo dự án?")).toEqual(["tao", "du", "an"]);
  });

  it.each([
    ["Làm sao để tạo dự án mới?", "create-project"],
    ["tao du an", "create-project"],
    ["mời thành viên vào dự án thế nào", "sharing"],
    ["xuất file SQL ở đâu", "database"],
    ["quên mật khẩu", "login"],
    ["khôi phục use case bị sửa nhầm", "history"],
    ["đổi giao diện tối", "account-menu"],
    ["lấy lại dự án đã xoá", "trash"],
    ["sinh test case bằng AI", "testcases"],
    ["kéo thả file pdf", "input"],
  ])("%s → %s", (q, id) => {
    expect(searchHelp(q, 3)[0]?.article.id).toBe(id);
  });

  it("câu ngoài phạm vi không khớp bài nào", () => {
    expect(searchHelp("thời tiết hôm nay thế nào")).toEqual([]);
    expect(searchHelp("???")).toEqual([]);
  });

  it("mỗi bài có id riêng và trỏ tới một trang", () => {
    const ids = HELP_ARTICLES.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const a of HELP_ARTICLES) expect(Boolean(a.tab) !== Boolean(a.to)).toBe(true);
  });
});

describe("support: giới hạn bot theo ngày", () => {
  beforeEach(() => resetBotQuota());
  it("chặn sau BOT_DAILY_LIMIT câu, mỗi người riêng", () => {
    for (let i = 0; i < BOT_DAILY_LIMIT; i++) expect(takeBotQuota("u1").ok).toBe(true);
    expect(takeBotQuota("u1")).toEqual({ ok: false, left: 0 });
    expect(takeBotQuota("u2").ok).toBe(true);
  });
});
