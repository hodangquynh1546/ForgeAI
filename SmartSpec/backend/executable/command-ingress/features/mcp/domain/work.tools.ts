/**
 * Công cụ MCP cho phân hệ Công việc (sprint, công việc/story/bug, thành viên): Claude gọi Lõi bằng token `ssp_`, Lõi gọi module
 * Công việc thay người dùng (`POST /api/work/projects/:projectId/call`, xem `work/domain/workProxy.ts`). Quyền y như trên
 * web: người xem không tạo/sửa được; luật AI của Admin (tắt AI, phạm vi dự án) và dự án trong thùng rác chặn ở Lõi.
 * Mọi công cụ nhận `projectId` của SmartSpec (lấy từ smartspec_list_projects), công việc theo mã (ví dụ "SHOP-12") hoặc id.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { SmartSpecClient } from "./smartspec.tools";

const ok = (text: string) => ({ content: [{ type: "text" as const, text }] });
const fail = (e: unknown) => ({ isError: true, content: [{ type: "text" as const, text: String((e as Error).message ?? e) }] });
const json = (v: unknown) => ok("```json\n" + JSON.stringify(v, null, 2) + "\n```");

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISSUE_TYPES = ["EPIC", "FEATURE", "USER_STORY", "TASK", "SUB_TASK", "BUG", "SPIKE"] as const;
const STATUSES = ["TO_DO", "IN_PROGRESS", "CODE_REVIEW", "TESTING", "DONE"] as const;
const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày dạng YYYY-MM-DD");

/** Dòng gọn cho Claude đọc (bỏ trường nội bộ). Hàm thuần (có test). */
export function issueRow(i: any) {
  return {
    id: i.id, key: i.key, type: i.type, title: i.title, status: i.status, priority: i.priority,
    assignee: i.assignee?.fullName ?? null, storyPoints: i.storyPoints ?? null, dueDate: i.dueDate ?? null,
    parent: i.parent?.key ?? null, epic: i.epic?.key ?? null, sprint: i.sprint ? `${i.sprint.name} (${i.sprint.status})` : null,
    blocked: i.blocked || undefined, usecaseId: i.spec?.usecaseId ?? undefined, requirementChanged: i.spec?.change ? true : undefined,
  };
}

export function sprintRow(s: any) {
  return {
    id: s.id, name: s.name, status: s.status, goal: s.goal ?? null, startDate: s.startDate, endDate: s.endDate,
    capacityPoints: s.capacityPoints ?? null, issues: s.issueCount, points: s.scopePoints, doneIssues: s.doneIssueCount, donePoints: s.donePoints,
  };
}

export const WORK_GUIDE = `# Phân hệ Công việc (sprint, task) qua MCP

**Quy trình đề xuất sau khi có use case:** smartspec_work_overview (thành viên, sprint) → smartspec_create_stories_from_usecases (mỗi use case chưa có task → 1 USER_STORY) hoặc smartspec_create_tasks (tự chia story/task/sub-task, gắn usecaseId) → smartspec_create_sprint (kèm danh sách mã task) → smartspec_sprint_action start khi người dùng đồng ý.
- Loại: EPIC > FEATURE > USER_STORY/TASK/BUG/SPIKE > SUB_TASK (cha phải đúng cấp). Độ ưu tiên LOW|MEDIUM|HIGH|CRITICAL. Trạng thái TO_DO → IN_PROGRESS → CODE_REVIEW → TESTING → DONE.
- Người làm theo email (phải là thành viên dự án). Ngày dạng YYYY-MM-DD.
- Thường mỗi use case đã tự có một USER_STORY ở mục Công việc vài giây sau khi ghi (smartspec_list_tasks để xem; task có usecaseId). Nếu smartspec_create_stories_from_usecases báo BRIDGE_MODE thì cứ dùng các story đó.
- Chỉ bắt đầu/kết thúc/huỷ sprint, xoá task khi người dùng yêu cầu rõ ràng.`;

const taskInput = z.object({
  ref: z.string().optional().describe("Tên tạm để task khác trong cùng lô trỏ làm cha"),
  type: z.enum(ISSUE_TYPES),
  title: z.string().min(1).max(255),
  description: z.string().max(10000).optional(),
  priority: z.enum(PRIORITIES).optional(),
  parent: z.string().optional().describe("Cha: ref trong lô này, hoặc mã (SHOP-3) / id task có sẵn"),
  assignee: z.string().optional().describe("Email thành viên"),
  storyPoints: z.number().int().min(0).max(100).optional(),
  startDate: date.optional(),
  dueDate: date.optional(),
  acceptanceCriteria: z.string().max(10000).optional(),
  labels: z.array(z.string().max(30)).max(10).optional(),
  usecaseId: z.string().optional().describe("Id use case (từ smartspec_get_spec) để nối task với đặc tả"),
});

