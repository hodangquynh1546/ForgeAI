import { describe, expect, it } from "@jest/globals";
import { toMyTasks, toTaskDetail } from "./myTasks";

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

describe("toTaskDetail", () => {
  it("gom chi tiết, việc con, checklist, bình luận và quyền", () => {
    const d = toTaskDetail({
      issue: { id: "i1", key: "K-1", title: "Đăng nhập", type: "STORY", status: "TO_DO", priority: "HIGH", description: "mô tả", acceptanceCriteria: "AC",
        assignee: { id: "u1", fullName: "An" }, labels: ["web"], sprint: { name: "S2", status: "ACTIVE" },
        spec: { usecaseId: "L1", specVersion: "1.0", change: { fromVersion: "1.0", toVersion: "1.1", removed: false, diff: "+a" } } },
      children: [{ id: "c1", key: "K-2", title: "con", status: "DONE" }],
      checklist: [{ text: "x", done: true }],
      permissions: ["VIEW", "COMMENT"],
    }, [{ id: "m1", author: { id: "u2", fullName: "Bình" }, body: "ok", createdAt: "t1", updatedAt: "t2" }], "http://web", "p1");
    expect(d.webUrl).toBe("http://web/project/p1/work/issues/i1");
    expect(d.assignee?.name).toBe("An");
    expect(d.children[0].key).toBe("K-2");
    expect(d.spec).toEqual({ usecaseId: "L1", version: "1.0" });
    expect(d.requirementChange?.toVersion).toBe("1.1");
    expect(d.canEdit).toBe(false);
    expect(d.canComment).toBe(true);
    expect(d.comments[0]).toMatchObject({ body: "ok", edited: true });
  });
});
