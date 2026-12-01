import { test } from "node:test";
import assert from "node:assert/strict";
import { childNodes, nextStatuses, rootNodes, taskDescription, taskTooltip } from "../myTasks";
import type { MyTask } from "../core";

const t = (over: Partial<MyTask> = {}): MyTask => ({
  id: "i1", key: "ECOM-1", title: "Đăng nhập", type: "TASK", status: "IN_PROGRESS", priority: "HIGH", dueDate: null,
  storyPoints: 3, blocked: false, sprint: "Sprint 1", requirementChanged: false, webUrl: "http://web/x", ...over,
});

test("dòng phụ: trạng thái, ưu tiên cao, điểm, hạn (quá hạn), chặn, yêu cầu đổi", () => {
  const today = new Date("2026-12-10T00:00:00Z");
  assert.equal(taskDescription(t(), today), "Đang làm · Cao · 3 điểm");
  assert.equal(taskDescription(t({ priority: "LOW", storyPoints: null, dueDate: "2026-12-05", blocked: true, requirementChanged: true }), today),
    "Đang làm · quá hạn 05/12/2026 · bị chặn · yêu cầu đổi");
  assert.equal(taskDescription(t({ status: "TO_DO", priority: "MEDIUM", storyPoints: null, dueDate: "2026-12-20" }), today), "Cần làm · hạn 20/12/2026");
});

test("tooltip nhắc mở web khi yêu cầu đổi", () => {
  assert.match(taskTooltip(t({ requirementChanged: true })), /giữ\/làm lại/);
  assert.match(taskTooltip(t({ sprint: null })), /Chưa vào sprint/);
});

test("cây: chưa đăng nhập, lỗi, đang tải, rỗng, có dự án", () => {
  assert.equal(rootNodes({ signedIn: false, error: null, projects: null })[0].kind, "message");
  const err = rootNodes({ signedIn: true, error: "HTTP 502", projects: null })[0];
  assert.ok(err.kind === "message" && err.text.includes("HTTP 502") && err.command === "forgeai.myTasks.refresh");
  assert.ok(rootNodes({ signedIn: true, error: null, projects: [] })[0].kind === "message");
  const project = { projectId: "p", projectName: "Dự án", projectKey: "ECOM", tasks: [t(), t({ id: "i2", key: "ECOM-2" })] };
  const roots = rootNodes({ signedIn: true, error: null, projects: [project] });
  assert.equal(roots.length, 1);
  const kids = childNodes(roots[0]);
  assert.deepEqual(kids.map((k) => (k.kind === "task" ? k.task.key : "")), ["ECOM-1", "ECOM-2"]);
  assert.deepEqual(childNodes(kids[0]), []);
});

test("trạng thái có thể chuyển tới không gồm trạng thái hiện tại", () => {
  assert.deepEqual(nextStatuses("TO_DO"), ["IN_PROGRESS", "CODE_REVIEW", "TESTING", "DONE"]);
});
