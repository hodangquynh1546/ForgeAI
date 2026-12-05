import { describe, expect, it } from "@jest/globals";
import fs from "fs";
import path from "path";

/** Model mới có `project_id` phải được xoá cùng dự án (purge.ts), hoặc nằm trong danh sách cố ý giữ dưới đây. */
const KEPT = new Set([
  "project.ts", // chính dự án (xoá riêng)
  "api_usage.ts", // lịch sử chi phí AI cho báo cáo quản trị
  "ai_resource_group.ts", // nhóm hạn mức tham chiếu nhiều dự án
  "github_installation.ts", // lần cài GitHub App dùng chung cho nhiều dự án
  "support_message.ts", // tin nhắn hỗ trợ của người dùng; project_id chỉ là ngữ cảnh trang đang mở, không thuộc dự án
]);

describe("xoá vĩnh viễn dự án", () => {
  it("mọi model có project_id đều được xoá hoặc được ghi rõ lý do giữ", () => {
    const dir = path.resolve(__dirname, "../../../../../internal/model");
    const purge = fs.readFileSync(path.join(__dirname, "purge.ts"), "utf8");
    const missing = fs.readdirSync(dir)
      .filter((f) => f.endsWith(".ts") && !KEPT.has(f))
      .filter((f) => /\bproject_id\s*:/.test(fs.readFileSync(path.join(dir, f), "utf8")))
      .filter((f) => !purge.includes(`internal/model/${f.replace(/\.ts$/, "")}"`));
    expect(missing).toEqual([]);
  });
});