/** Đăng ký công cụ Công việc lên server MCP. */
export function registerWorkTools(server: McpServer, client: SmartSpecClient): void {
  const run = (fn: () => Promise<any>) => fn().then((v) => (typeof v === "string" ? ok(v) : json(v)), fail);
  const enc = encodeURIComponent;

  const workIds = new Map<string, string>();
  async function workProjectId(projectId: string): Promise<string> {
    if (workIds.has(projectId)) return workIds.get(projectId)!;
    const rows: any[] = await client.call("GET", "/api/work/projects");
    const row = (rows ?? []).find((r) => r.projectId === projectId);
    if (!row) throw new Error("Không tìm thấy dự án (hoặc bạn không phải thành viên). Dùng smartspec_list_projects để lấy projectId.");
    if (!row.workProjectId) throw new Error("Dự án chưa có phần Công việc (chưa đồng bộ). Mở tab Công việc trên web một lần hoặc chờ vài giây rồi thử lại.");
    workIds.set(projectId, row.workProjectId);
    return row.workProjectId;
  }
  const work = (projectId: string, method: string, path: string, body?: unknown) =>
    client.call("POST", `/api/work/projects/${enc(projectId)}/call`, { method, path, body });

  async function members(projectId: string): Promise<any[]> {
    return (await work(projectId, "GET", `/api/projects/${await workProjectId(projectId)}/members`)) ?? [];
  }
  async function memberId(projectId: string, email: string, cache?: any[]): Promise<string> {
    const list = cache ?? (await members(projectId));
    const m = list.find((x) => String(x.email).toLowerCase() === email.trim().toLowerCase());
    if (!m) throw new Error(`"${email}" không phải thành viên phần Công việc của dự án. Thành viên: ${list.map((x) => x.email).join(", ")}`);
    return m.userId;
  }
  /** Mã (SHOP-12) hoặc id → id task. */
  async function issueId(projectId: string, ref: string): Promise<string> {
    const r = ref.trim();
    if (UUID_RE.test(r)) return r;
    const page = await work(projectId, "GET", `/api/projects/${await workProjectId(projectId)}/issues?q=${enc(r)}&size=50`);
    const hit = (page?.items ?? []).find((i: any) => String(i.key).toLowerCase() === r.toLowerCase());
    if (!hit) throw new Error(`Không tìm thấy task "${r}" trong dự án`);
    return hit.id;
  }
  /** Id hoặc tên sprint → id. */
  async function sprintId(projectId: string, ref: string): Promise<string> {
    const r = ref.trim();
    if (UUID_RE.test(r)) return r;
    const list: any[] = (await work(projectId, "GET", `/api/projects/${await workProjectId(projectId)}/sprints`)) ?? [];
    const hit = list.find((s) => String(s.name).toLowerCase() === r.toLowerCase());
    if (!hit) throw new Error(`Không tìm thấy sprint "${r}". Có: ${list.map((s) => s.name).join(", ") || "(chưa có sprint)"}`);
    return hit.id;
  }

  server.tool("smartspec_work_guide", "Cách dùng phân hệ Công việc (sprint, task) qua MCP và quy trình đề xuất. Đọc trước khi tạo task/sprint.", {}, async () => ok(WORK_GUIDE));

  server.tool("smartspec_work_overview", "Tổng quan phần Công việc của dự án: thành viên (email, vai trò), các sprint, thống kê task.", {
    projectId: z.string(),
  }, ({ projectId }) => run(async () => {
    const wp = await workProjectId(projectId);
    const [mem, sprints, stats] = await Promise.all([
      members(projectId),
      work(projectId, "GET", `/api/projects/${wp}/sprints`),
      work(projectId, "GET", `/api/projects/${wp}/stats`).catch(() => null),
    ]);
    return {
      members: mem.map((m: any) => ({ email: m.email, name: m.fullName, roles: m.roles ?? [m.role] })),
      sprints: (sprints ?? []).map(sprintRow),
      stats,
    };
  }));

  server.tool("smartspec_list_tasks", "Liệt kê task của dự án (lọc theo trạng thái, loại, sprint, người làm, từ khoá/mã, chưa vào sprint).", {
    projectId: z.string(),
    status: z.array(z.enum(STATUSES)).optional(),
    type: z.array(z.enum(ISSUE_TYPES)).optional(),
    sprint: z.string().optional().describe("Tên hoặc id sprint"),
    assignee: z.string().optional().describe("Email người làm"),
    unplanned: z.boolean().optional().describe("Chỉ task chưa vào sprint nào"),
    q: z.string().optional().describe("Từ khoá trong tiêu đề hoặc mã task"),
  }, (a) => run(async () => {
    const wp = await workProjectId(a.projectId);
    const qs = new URLSearchParams({ size: "200", sort: "rank" });
    for (const s of a.status ?? []) qs.append("status", s);
    for (const t of a.type ?? []) qs.append("type", t);
    if (a.sprint) qs.set("sprintId", await sprintId(a.projectId, a.sprint));
    if (a.assignee) qs.set("assigneeId", await memberId(a.projectId, a.assignee));
    if (a.unplanned) qs.set("unplanned", "true");
    if (a.q) qs.set("q", a.q);
    const page = await work(a.projectId, "GET", `/api/projects/${wp}/issues?${qs}`);
    return { total: page?.totalElements ?? page?.total ?? (page?.items ?? []).length, tasks: (page?.items ?? []).map(issueRow) };
  }));

  server.tool("smartspec_get_task", "Chi tiết một task: mô tả, tiêu chí chấp nhận, việc con, checklist, use case gắn kèm.", {
    projectId: z.string(), task: z.string().describe("Mã (SHOP-12) hoặc id"),
  }, (a) => run(async () => {
    const d = await work(a.projectId, "GET", `/api/issues/${await issueId(a.projectId, a.task)}`);
    return { ...issueRow(d.issue), description: d.issue?.description, acceptanceCriteria: d.issue?.acceptanceCriteria, children: (d.children ?? []).map(issueRow), checklist: d.checklist };
  }));

  server.tool("smartspec_create_stories_from_usecases", "Tạo USER_STORY cho mọi use case (phiên bản đặc tả mới nhất) chưa có task. Không cần AI, an toàn khi chạy lại.", {
    projectId: z.string(), usecaseIds: z.array(z.string()).optional().describe("Chỉ những use case này (id lineage)"),
  }, (a) => run(() => client.call("POST", `/api/work/projects/${enc(a.projectId)}/usecase-stories`, a.usecaseIds?.length ? { usecaseIds: a.usecaseIds } : {})));

  server.tool("smartspec_create_tasks", "Tạo nhiều task (epic, story, task, sub-task, bug…) theo thứ tự; task sau có thể trỏ cha là `ref` của task trước. Xem smartspec_work_guide.", {
    projectId: z.string(), tasks: z.array(taskInput).min(1).max(100),
  }, (a) => run(async () => {
    const wp = await workProjectId(a.projectId);
    const mem = a.tasks.some((t) => t.assignee) ? await members(a.projectId) : [];
    const refs = new Map<string, { id: string; key: string }>();
    const created: any[] = [];
    const failed: any[] = [];
    for (const t of a.tasks) {
      try {
        const parentId = t.parent ? (refs.get(t.parent)?.id ?? (await issueId(a.projectId, t.parent))) : undefined;
        const body = {
          type: t.type, title: t.title, description: t.description, priority: t.priority ?? "MEDIUM", parentId,
          assigneeId: t.assignee ? await memberId(a.projectId, t.assignee, mem) : undefined,
          storyPoints: t.storyPoints, startDate: t.startDate, dueDate: t.dueDate, acceptanceCriteria: t.acceptanceCriteria,
          labels: t.labels, usecaseId: t.usecaseId,
        };
        const i = await work(a.projectId, "POST", `/api/projects/${wp}/issues`, body);
        if (t.ref) refs.set(t.ref, { id: i.id, key: i.key });
        created.push({ ref: t.ref, key: i.key, id: i.id, type: i.type, title: i.title });
      } catch (e) {
        failed.push({ ref: t.ref, title: t.title, error: String((e as Error).message ?? e) });
      }
    }
    return { created, failed };
  }));

  server.tool("smartspec_update_task", "Sửa một task: trạng thái, người làm, chặn/bỏ chặn, tiêu đề, mô tả, độ ưu tiên, điểm, hạn, tiêu chí chấp nhận.", {
    projectId: z.string(), task: z.string().describe("Mã (SHOP-12) hoặc id"),
    status: z.enum(STATUSES).optional(),
    assignee: z.string().nullable().optional().describe("Email; null = bỏ người làm"),
    blocked: z.boolean().optional(), blockedReason: z.string().max(500).optional(),
    title: z.string().max(255).optional(), description: z.string().max(10000).optional(), priority: z.enum(PRIORITIES).optional(),
    storyPoints: z.number().int().min(0).max(100).nullable().optional(), dueDate: date.nullable().optional(),
    acceptanceCriteria: z.string().max(10000).optional(), labels: z.array(z.string().max(30)).max(10).optional(),
  }, (a) => run(async () => {
    const id = await issueId(a.projectId, a.task);
    const done: string[] = [];
    const fields = ["title", "description", "priority", "storyPoints", "dueDate", "acceptanceCriteria", "labels"] as const;
    if (fields.some((f) => a[f] !== undefined)) {
      const cur = (await work(a.projectId, "GET", `/api/issues/${id}`)).issue;
      const pick = <T>(v: T | undefined, old: T) => (v === undefined ? old : v);
      await work(a.projectId, "PUT", `/api/issues/${id}`, {
        type: cur.type, title: pick(a.title, cur.title), description: pick(a.description, cur.description), priority: pick(a.priority, cur.priority),
        refinement: cur.refinement, parentId: cur.parent?.id ?? null, startDate: cur.startDate, dueDate: pick(a.dueDate, cur.dueDate),
        storyPoints: pick(a.storyPoints, cur.storyPoints), originalEstimateMinutes: cur.originalEstimateMinutes, remainingEstimateMinutes: cur.remainingEstimateMinutes,
        acceptanceCriteria: pick(a.acceptanceCriteria, cur.acceptanceCriteria), labels: pick(a.labels, cur.labels),
      });
      done.push("nội dung");
    }
    if (a.assignee !== undefined) {
      await work(a.projectId, "PUT", `/api/issues/${id}/assignee`, { assigneeId: a.assignee ? await memberId(a.projectId, a.assignee) : null });
      done.push("người làm");
    }
    if (a.blocked !== undefined) {
      await work(a.projectId, "PUT", `/api/issues/${id}/blocked`, { blocked: a.blocked, reason: a.blockedReason ?? "" });
      done.push(a.blocked ? "chặn" : "bỏ chặn");
    }
    if (a.status) {
      await work(a.projectId, "PUT", `/api/issues/${id}/status`, { status: a.status });
      done.push(`trạng thái → ${a.status}`);
    }
    if (!done.length) return "Không có gì để sửa";
    const d = await work(a.projectId, "GET", `/api/issues/${id}`);
    return { updated: done, task: issueRow(d.issue) };
  }));

  server.tool("smartspec_comment_task", "Thêm bình luận vào task (ví dụ ghi chú tiến độ, câu hỏi cho người làm).", {
    projectId: z.string(), task: z.string(), body: z.string().min(1).max(5000),
  }, (a) => run(async () => {
    await work(a.projectId, "POST", `/api/issues/${await issueId(a.projectId, a.task)}/comments`, { body: a.body });
    return "Đã bình luận";
  }));

  server.tool("smartspec_delete_task", "Xoá một task (và việc con). CHỈ dùng khi người dùng yêu cầu rõ ràng.", {
    projectId: z.string(), task: z.string(),
  }, (a) => run(async () => {
    await work(a.projectId, "DELETE", `/api/issues/${await issueId(a.projectId, a.task)}`);
    return "Đã xoá task";
  }));

  server.tool("smartspec_create_sprint", "Tạo sprint (chưa bắt đầu) và đưa task vào. Bắt đầu bằng smartspec_sprint_action khi người dùng đồng ý.", {
    projectId: z.string(), name: z.string().min(1).max(100), goal: z.string().max(1000).optional(),
    startDate: date, endDate: date, capacityPoints: z.number().int().min(0).max(10000).optional(),
    facilitator: z.string().optional().describe("Email người điều phối"),
    tasks: z.array(z.string()).max(200).optional().describe("Mã hoặc id task đưa vào sprint"),
    includeChildren: z.boolean().optional().describe("Đưa cả việc con (mặc định có)"),
  }, (a) => run(async () => {
    const wp = await workProjectId(a.projectId);
    const s = await work(a.projectId, "POST", `/api/projects/${wp}/sprints`, {
      name: a.name, goal: a.goal, startDate: a.startDate, endDate: a.endDate, capacityPoints: a.capacityPoints,
      facilitatorId: a.facilitator ? await memberId(a.projectId, a.facilitator) : undefined,
    });
    let added = 0;
    if (a.tasks?.length) {
      const ids = await Promise.all(a.tasks.map((t) => issueId(a.projectId, t)));
      await work(a.projectId, "POST", `/api/sprints/${s.id}/issues`, { issueIds: ids, includeChildren: a.includeChildren !== false });
      added = ids.length;
    }
    const d = await work(a.projectId, "GET", `/api/sprints/${s.id}`);
    return { sprint: sprintRow(d.sprint ?? s), tasksAdded: added };
  }));

  server.tool("smartspec_sprint_action", "Thao tác với sprint: add_tasks, remove_task, update (tên/mục tiêu/ngày/năng lực), start, complete, cancel, view. start/complete/cancel CHỈ khi người dùng yêu cầu rõ ràng.", {
    projectId: z.string(), sprint: z.string().describe("Tên hoặc id sprint"),
    action: z.enum(["view", "add_tasks", "remove_task", "update", "start", "complete", "cancel"]),
    tasks: z.array(z.string()).max(200).optional().describe("add_tasks: mã/id task; remove_task: một mã/id"),
    name: z.string().max(100).optional(), goal: z.string().max(1000).optional(), startDate: date.optional(), endDate: date.optional(),
    capacityPoints: z.number().int().min(0).max(10000).optional(),
    goalOutcome: z.enum(["ACHIEVED", "PARTIALLY_ACHIEVED", "NOT_ACHIEVED"]).optional().describe("complete: mục tiêu đạt chưa"),
    goalNote: z.string().max(1000).optional(),
    unfinishedTo: z.enum(["BACKLOG", "NEXT_SPRINT"]).optional().describe("complete: việc chưa xong đi đâu (mặc định BACKLOG)"),
    nextSprint: z.string().optional().describe("complete + NEXT_SPRINT: tên/id sprint nhận việc chưa xong"),
  }, (a) => run(async () => {
    const id = await sprintId(a.projectId, a.sprint);
    switch (a.action) {
      case "add_tasks": {
        if (!a.tasks?.length) throw new Error("Cần tasks");
        const ids = await Promise.all(a.tasks.map((t) => issueId(a.projectId, t)));
        await work(a.projectId, "POST", `/api/sprints/${id}/issues`, { issueIds: ids, includeChildren: true });
        break;
      }
      case "remove_task": {
        if (!a.tasks?.length) throw new Error("Cần tasks (một mã)");
        for (const t of a.tasks) await work(a.projectId, "DELETE", `/api/sprints/${id}/issues/${await issueId(a.projectId, t)}`);
        break;
      }
      case "update": {
        const cur = (await work(a.projectId, "GET", `/api/sprints/${id}`)).sprint;
        await work(a.projectId, "PUT", `/api/sprints/${id}`, {
          name: a.name ?? cur.name, goal: a.goal ?? cur.goal, startDate: a.startDate ?? cur.startDate, endDate: a.endDate ?? cur.endDate,
          facilitatorId: cur.facilitator?.id ?? null, capacityPoints: a.capacityPoints ?? cur.capacityPoints,
        });
        break;
      }
      case "start": await work(a.projectId, "POST", `/api/sprints/${id}/start`); break;
      case "cancel": await work(a.projectId, "POST", `/api/sprints/${id}/cancel`); break;
      case "complete": {
        const to = a.unfinishedTo ?? "BACKLOG";
        await work(a.projectId, "POST", `/api/sprints/${id}/complete`, {
          goalOutcome: a.goalOutcome ?? "ACHIEVED", goalNote: a.goalNote ?? "", unfinishedTo: to,
          nextSprintId: to === "NEXT_SPRINT" && a.nextSprint ? await sprintId(a.projectId, a.nextSprint) : null,
        });
        break;
      }
      default: break;
    }
    const d = await work(a.projectId, "GET", `/api/sprints/${id}`);
    return { sprint: sprintRow(d.sprint), dashboard: d.dashboard, tasks: (d.issues ?? []).map(issueRow) };
  }));
}
