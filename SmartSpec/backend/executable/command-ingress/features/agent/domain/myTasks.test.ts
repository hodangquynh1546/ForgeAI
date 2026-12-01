import { describe, expect, it } from "@jest/globals";
import { toMyTasks } from "./myTasks";

const issue = (over: any) => ({ id: "i", key: "K-1", title: "t", type: "TASK", status: "TO_DO", priority: "MEDIUM", ...over });

describe("toMyTasks", () => {
  it("bỏ việc đã xong và Epic, sắp xếp: đang làm trước, rồi độ ưu tiên, hạn, mã", () => {
    const rows = toMyTasks([
      issue({ id: "a", key: "K-3", status: "TO_DO", priority: "LOW" }),
      issue({ id: "b", key: "K-2", status: "DONE" }),
      issue({ id: "c", key: "K-1", type: "EPIC" }),
      issue({ id: "d", key: "K-10", status: "TO_DO", priority: "HIGH", dueDate: "2026-12-20" }),
      issue({ id: "e", key: "K-9", status: "TO_DO", priority: "HIGH", dueDate: "2026-12-05" }),
      issue({ id: "f", key: "K-4", status: "IN_PROGRESS", priority: "LOW" }),
    ], "http://web", "p1");
    expect(rows.map((r) => r.id)).toEqual(["f", "e", "d", "a"]);
    expect(rows[0].webUrl).toBe("http://web/project/p1/work/issues/f");
  });

  it("ghi sprint đang mở và cờ yêu cầu đổi", () => {
    const [r] = toMyTasks([issue({ sprint: { name: "S1", status: "ACTIVE" }, spec: { change: { toVersion: "1.2" } } })], "w", "p");
    expect(r.sprint).toBe("S1");
    expect(r.requirementChanged).toBe(true);
    const [done] = toMyTasks([issue({ sprint: { name: "S0", status: "COMPLETED" } })], "w", "p");
    expect(done.sprint).toBeNull();
  });
});
