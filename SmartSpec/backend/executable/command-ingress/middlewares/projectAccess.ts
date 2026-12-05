import User from "../../../internal/model/user";
import { NextFunction, Response, Router } from "express";
import { Types } from "mongoose";
import Project from "../../../internal/model/project";
import Version from "../../../internal/model/version";
import Database from "../../../internal/model/database";
import Testcase from "../../../internal/model/testcase";
import Usecase from "../../../internal/model/usecase";
import ActivityDiagram from "../../../internal/model/activity_diagram";
import SequenceDiagram from "../../../internal/model/sequence_diagram";
import UsecaseDiagram from "../../../internal/model/usecase_diagram";
import { HttpRequest } from "../types";
import { io } from "../socket";
import { checkPolicyScope } from "../features/ai_gateway/domain/userPolicy";
import { markClaudeActivity } from "../shared/projectActivity";

type Role = "owner" | "editor" | "viewer";

/** Mapping tên param -> các model có thể chứa project_id (thử lần lượt, thấy trước dùng trước). */
type Resolver = { findById: (id: string) => any };
const PROJECT_SELF: Resolver = Project as any;

export const PARAM_RESOLVERS = {
  projectId: [PROJECT_SELF],
  project_id: [PROJECT_SELF],
  version_id: [Version],
  versionId: [Version],
  databaseId: [Database],
  testCaseId: [Testcase],
  activityDiagramId: [ActivityDiagram],
  sqdId: [SequenceDiagram],
  sequenceId: [SequenceDiagram],
  ucId: [UsecaseDiagram, SequenceDiagram, Usecase],
} as const;

export type GuardedParam = keyof typeof PARAM_RESOLVERS;

const isValidId = (id: unknown): id is string =>
  typeof id === "string" && Types.ObjectId.isValid(id);

/** Trả về project_id của tài nguyên; null nếu không tìm thấy (để service tự trả 404). */
const resolveProjectId = async (
  param: GuardedParam,
  id: string
): Promise<string | null> => {
  for (const model of PARAM_RESOLVERS[param] as readonly Resolver[]) {
    const doc = await model.findById(id).select("project_id").lean();
    if (!doc) continue;
    return String(model === PROJECT_SELF ? doc._id : doc.project_id);
  }
  return null;
};

const roleInProject = (project: any, userId: string): Role | null => {
  if (String(project.owner_id) === userId) return "owner";
  const member = project.members?.find(
    (m: any) => String(m.user_id) === userId && m.status === "accepted"
  );
  return member ? (member.role as Role) ?? "viewer" : null;
};

// POST nhưng chỉ đọc/xuất dữ liệu -> viewer vẫn được phép.
const READ_ONLY_POST = /(export|validate|statistics|coverage|metrics|duplicate-testcases|preview|chat|analyze|summary)/i;

const needsWrite = (req: HttpRequest): boolean => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return false;
  if (req.method === "POST" && READ_ONLY_POST.test(req.path)) return false;
  return true;
};

type Denial = { status: number; message: string } | null;

/** Trả về lý do từ chối, hoặc null nếu được phép (hoặc tài nguyên không tồn tại -> để service trả 404). */
const evaluate = async (
  req: HttpRequest,
  param: GuardedParam,
  id: unknown
): Promise<Denial> => {
  if (!isValidId(id)) return null; // id sai định dạng: tầng sau tự báo lỗi
  const userId = req.getSubject?.();
  if (!userId) return { status: 401, message: "Unauthorized" };

  const projectId = await resolveProjectId(param, id);
  if (!projectId) return null;

  const project: any = await Project.findById(projectId).select("owner_id members status").lean();
  if (!project) return null;

  const role = roleInProject(project, userId);
  if (!role) return { status: 403, message: "Access denied" };
  if (role === "viewer" && needsWrite(req)) {
    return { status: 403, message: "Viewer không có quyền chỉnh sửa" };
  }
  if ((req as any).viaAccessToken) return claudeRules(req, project, projectId);
  if (needsWrite(req)) announceHumanWrite(req, projectId, userId);
  return null;
};

/**
 * Người dùng web ghi thành công → báo những người khác đang mở dự án (giao diện hiện "X vừa cập nhật … · Tải lại").
 * Một request chỉ báo một lần dù đi qua nhiều lớp guard.
 */
const announceHumanWrite = (req: HttpRequest, projectId: string, userId: string) => {
  if ((req as any).humanWriteTracked) return;
  (req as any).humanWriteTracked = true;
  const res = (req as any).res as Response | undefined;
  res?.on("finish", async () => {
    if (res.statusCode >= 400) return;
    try {
      const user: any = await User.findById(userId).select("name email").lean();
      io.to(`project_${projectId}`).emit("spec_changed", {
        projectId,
        entity: entityOf(req.originalUrl ?? req.url),
        by: String(userId),
        byName: user?.name || user?.email || "Một thành viên",
        at: Date.now(),
      });
    } catch { /* socket chưa khởi tạo (test) */ }
  });
};

/** Thực thể bị đổi, suy từ đường dẫn: giao diện dùng để biết tab nào cần tải lại. */
const entityOf = (url: string): string => {
  if (/approve/i.test(url)) return "version";
  if (/testcase/i.test(url)) return "testcase";
  if (/(usecase-diagram|sequence-diagram|activity-diagram|uml)/i.test(url)) return "uml";
  if (/database/i.test(url)) return "database";
  if (/usecase/i.test(url)) return "usecase";
  return "spec";
};

