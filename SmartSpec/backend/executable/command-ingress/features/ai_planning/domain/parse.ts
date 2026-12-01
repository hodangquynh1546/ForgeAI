/**
 * Đọc và kiểm tra câu trả lời JSON của Claude cho AI chia task / AI lập sprint (hàm thuần, có test). Claude có thể trả
 * thiếu trường, số ngoài khoảng, id lạ: mọi thứ được kẹp lại hoặc bỏ đi, không bao giờ tin nguyên văn.
 */

export const AREAS = ["FE", "BE", "DB", "QA", "DEVOPS", "DOC"] as const;
export type Area = (typeof AREAS)[number];

export interface ProposedTask { title: string; description: string; area: Area; estimateHours: number; acceptanceCriteria: string }
export interface ProposedStory { title: string; description: string; acceptanceCriteria: string; storyPoints: number }
export interface BreakdownItem { usecaseId: string; usecaseName: string; story: ProposedStory; tasks: ProposedTask[] }

const POINTS = [0, 1, 2, 3, 5, 8, 13, 20, 40, 100];

/** Bỏ rào ```json …``` và lời dẫn, lấy khối JSON ngoài cùng. */
export function extractJson(text: string): any {
  const s = String(text ?? "").replace(/```(?:json)?/gi, "").trim();
  const start = s.search(/[[{]/);
  if (start < 0) throw new Error("Claude không trả JSON");
  const open = s[start];
  const close = open === "{" ? "}" : "]";
  const end = s.lastIndexOf(close);
  if (end <= start) throw new Error("JSON không đầy đủ");
  return JSON.parse(s.slice(start, end + 1));
}

const str = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Điểm story về thang Fibonacci gần nhất. */
export function toPoints(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return 1;
  return POINTS.reduce((best, p) => (Math.abs(p - n) < Math.abs(best - n) ? p : best), 1);
}

export function toHours(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return 2;
  return clamp(Math.round(n * 2) / 2, 0.5, 40);
}

const toArea = (v: unknown): Area => {
  const a = String(v ?? "").toUpperCase().trim();
  return (AREAS as readonly string[]).includes(a) ? (a as Area) : "BE";
};

/**
 * Kiểm tra đề xuất chia task. `known` = use case được gửi lên (lineage → tên); use case lạ bị bỏ, use case trùng chỉ giữ
 * lần đầu, tối đa 15 việc con mỗi story, tiêu đề ≤ 255.
 */
export function parseBreakdown(raw: unknown, known: Map<string, string>): BreakdownItem[] {
  const items: any[] = Array.isArray((raw as any)?.items) ? (raw as any).items : Array.isArray(raw) ? (raw as any[]) : [];
  const out: BreakdownItem[] = [];
  const seen = new Set<string>();
  for (const it of items) {
    const id = String(it?.usecaseId ?? "");
    if (!known.has(id) || seen.has(id)) continue;
    seen.add(id);
    const name = known.get(id)!;
    const tasks: ProposedTask[] = (Array.isArray(it.tasks) ? it.tasks : [])
      .map((t: any) => ({
        title: str(t?.title, 255), description: str(t?.description, 4000), area: toArea(t?.area),
        estimateHours: toHours(t?.estimateHours), acceptanceCriteria: str(t?.acceptanceCriteria, 4000),
      }))
      .filter((t: ProposedTask) => t.title)
      .slice(0, 15);
    out.push({
      usecaseId: id, usecaseName: name,
      story: {
        title: str(it.story?.title, 255) || name.slice(0, 255),
        description: str(it.story?.description, 8000),
        acceptanceCriteria: str(it.story?.acceptanceCriteria, 8000),
        storyPoints: toPoints(it.story?.storyPoints),
      },
      tasks,
    });
  }
  return out;
}

// ------------------------------------------------------------------ sprint

export interface BacklogIssue { id: string; key: string; type: string; title: string; storyPoints: number | null; priority: string; blocked: boolean; assigneeId: string | null }
export interface Member { userId: string; email: string; name: string; openPoints: number }
export interface SprintProposal {
  name: string;
  goal: string;
  issues: Array<{ id: string; key: string; title: string; points: number; assigneeId: string | null; assigneeName: string | null; reason: string }>;
  totalPoints: number;
  capacityPoints: number | null;
  risks: string[];
  trimmed: string[];
}

/**
 * Kiểm tra đề xuất sprint: chỉ nhận issue có trong backlog gửi lên (theo key), không nhận issue bị chặn, người được giao
 * phải là thành viên. Vượt năng lực quá 10% thì cắt bớt từ cuối danh sách (thứ tự Claude chọn = ưu tiên) và ghi lại.
 */
export function parseSprintPlan(raw: any, backlog: BacklogIssue[], members: Member[], capacityPoints: number | null): SprintProposal {
  const byKey = new Map(backlog.map((i) => [i.key.toUpperCase(), i]));
  const byEmail = new Map(members.map((m) => [m.email.toLowerCase(), m]));
  const byId = new Map(members.map((m) => [m.userId, m]));
  const picked: SprintProposal["issues"] = [];
  const seen = new Set<string>();
  for (const row of Array.isArray(raw?.issues) ? raw.issues : []) {
    const issue = byKey.get(String(row?.key ?? "").toUpperCase());
    if (!issue || issue.blocked || seen.has(issue.id)) continue;
    seen.add(issue.id);
    const who = byEmail.get(String(row?.assignee ?? "").toLowerCase()) ?? byId.get(String(row?.assignee ?? "")) ?? (issue.assigneeId ? byId.get(issue.assigneeId) : undefined);
    picked.push({
      id: issue.id, key: issue.key, title: issue.title, points: issue.storyPoints ?? 0,
      assigneeId: who?.userId ?? null, assigneeName: who ? who.name || who.email : null, reason: str(row?.reason, 500),
    });
  }
  const trimmed: string[] = [];
  if (capacityPoints && capacityPoints > 0) {
    const limit = capacityPoints * 1.1;
    let total = picked.reduce((s, i) => s + i.points, 0);
    while (picked.length > 1 && total > limit) {
      const dropped = picked.pop()!;
      total -= dropped.points;
      trimmed.push(dropped.key);
    }
  }
  return {
    name: str(raw?.name, 100) || "Sprint mới",
    goal: str(raw?.goal, 1000),
    issues: picked,
    totalPoints: picked.reduce((s, i) => s + i.points, 0),
    capacityPoints: capacityPoints ?? null,
    risks: (Array.isArray(raw?.risks) ? raw.risks : []).map((r: unknown) => str(r, 500)).filter(Boolean).slice(0, 10),
    trimmed,
  };
}
