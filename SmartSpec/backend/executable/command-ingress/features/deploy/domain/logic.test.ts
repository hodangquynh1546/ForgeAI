import { describe, expect, it } from "@jest/globals";
import {
  cleanError, deploymentIdFromRun, errorBugDescription, fingerprint, nextVersion, normalizeMessage, parseSemver, releaseNotes, statusFromRun,
  topFrame, workflowTemplate,
} from "./logic";

describe("phiên bản", () => {
  it("đọc semver, có/không tiền tố v và patch", () => {
    expect(parseSemver("v1.2.3")).toEqual([1, 2, 3]);
    expect(parseSemver("2.0")).toEqual([2, 0, 0]);
    expect(parseSemver("abc")).toBeNull();
  });
  it("bản kế tiếp tăng minor theo bản lớn nhất (không theo thứ tự tạo)", () => {
    expect(nextVersion([])).toBe("0.1.0");
    expect(nextVersion(["0.9.0", "0.10.0", "0.2.0"])).toBe("0.11.0");
    expect(nextVersion(["1.4.2"], "patch")).toBe("1.4.3");
    expect(nextVersion(["1.4.2"], "major")).toBe("2.0.0");
  });
});

describe("ghi chú phát hành", () => {
  const issues = [
    { id: "3", key: "SHOP-10", title: "Sửa tính tổng", type: "BUG", usecaseId: "L2" },
    { id: "1", key: "SHOP-2", title: "Đăng nhập", type: "USER_STORY", usecaseId: "L1" },
    { id: "2", key: "SHOP-9", title: "Nâng cấp thư viện", type: "TASK", usecaseId: null },
    { id: "4", key: "SHOP-3", title: "Form đăng nhập", type: "SUBTASK", usecaseId: "L1" },
  ];
  const notes = releaseNotes({ version: "0.2.0", sprintName: "Sprint 2", specVersion: "1.3", issues, usecaseNames: { L1: "Đăng nhập", L2: "Thanh toán" } });
  it("nhóm theo loại, sắp theo mã, bỏ việc con", () => {
    expect(notes).toContain("# Phiên bản 0.2.0");
    expect(notes).toContain("Sprint: Sprint 2 · Đặc tả: phiên bản 1.3 · 3 việc đã xong");
    expect(notes.indexOf("## Tính năng mới")).toBeLessThan(notes.indexOf("## Sửa lỗi"));
    expect(notes).toContain("- **SHOP-10** Sửa tính tổng");
    expect(notes).not.toContain("Form đăng nhập");
    expect(notes).toMatch(/## Use case đáp ứng\n\n- Đăng nhập\n- Thanh toán/);
  });
  it("tất định và có câu cho sprint trống", () => {
    expect(releaseNotes({ version: "0.2.0", sprintName: "Sprint 2", specVersion: "1.3", issues: [...issues].reverse(), usecaseNames: { L1: "Đăng nhập", L2: "Thanh toán" } })).toBe(notes);
    expect(releaseNotes({ version: "1.0.0", issues: [] })).toContain("Chưa có việc nào hoàn thành");
  });
});

describe("lỗi từ bản deploy", () => {
  it("bỏ lỗi không có message, cắt trường quá dài", () => {
    expect(cleanError({})).toBeNull();
    expect(cleanError({ message: "  " })).toBeNull();
    const e = cleanError({ message: "x".repeat(5000), stack: 12 })!;
    expect(e.message.length).toBe(1000);
    expect(e.stack).toBe("12");
  });
  it("lỗi chỉ khác số/id/chuỗi/URL/vị trí trong bundle thì chung một nhóm", () => {
    expect(normalizeMessage(`Cannot read 'name' of undefined at item 42 (id 9f8e7d6c5b4a)`)).toBe("cannot read <str> of undefined at item <n> (id <id>)");
    const a = { message: "Order 17 not found", type: "Error", stack: "Error: Order 17 not found\n    at load (https://app.example.com/assets/index-3fa9c1d2.js:1:2345)" };
    const b = { message: "Order 902 not found", type: "Error", stack: "Error: Order 902 not found\n    at load (https://app.example.com/assets/index-77bd02e1.js:1:9999)" };
    expect(topFrame(a.stack)).toBe(topFrame(b.stack));
    expect(fingerprint(a)).toBe(fingerprint(b));
    expect(fingerprint(a)).not.toBe(fingerprint({ ...a, message: "Payment declined" }));
  });
  it("mô tả Bug có lỗi, số lần, môi trường, stack", () => {
    const d = errorBugDescription({ message: "boom", type: "TypeError", stack: "TypeError: boom\n at x", environment: "staging", release: "0.2.0", count: 3, first_seen: new Date(0), last_seen: new Date(0), samples: [{ url: "https://a/x" }, { url: "https://a/x" }] });
    expect(d).toContain("`TypeError: boom`");
    expect(d).toContain("Số lần: 3");
    expect(d).toContain("Môi trường: staging");
    expect(d).toContain("Trang: https://a/x");
    expect(d).toContain("```\nTypeError: boom");
  });
});

describe("deploy qua GitHub Actions", () => {
  it("đọc id lượt deploy từ tiêu đề lần chạy", () => {
    expect(deploymentIdFromRun({ display_title: "forgeai-deploy 665000000000000000000ABC" })).toBe("665000000000000000000abc");
    expect(deploymentIdFromRun({ display_title: "CI" })).toBeNull();
    expect(deploymentIdFromRun(null)).toBeNull();
  });
  it("trạng thái theo action/status/conclusion", () => {
    expect(statusFromRun("requested", { status: "queued" })).toBe("QUEUED");
    expect(statusFromRun("in_progress", { status: "in_progress" })).toBe("IN_PROGRESS");
    expect(statusFromRun("completed", { status: "completed", conclusion: "success" })).toBe("SUCCESS");
    expect(statusFromRun("completed", { status: "completed", conclusion: "cancelled" })).toBe("CANCELLED");
    expect(statusFromRun("completed", { status: "completed", conclusion: "failure" })).toBe("FAILURE");
  });
  it("workflow mẫu: workflow_dispatch với đủ input, run-name mang id, báo về đúng Lõi", () => {
    const y = workflowTemplate("https://forge.example.com/");
    for (const s of ["workflow_dispatch", "deployment_id", "run-name: forgeai-deploy ${{ inputs.deployment_id }}", "https://forge.example.com/api/deploy/ingest/deployments/", "secrets.FORGEAI_KEY"]) {
      expect(y).toContain(s);
    }
  });
});
