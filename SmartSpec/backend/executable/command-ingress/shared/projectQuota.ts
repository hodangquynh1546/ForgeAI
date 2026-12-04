import { Types } from "mongoose";
import Project from "../../../internal/model/project";
import User from "../../../internal/model/user";

/**
 * Giới hạn số dự án một tài khoản được làm việc cùng lúc (Admin đặt khi tạo/sửa tài khoản, `user.max_projects`; null = không
 * giới hạn). Tính cả dự án tự tạo lẫn dự án được chia sẻ đã nhận; dự án trong thùng rác không tính. Ép khi tạo dự án (web,
 * Claude qua MCP) và khi nhận lời mời (Admin không thêm thẳng người vào dự án). Lời mời vẫn gửi được: người nhận thấy lý do khi nhận.
 */
export interface ProjectQuota { limit: number | null; used: number }

export async function projectsUsed(userId: string): Promise<number> {
  if (!Types.ObjectId.isValid(userId)) return 0;
  const uid = new Types.ObjectId(userId);
  return Project.countDocuments({
    "status.is_trashed": { $ne: true },
    $or: [{ owner_id: uid }, { members: { $elemMatch: { user_id: uid, status: "accepted" } } }],
  });
}

export async function projectQuotaOf(userId: string): Promise<ProjectQuota> {
  const [user, used] = await Promise.all([
    Types.ObjectId.isValid(userId) ? User.findById(userId).select("max_projects").lean() : null,
    projectsUsed(userId),
  ]);
  const raw = (user as any)?.max_projects;
  return { limit: typeof raw === "number" && raw >= 0 ? raw : null, used };
}

/** Câu báo lỗi khi đã đủ số dự án (hàm thuần, có test). `self` = chính người đó thao tác. */
export function quotaMessage(q: ProjectQuota, self = true): string | null {
  if (q.limit === null || q.used < q.limit) return null;
  return self
    ? `Tài khoản của bạn chỉ được làm việc trên tối đa ${q.limit} dự án (đang có ${q.used}). Rời hoặc xoá bớt một dự án, hoặc nhờ quản trị viên nâng giới hạn.`
    : `Tài khoản này đã đủ ${q.limit} dự án được phép (đang có ${q.used}). Nâng giới hạn ở chi tiết người dùng trước.`;
}

export async function projectQuotaError(userId: string, self = true): Promise<string | null> {
  return quotaMessage(await projectQuotaOf(userId), self);
}

/** Chuẩn hoá giá trị Admin gửi: rỗng/null = không giới hạn, còn lại số nguyên 0–1000. */
export function normalizeMaxProjects(v: unknown): { value?: number | null; error?: string } {
  if (v === undefined) return {};
  if (v === null || v === "") return { value: null };
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 1000) return { error: "Số dự án tối đa phải là số nguyên từ 0 đến 1000 (để trống = không giới hạn)" };
  return { value: n };
}
