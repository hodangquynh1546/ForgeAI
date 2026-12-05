/**
 * Gọi API agent của Lõi bằng token thiết bị (`/api/agent/*`). Mọi lỗi mạng ném ra; trạng thái 204 = không có việc.
 */
export interface RunContext {
  run: {
    id: string; projectId: string; status: string; branch: string; attempt: number; instructions: string; parentRunId: string | null;
    repo: { full_name: string; installation_id: number; base_branch: string };
    task: { work_issue_id: string; key: string | null; title: string; type: string | null; usecase_id: string | null; spec_version: string | null; description: string; acceptance_criteria: string; subtasks: string[] };
    pr: { number: number | null; url: string | null } | null;
  };
  usecase: { name: string; version: string | null; text: string } | null;
  review: Array<{ author: string; body: string; url: string | null }>;
  /** test case của use case, mã TC-XXXXXX để đặt vào tên test (sprint 13) */
  testcases?: Array<{ code: string; title: string }>;
  answers: string[];
  limits: { maxTurns: number; timeoutMin: number; maxBudgetUsd: number; testTimeoutMin: number };
  resumeSessionId: string | null;
}

/** "Việc của tôi": việc chưa xong được giao cho người dùng của thiết bị, gom theo dự án (`GET /api/agent/my-tasks`). */
export interface MyTask {
  id: string; key: string; title: string; type: string; status: string; priority: string;
  dueDate: string | null; storyPoints: number | null; blocked: boolean; sprint: string | null; requirementChanged: boolean; webUrl: string;
}
export interface MyProjectTasks { projectId: string; projectName: string; projectKey: string | null; tasks: MyTask[] }

export interface UserRef { id: string; name: string; avatarUrl: string | null }
/** Lượt chạy AI như Lõi trả (`view()` ở ai_runs); `events` chỉ có ở chi tiết. */
export interface RunView {
  id: string; projectId: string; status: string; attempt: number; branch: string; instructions: string;
  task: { work_issue_id: string; key: string | null; title: string };
  repo: { full_name: string; base_branch: string };
  pr: { number: number | null; url: string | null; state?: string | null; review_state?: string | null } | null;
  ci: { status: string | null; conclusion: string | null; url: string | null } | null;
  result: { summary: string | null; files_changed: string[]; tests: any; turns: number; cost_usd: number; tokens: number } | null;
  question: string | null; error: string | null; budgetUsd: number | null;
  events?: Array<{ at: string; type: string; message: string; data?: any }>;
  createdAt: string; updatedAt: string; startedAt: string | null; finishedAt: string | null;
}
/** Chi tiết task cho khung ForgeAI (`GET /my-tasks/:id?projectId=`). */
export interface TaskDetail {
  id: string; key: string; title: string; type: string; status: string; priority: string; dueDate: string | null; storyPoints: number | null;
  blocked: boolean; blockedReason: string | null; labels: string[]; sprint: string | null; description: string; acceptanceCriteria: string;
  reporter: UserRef | null; assignee: UserRef | null; parent: { key: string; title: string } | null;
  children: Array<{ id: string; key: string; title: string; status: string }>; checklist: Array<{ text: string; done: boolean }>;
  spec: { usecaseId: string; version: string | null } | null; usecaseName: string | null;
  requirementChange: { fromVersion: string | null; toVersion: string | null; removed: boolean; diff: string } | null;
  canEdit: boolean; canComment: boolean;
  comments: Array<{ id: string; author: UserRef | null; body: string; at: string | null; edited: boolean }>;
  webUrl: string; projectId: string; runs: RunView[];
}
export type RunAction = "cancel" | "answer" | "retry" | "follow-up";

export class CoreClient {
  constructor(private base: () => string, private token: () => Promise<string | null>, private fetchImpl: typeof fetch = fetch) {}