/**
 * Luật riêng cho Claude của người dùng (token ssp_ qua MCP):
 *  - chỉ trong dự án người đó có quyền (đã kiểm ở trên) và không phải dự án đang ở thùng rác;
 *  - theo chính sách AI Admin đặt cho tài khoản (tắt AI, phạm vi dự án);
 *  - mỗi lần ghi: đánh dấu dự án đang có Claude làm việc (chặn xoá) và báo giao diện tải lại ngay (realtime).
 */
const claudeRules = async (req: HttpRequest, project: any, projectId: string): Promise<Denial> => {
  if (project.status?.is_trashed) {
    return { status: 409, message: "Dự án đang ở thùng rác: Claude không được đọc hoặc ghi. Khôi phục dự án trước." };
  }
  const scope = await checkPolicyScope(req.getSubject?.(), projectId);
  if (!scope.allowed) return { status: 403, message: scope.reason ?? "Không được dùng AI trong dự án này" };
  if (!needsWrite(req) || (req as any).claudeTracked) return null;
  (req as any).claudeTracked = true;
  markClaudeActivity(projectId);
  const res = (req as any).res as Response | undefined;
  res?.on("finish", () => {
    if (res.statusCode >= 400) return;
    markClaudeActivity(projectId);
    try {
      io.to(`project_${projectId}`).emit("spec_changed", { projectId, entity: entityOf(req.originalUrl ?? req.url), by: "claude", at: Date.now() });
    } catch { /* socket chưa khởi tạo (test) */ }
  });
  return null;
};

const OBJECT_ID = /^[a-f0-9]{24}$/i;
const GATE_MODELS: readonly Resolver[] = [PROJECT_SELF, Version, Testcase, Database, Usecase, UsecaseDiagram, SequenceDiagram, ActivityDiagram];

/**
 * Cổng chung cho mọi request bằng token Claude (ssp_), kể cả các route không gắn guardProjectResources (dự án, use case…):
 *  - AI bị Admin tắt cho tài khoản → chặn hết;
 *  - đường dẫn chứa id thuộc một dự án → dự án đó phải không ở thùng rác và nằm trong phạm vi AI được phép.
 * Quyền thành viên vẫn do từng route kiểm như khi dùng web. Trả về lý do từ chối hoặc null.
 */
export const claudeTokenGate = async (req: HttpRequest, userId: string): Promise<Denial> => {
  const base = await checkPolicyScope(userId, null);
  if (!base.allowed) return { status: 403, message: base.reason ?? "AI đã bị tắt cho tài khoản này" };
  const path = String(req.originalUrl ?? req.url ?? "").split("?")[0];
  const q: any = req.query ?? {};
  const ids = [...path.split("/").filter((seg) => OBJECT_ID.test(seg)), q.versionId, q.projectId].filter((x) => typeof x === "string" && OBJECT_ID.test(x));
  for (const id of ids) {
    for (const m of GATE_MODELS) {
      const doc = await m.findById(id).select("project_id").lean();
      if (!doc) continue;
      const projectId = String(m === PROJECT_SELF ? doc._id : doc.project_id);
      const project: any = await Project.findById(projectId).select("status").lean();
      if (!project) return null;
      if (project.status?.is_trashed) return { status: 409, message: "Dự án đang ở thùng rác: Claude không được đọc hoặc ghi. Khôi phục dự án trước." };
      const scope = await checkPolicyScope(userId, projectId);
      return scope.allowed ? null : { status: 403, message: scope.reason ?? "Không được dùng AI trong dự án này" };
    }
  }
  return null;
};

const send = (res: Response, d: NonNullable<Denial>) =>
  res.status(d.status).json({
    success: false,
    error: d.status === 401 ? "Unauthorized" : "Forbidden",
    message: d.message,
  });

/**
 * Gắn kiểm tra quyền cho mọi route của router có chứa các param đã liệt kê,
 * cùng versionId/projectId truyền qua query/body.
 * Phải đăng ký SAU `router.use(requireAuthorizedUser)`.
 */
export const guardProjectResources = (router: Router, params: GuardedParam[]) => {
  for (const param of params) {
    router.param(param, async (req, res, next, id) => {
      try {
        const denial = await evaluate(req as HttpRequest, param, id);
        return denial ? send(res, denial) : next();
      } catch (err) {
        return next(err);
      }
    });
  }

  router.use(async (req, res, next) => {
    try {
      const sources: [GuardedParam, unknown][] = [
        ["versionId", (req.query as any)?.versionId ?? (req.body as any)?.versionId],
        ["projectId", (req.query as any)?.projectId ?? (req.body as any)?.projectId],
        ["version_id", (req.query as any)?.version_id ?? (req.body as any)?.version_id],
        ["project_id", (req.query as any)?.project_id ?? (req.body as any)?.project_id],
      ];
      for (const [param, id] of sources) {
        if (id === undefined) continue;
        const denial = await evaluate(req as HttpRequest, param, id);
        if (denial) return send(res, denial);
      }
      return next();
    } catch (err) {
      return next(err);
    }
  });
};