  private async call<T>(method: string, path: string, body?: unknown): Promise<T | null> {
    const token = await this.token();
    if (!token) throw new Error("Chưa đăng nhập ForgeAI");
    const res = await this.fetchImpl(`${this.base().replace(/\/$/, "")}/api/agent${path}`, {
      method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 204) return null;
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(json.message ?? json.error?.message ?? `HTTP ${res.status}`), { status: res.status, code: json.code });
    return (json.data ?? null) as T;
  }

  claim() { return this.call<RunContext>("POST", "/runs/claim"); }
  context(id: string) { return this.call<RunContext>("GET", `/runs/${id}/context`); }
  start(id: string, sessionId: string | null) { return this.call("POST", `/runs/${id}/start`, { sessionId }); }
  events(id: string, events: Array<{ type: string; message: string; data?: unknown }>) { return this.call("POST", `/runs/${id}/events`, { events }); }
  heartbeat(id: string) { return this.call<{ status: string }>("POST", `/runs/${id}/heartbeat`); }
  question(id: string, question: string, sessionId: string | null) { return this.call("POST", `/runs/${id}/question`, { question, sessionId }); }
  finish(id: string, body: unknown) { return this.call("POST", `/runs/${id}/finish`, body); }
  fail(id: string, error: string) { return this.call("POST", `/runs/${id}/fail`, { error }); }
  release(id: string, reason: string) { return this.call("POST", `/runs/${id}/release`, { reason }); }
  gitToken(id: string) { return this.call<{ token: string; expiresAt: string; pushUrl: string; branch: string }>("POST", `/runs/${id}/git-token`); }
  myTasks() { return this.call<MyProjectTasks[]>("GET", "/my-tasks"); }
  setTaskStatus(issueId: string, status: string) { return this.call("PUT", `/my-tasks/${encodeURIComponent(issueId)}/status`, { status }); }
  runTask(issueId: string, projectId: string, instructions?: string, budgetUsd?: number | null) {
    return this.call<RunView>("POST", `/my-tasks/${encodeURIComponent(issueId)}/run`, { projectId, instructions, budgetUsd: budgetUsd ?? undefined });
  }
  taskDetail(issueId: string, projectId: string) {
    return this.call<TaskDetail>("GET", `/my-tasks/${encodeURIComponent(issueId)}?projectId=${encodeURIComponent(projectId)}`);
  }
  addComment(issueId: string, projectId: string, body: string) { return this.call("POST", `/my-tasks/${encodeURIComponent(issueId)}/comments`, { projectId, body }); }
  myRuns(limit = 20) { return this.call<RunView[]>("GET", `/my-runs?limit=${limit}`); }
  run(runId: string) { return this.call<RunView>("GET", `/my-runs/${encodeURIComponent(runId)}`); }
  runAction(runId: string, action: RunAction, text?: string) { return this.call<RunView>("POST", `/my-runs/${encodeURIComponent(runId)}/${action}`, { text }); }
  pushed(id: string, headSha: string | null) { return this.call<{ pr: { number: number; url: string } }>("POST", `/runs/${id}/pushed`, { headSha }); }
}

/** Gom sự kiện gửi theo lô (mỗi 3 giây hoặc 20 sự kiện) để không gọi Lõi cho từng dòng log. */
export class EventBuffer {
  private queue: Array<{ type: string; message: string; data?: unknown }> = [];
  private timer: NodeJS.Timeout | null = null;
  constructor(private send: (batch: Array<{ type: string; message: string; data?: unknown }>) => Promise<unknown>, private delayMs = 3000) {}

  push(type: string, message: string, data?: unknown): void {
    this.queue.push({ type, message: message.slice(0, 4000), data });
    if (this.queue.length >= 20) void this.flush();
    else this.timer ??= setTimeout(() => void this.flush(), this.delayMs);
  }

  async flush(): Promise<void> {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const batch = this.queue.splice(0, 50);
    if (batch.length) await this.send(batch).catch(() => undefined); // log mất vài dòng không làm hỏng lượt chạy
  }
}
