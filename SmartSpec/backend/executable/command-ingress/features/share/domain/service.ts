import logger from "../../../../../lib/logger";
import { projectQuotaError } from "../../../shared/projectQuota";
import Project from "../../../../../internal/model/project";
import User from "../../../../../internal/model/user";
import {
  ServiceResponse,
  ResponseStatus,
} from "../../../services/serviceResponse";
import mongoose, { Types } from "mongoose";
import mailService from "../../../services/sendMail.service";
import { wantsEmail } from "../../../shared/emailPrefs";
import jwt from "jsonwebtoken";
import { notificationService } from "../../../services/notification.service";
import { NotificationServiceImpl } from "../../notification/domain/service";
import { workhubSyncService } from "../../workhub/domain/service";
import { LogService } from "../../../../command-ingress/features/log/domain/service";
import { io } from "../../../socket";

import env from "../../../utils/env";

const ROLE_VI: Record<string, string> = { owner: "chủ dự án", editor: "người chỉnh sửa", viewer: "người xem" };
const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const escapeRegex = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/**
 * Link chấp nhận/từ chối trong email: đi qua địa chỉ web của ứng dụng (CLIENT_URL; cổng chung và proxy dev chuyển /api
 * sang Lõi), không dùng host:port nội bộ của backend vốn không mở ra ngoài khi deploy.
 */
export const inviteLinks = (projectId: string, userId: string, token: string) => {
  const base = `${String(env.CLIENT_URL).replace(/\/$/, "")}/api/projects/${projectId}/members/${userId}`;
  const t = encodeURIComponent(token);
  return { acceptUrl: `${base}/accept?token=${t}`, rejectUrl: `${base}/reject?token=${t}` };
};

export class ShareProjectService {
  private logService = new LogService();

  async inviteMemberByEmail(
    projectId: string,
    subId: string,
    rawEmail: string,
    role: "editor" | "viewer"
  ): Promise<ServiceResponse> {
    const fail = (message: string, code: number, data: any = null) => new ServiceResponse(ResponseStatus.Failed, message, data, code);
    if (!Types.ObjectId.isValid(projectId)) return fail("Không tìm thấy dự án", 404);
    const project = await Project.findById(projectId);
    if (!project) return fail("Không tìm thấy dự án", 404);

    // chỉ owner mới có quyền mời
    if (!project.members.some((m) => m.user_id.equals(subId) && m.role === "owner")) {
      return fail("Chỉ chủ dự án được mời thành viên", 403);
    }
    if ((project as any).status?.is_trashed) return fail("Dự án đang ở thùng rác: khôi phục dự án trước khi mời thành viên", 409);

    // email lưu chữ thường: "Ten@Congty.vn" và "ten@congty.vn" là một người
    const email = String(rawEmail ?? "").trim().toLowerCase();
    const user = await User.findOne({ email, system_role: { $ne: "ADMIN" } }); // tài khoản quản trị không tham gia dự án
    if (!user) return fail("Chưa có tài khoản nào dùng email này. Nhờ quản trị viên cấp tài khoản rồi mời lại.", 404);
    if ((user as any).status === "INACTIVE") return fail("Tài khoản này đang bị khoá nên chưa mời được", 409);

    const sender = await User.findOne({ _id: subId });
    const userId = user._id;
    const inviteToken = jwt.sign({ projectId, userId }, process.env.JWT_EMAIL_SECRET!, { expiresIn: "7d" });

    const existing = project.members.find((m) => m.user_id.equals(userId));
    if (existing?.status === "accepted") return fail("Người này đã là thành viên của dự án", 400);
    const now = new Date();
    if (existing) {
      // đang chờ (gửi lại) hoặc đã huỷ/từ chối/rời trước đó (mời lại): dùng lại bản ghi, token mới
      existing.role = role;
      existing.status = "pending";
      existing.invited_by = new Types.ObjectId(subId);
      existing.invited_at = now;
      existing.responded_at = null;
      existing.invite_token = inviteToken;
      existing.history.push({ action: "invited", by: new Types.ObjectId(subId), at: now });
    } else {
      project.members.push({
        user_id: new Types.ObjectId(userId),
        role,
        status: "pending",
        invited_by: new Types.ObjectId(subId),
        invited_at: now,
        invite_token: inviteToken,
        history: [{ action: "invited", by: new Types.ObjectId(subId), at: now }],
      });
    }
    await project.save();

    const senderName = sender?.name || sender?.email || "Chủ dự án";
    const roleVi = ROLE_VI[role] ?? role;
    await this.logService.createLog({
      project_id: projectId,
      user_id: subId,
      action: "invite_member",
      target_id: userId.toString(),
      target_type: "member",
      level: "info",
      details: { message: `${senderName} đã ${existing ? "mời lại" : "mời"} ${user.name || user.email} với vai trò ${roleVi}` },
    });

    // Thông báo trong ứng dụng luôn gửi; email chỉ là kênh phụ: gửi mail lỗi không làm hỏng lời mời đã lưu.
    const { acceptUrl, rejectUrl } = inviteLinks(projectId, userId.toString(), inviteToken);
    const text = `${senderName} mời bạn tham gia dự án ${project.name} với vai trò ${roleVi}`;
    try {
      await notificationService.SocketNotification(user.id, "Request to join", text, acceptUrl, rejectUrl);
      await new NotificationServiceImpl().createNotification(user.id, subId, "INVITATION", "Request to join", text, "");
    } catch (e) {
      logger.warn(`Invite notification failed: ${(e as Error).message}`);
    }
    const wants = wantsEmail(user, "invites"); // người dùng có thể tắt email lời mời (vẫn thấy lời mời trong ứng dụng)
    const emailSent = wants && await this.sendInviteEmail(user.email, user.name || user.email, project.name, roleVi, senderName, acceptUrl, rejectUrl);
    const message = emailSent || !wants
      ? existing ? "Đã gửi lại lời mời" : "Đã gửi lời mời"
      : "Đã gửi lời mời trong ứng dụng, nhưng chưa gửi được email. Người được mời vẫn thấy lời mời ở trang Dự án.";
    return new ServiceResponse<any>(ResponseStatus.Success, message, { status: "pending", emailSent }, 200);
  }

  private async sendInviteEmail(
    email: string,
    userName: string,
    projectName: string,
    roleVi: string,
    senderName: string,
    acceptUrl: string,
    rejectUrl: string
  ): Promise<boolean> {
    const html = `
        <div style="font-family:Arial,sans-serif;max-width:520px;margin:20px auto;padding:20px;border:1px solid #eee;border-radius:10px;">
            <p>Xin chào <b>${esc(userName)}</b>,</p>
            <p><b>${esc(senderName)}</b> mời bạn tham gia dự án <b>${esc(projectName)}</b> với vai trò <b>${esc(roleVi)}</b>.</p>
            <p style="margin:20px 0;">
            <a href="${esc(acceptUrl)}" style="padding:10px 18px;background:#16a34a;color:#fff;text-decoration:none;border-radius:6px;">Chấp nhận</a>
            &nbsp;
            <a href="${esc(rejectUrl)}" style="padding:10px 18px;background:#dc2626;color:#fff;text-decoration:none;border-radius:6px;">Từ chối</a>
            </p>
            <p>Bạn cũng có thể đăng nhập ForgeAI và trả lời lời mời ở trang Dự án. Lời mời có hiệu lực 7 ngày.</p>
            <p style="font-size:12px;color:#777;">Nếu bạn không chờ lời mời này, hãy bỏ qua email.</p>
        </div>
        `;
    try {
      return !!(await mailService.sendEmail({
        emailFrom: mailService.from(),
        emailTo: email,
        emailSubject: `Lời mời tham gia dự án ${projectName}`,
        emailText: html,
      }));
    } catch (ex) {
      logger.error(`Error sending invite email: ${(ex as Error).message}`);
      return false;
    }
  }

  async getProjectInvites(projectId: string, userId: string) {
    const project = await Project.findById(projectId)
      .populate({
        path: "members.user_id",
        select: "name email avatar_url", // ✅ THÊM avatar_url
        model: "users",
      })
      .populate({
        path: "members.invited_by",
        select: "name email avatar_url", // ✅ THÊM avatar_url  
        model: "users",
      })
      .lean();

    if (!project)
      return new ServiceResponse(
        ResponseStatus.Failed,
        "Không tìm thấy dự án",
        null,
        404
      );

    // Kiểm tra quyền user phải là thành viên
    const member = project.members.find(
      (m: any) => String(m.user_id?._id ?? m.user_id) === userId
    );
    if (!member || member.status !== "accepted" || !["owner", "editor", "viewer"].includes(member.role)) {
      return new ServiceResponse(ResponseStatus.Failed, "Bạn không có quyền xem lời mời của dự án này", null, 403);
    }

    const invites = await Project.aggregate([
      { $match: { _id: new mongoose.Types.ObjectId(projectId) } },
      { $unwind: "$members" },
      { $match: { "members.status": "pending" } },
      {
        $lookup: {
          from: "users",
          localField: "members.user_id",
          foreignField: "_id",
          as: "invitee",
        },
      },
      {
        $lookup: {
          from: "users",
          localField: "members.invited_by",
          foreignField: "_id",
          as: "inviter",
        },
      },
      { $unwind: "$invitee" },
      { $unwind: "$inviter" },
      {
        $project: {
          invite_id: "$members._id",
          project_id: "$_id",
          role: "$members.role",
          status: "$members.status",
          created_at: "$members.invited_at",
          // không trả invite_token: token là quyền chấp nhận thay người được mời
          inviter: {
            _id: "$inviter._id",
            name: "$inviter.name",
            email: "$inviter.email",
            avatar_url: "$inviter.avatar_url",
          },
          invitee: {
            _id: "$invitee._id",
            name: "$invitee.name",
            email: "$invitee.email",
            avatar_url: "$invitee.avatar_url",
          },
        },
      },
    ]);

    return new ServiceResponse(ResponseStatus.Success, "OK", invites, 200);
  }

  async getUserInvites(userId: string) {
    const invites = await Project.aggregate([
      { $unwind: "$members" },
      {
        $match: {
          "members.user_id": new mongoose.Types.ObjectId(userId),
          "members.status": "pending",
          "status.is_trashed": { $ne: true },
        },
      },
      {
        $lookup: {
          from: "users",
          localField: "members.user_id",
          foreignField: "_id",
          as: "invitee",
          pipeline: [
            {
              $project: {
                name: 1,
                email: 1,
                avatar_url: 1
              }
            }
          ]
        },
      },
      {
        $lookup: {
          from: "users",
          localField: "members.invited_by",
          foreignField: "_id",
          as: "inviter",
          pipeline: [
            {
              $project: {
                name: 1,
                email: 1,
                avatar_url: 1
              }
            }
          ]
        },
      },
      { $unwind: "$invitee" },
      { $unwind: "$inviter" },
      {
        $project: {
          invite_id: "$members._id",
          project_id: "$_id",
          projectName: "$name", // ✅ Thêm projectName từ cái mới
          role: "$members.role",
          status: "$members.status",
          created_at: "$members.invited_at",
          invite_token: "$members.invite_token",
          inviter: {
            _id: "$inviter._id",
            name: "$inviter.name",
            email: "$inviter.email",
            avatar_url: "$inviter.avatar_url",
          },
          invitee: {
            _id: "$invitee._id",
            name: "$invitee.name",
            email: "$invitee.email",
            avatar_url: "$invitee.avatar_url",
          },
        },
      },
    ]);

    //logger.info('🔍 getUserInvites result:', JSON.stringify(invites, null, 2));

    return new ServiceResponse(ResponseStatus.Success, "OK", invites, 200);
  }

  /**
   * Người được mời chấp nhận invite
   */
  async acceptInvite(
    projectId: string,
    userId: string,
    token: string
  ): Promise<ServiceResponse<{ status: string }>> {
    const project = Types.ObjectId.isValid(projectId) ? await Project.findById(projectId) : null;
    const checked = this.checkInvite(project, projectId, userId, token);
    if (checked instanceof ServiceResponse) return checked;
    const member = checked;

    // Giới hạn số dự án của tài khoản (Admin đặt): lời mời vẫn giữ, nhận lại được sau khi rời bớt dự án
    const full = await projectQuotaError(userId);
    if (full) return new ServiceResponse(ResponseStatus.Failed, full, { status: "PROJECT_LIMIT" }, 403);

    // Cập nhật trạng thái
    member.status = "accepted";
    member.responded_at = new Date();
    member.invite_token = null;
    member.history.push({
      action: "accepted",
      by: new Types.ObjectId(userId),
      at: new Date(),
    });
    await project.save();
    workhubSyncService.schedule(String(project._id)); // thành viên đổi → đồng bộ sang WorkHub
    const sender = await User.findOne({ _id: member.invited_by });
    const recipient = await User.findOne({ _id: userId });
    const who = recipient?.name || recipient?.email || "Thành viên";
    await this.logService.createLog({
      project_id: projectId,
      user_id: userId,
      action: "accept_invite",
      target_id: member.user_id.toString(),
      target_type: "member",
      level: "info",
      details: { message: `${who} (${recipient?.email ?? ""}) đã chấp nhận lời mời vào dự án ${project.name}` }
    });

    // người mời có thể đã bị xoá: lời mời vẫn được nhận, chỉ bỏ qua thông báo
    if (sender) {
      try {
        await notificationService.SocketNotification(sender.id, "New Member Joined Project", `${who} đã chấp nhận lời mời vào dự án ${project.name}`);
        await new NotificationServiceImpl().createNotification(sender.id, userId, "RESPOND TO INVITATION", "New Member Joined Project", `${who} đã chấp nhận lời mời vào dự án ${project.name}`, "");
      } catch (e) {
        logger.warn(`Accept notification failed: ${(e as Error).message}`);
      }
    }

    // 🔥 REALTIME: Emit socket event để cập nhật project members real-time
    try {
      io.to(`project_${projectId}`).emit('project_event', {
        type: 'MEMBER_ACCEPTED',
        projectId: projectId,
        member: {
          user_id: userId,
          status: 'accepted',
          role: member.role
        },
        timestamp: new Date()
      });
      logger.info(`📢 Broadcast member accepted event to project ${projectId}`);
    } catch (socketError) {
      logger.error('❌ Error emitting member accepted socket event:', socketError);
      // Không throw error, chỉ log vì đây không phải lỗi critical
    }

    return new ServiceResponse(
      ResponseStatus.Success,
      `Bạn đã tham gia dự án ${project.name}`,
      { status: "accepted", projectName: project.name },
      200
    );
  }

  /**
   * Người được mời từ chối invite
   */
  async rejectInvite(
    projectId: string,
    userId: string,
    token: string
  ): Promise<ServiceResponse<{ status: string }>> {
    const project = Types.ObjectId.isValid(projectId) ? await Project.findById(projectId) : null;
    const checked = this.checkInvite(project, projectId, userId, token);
    if (checked instanceof ServiceResponse) return checked;
    const member = checked;

    //Cập nhật trạng thái
    member.status = "rejected";
    member.responded_at = new Date();
    member.invite_token = null;
    member.history.push({
      action: "rejected",
      by: new Types.ObjectId(userId),
      at: new Date(),
    });

    await project.save();

    const sender = await User.findOne({ _id: member.invited_by });
    const recipient = await User.findOne({ _id: userId });
    const who = recipient?.name || recipient?.email || "Người được mời";
    await this.logService.createLog({
      project_id: projectId,
      user_id: userId,
      action: "reject_invite",
      target_id: member.user_id.toString(),
      target_type: "member",
      level: "info",
      details: { message: `${who} (${recipient?.email ?? ""}) đã từ chối lời mời vào dự án ${project.name}` }
    });
    if (sender) {
      try {
        await notificationService.SocketNotification(sender.id, "Invitation Declined", `${who} đã từ chối lời mời vào dự án ${project.name}`);
        await new NotificationServiceImpl().createNotification(sender.id, userId, "RESPOND TO INVITATION", "Invitation Declined", `${who} đã từ chối lời mời vào dự án ${project.name}`, "");
      } catch (e) {
        logger.warn(`Reject notification failed: ${(e as Error).message}`);
      }
    }
    return new ServiceResponse(ResponseStatus.Success, `Đã từ chối lời mời vào dự án ${project.name}`, { status: "rejected" }, 200);
  }

  /** Kiểm tra lời mời của `userId` trong dự án: trả về bản ghi thành viên đang chờ, hoặc lỗi để trả thẳng cho client. */
  private checkInvite(project: any, projectId: string, userId: string, token: string): any {
    const fail = (message: string, code: number) => new ServiceResponse<any>(ResponseStatus.Failed, message, null, code);
    if (!project) return fail("Không tìm thấy dự án (có thể đã bị xoá)", 404);
    const member = project.members.find((m: any) => m.user_id.equals(userId));
    if (!member) return fail("Không tìm thấy lời mời (có thể đã bị huỷ)", 404);
    if (member.status === "accepted") return fail("Bạn đã là thành viên của dự án này", 400);
    if (member.status !== "pending") return fail("Lời mời đã bị huỷ hoặc đã được trả lời", 400);
    if (member.invite_token !== token) return fail("Link mời đã cũ: chủ dự án đã gửi lời mời mới, hãy dùng lời mời mới nhất", 403);
    try {
      const decoded = jwt.verify(token, process.env.JWT_EMAIL_SECRET!) as any;
      if (decoded.projectId !== projectId || decoded.userId !== userId) return fail("Link mời không hợp lệ", 403);
    } catch {
      return fail("Lời mời đã hết hạn: nhờ chủ dự án mời lại", 403);
    }
    return member;
  }

  /**
   * Cancel an invite to join a project
   */
  async cancelInvite(
    projectId: string,
    memberId: string,
    userId: string
  ): Promise<ServiceResponse> {
    if (
      !Types.ObjectId.isValid(projectId) ||
      !Types.ObjectId.isValid(memberId)
    ) {
      return new ServiceResponse(
        ResponseStatus.Failed,
        "Mã dự án hoặc thành viên không hợp lệ",
        null,
        400
      );
    }

    const project = await Project.findById(projectId);
    if (!project) {
      return new ServiceResponse(
        ResponseStatus.Failed,
        "Không tìm thấy dự án",
        null,
        404
      );
    }

    const member = project.members.find(
      (m: any) => m.user_id.toString() === memberId
    );
    if (!member) {
      return new ServiceResponse(
        ResponseStatus.Failed,
        "Không tìm thấy lời mời",
        null,
        404
      );
    }
    if (
      project.owner_id.toString() !== userId &&
      member.invited_by.toString() !== userId
    ) {
      return new ServiceResponse(
        ResponseStatus.Failed,
        "Chỉ chủ dự án hoặc người gửi lời mời được huỷ lời mời",
        null,
        403
      );
    }

    if (member.status !== "pending") {
      return new ServiceResponse(
        ResponseStatus.Failed,
        "Lời mời đã được trả lời nên không huỷ được",
        null,
        400
      );
    }

    member.status = "canceled";
    member.responded_at = new Date();
    member.history.push({ action: "canceled", by: userId, at: new Date() });

    await project.save();

    const actor = await User.findOne({ _id: userId });
    const invitee = await User.findOne({ _id: member.user_id });
    await this.logService.createLog({
      project_id: projectId,
      user_id: userId.toString(),
      action: "cancel_invite",
      target_id: member.user_id.toString(),
      target_type: "member",
      level: "info",
      details: { message: `${actor?.name ?? "Chủ dự án"} (${actor?.email ?? ""}) đã huỷ lời mời ${invitee?.name ?? ""} (${invitee?.email ?? ""}) vào dự án ${project.name}` }
    });
    return new ServiceResponse<any>(
      ResponseStatus.Success,
      "Đã huỷ lời mời",
      { status: "canceled" },
      200
    );
  }

  /** Chủ dự án đổi vai trò (chỉnh sửa ↔ xem) của thành viên hoặc lời mời đang chờ; WorkHub nhận vai trò mới qua đồng bộ. */
  async changeMemberRole(projectId: string, memberId: string, actorId: string, role: "editor" | "viewer"): Promise<ServiceResponse<any>> {
    const fail = (message: string, code: number) => new ServiceResponse(ResponseStatus.Failed, message, null, code);
    if (!["editor", "viewer"].includes(role)) return fail("Vai trò không hợp lệ", 400);
    if (!Types.ObjectId.isValid(projectId) || !Types.ObjectId.isValid(memberId)) return fail("Mã dự án hoặc thành viên không hợp lệ", 400);
    const project = await Project.findById(projectId);
    if (!project) return fail("Không tìm thấy dự án", 404);
    if (!project.members.some((m) => m.user_id.equals(actorId) && m.role === "owner")) return fail("Chỉ chủ dự án được đổi vai trò thành viên", 403);
    const member = project.members.find((m) => m.user_id.toString() === memberId && ["accepted", "pending"].includes(m.status));
    if (!member) return fail("Không tìm thấy thành viên", 404);
    if (member.role === "owner") return fail("Không đổi được vai trò của chủ dự án", 400);
    if (member.role === role) return new ServiceResponse(ResponseStatus.Success, "Vai trò không đổi", { role }, 200);
    member.role = role;
    member.history.push({ action: "role_changed", by: new Types.ObjectId(actorId), at: new Date() });
    await project.save();
    if (member.status === "accepted") workhubSyncService.schedule(String(project._id)); // vai trò bên Công việc theo kịp
    const [actor, target] = await Promise.all([User.findById(actorId), User.findById(memberId)]);
    const roleVi = ROLE_VI[role];
    await this.logService.createLog({
      project_id: projectId, user_id: actorId, action: "change_member_role", target_type: "member", target_id: memberId, level: "info",
      details: { message: `${actor?.name ?? "Chủ dự án"} đã đổi vai trò của ${target?.name || target?.email || "thành viên"} thành ${roleVi}` },
    });
    if (target && member.status === "accepted") {
      const text = `Vai trò của bạn trong dự án ${project.name} đã đổi thành ${roleVi}`;
      try {
        await notificationService.SocketNotification(target.id, "Project Role Changed", text);
        await new NotificationServiceImpl().createNotification(target.id, actorId, "PROJECT", "Project Role Changed", text, "");
      } catch (e) {
        logger.warn(`Role notification failed: ${(e as Error).message}`);
      }
    }
    return new ServiceResponse(ResponseStatus.Success, `Đã đổi vai trò thành ${roleVi}`, { role }, 200);
  }

  async removeMember(
    projectId: string,
    memberId: string,
    userId: string
  ): Promise<ServiceResponse> {
    if (
      !Types.ObjectId.isValid(projectId) ||
      !Types.ObjectId.isValid(memberId)
    ) {
      return new ServiceResponse(
        ResponseStatus.Failed,
        "Mã dự án hoặc thành viên không hợp lệ",
        null,
        400
      );
    }

    try {
      const project = await Project.findById(projectId);
      if (!project) {
        return new ServiceResponse(
          ResponseStatus.Failed,
          "Không tìm thấy dự án",
          null,
          404
        );
      }
      // chỉ owner mới được quyền gỡ
      const isOwner = project.members.some(
        (m) => m.user_id.equals(userId) && m.role === "owner"
      );
      if (!isOwner) {
        return new ServiceResponse(
          ResponseStatus.Failed,
          "Chỉ chủ dự án được gỡ thành viên",
          null,
          403
        );
      }

      // tìm member
      const memberIndex = project.members.findIndex(
        (m: any) => m.user_id.toString() === memberId
      );
      if (memberIndex === -1) {
        return new ServiceResponse(
          ResponseStatus.Failed,
          "Không tìm thấy thành viên",
          null,
          404
        );
      }

      const member = project.members[memberIndex];
      if (member.role === "owner" || String(project.owner_id) === memberId) {
        return new ServiceResponse(ResponseStatus.Failed, "Không gỡ được chủ dự án khỏi dự án", null, 400);
      }

      // push log trước khi xoá
      member.history.push({
        action: "unshared",
        by: new Types.ObjectId(userId),
        at: new Date(),
      });

      // xoá hẳn member
      project.members.splice(memberIndex, 1);
      await project.save();
      workhubSyncService.schedule(String(project._id)); // thành viên đổi → đồng bộ sang WorkHub

      const sender = await User.findOne({ _id: userId });
      const recipient = await User.findOne({ _id: memberId });
      const who = recipient?.name || recipient?.email || "thành viên";
      await this.logService.createLog({
        project_id: projectId,
        user_id: userId,
        action: "remove_member",
        target_type: "member",
        target_id: memberId,
        level: "info",
        details: { message: `${sender?.name ?? "Chủ dự án"} (${sender?.email ?? ""}) đã gỡ ${who} (${recipient?.email ?? ""}) khỏi dự án ${project.name}` }
      });
      if (recipient) {
        try {
          await notificationService.SocketNotification(recipient.id, "Project Access Removed", `Bạn đã bị gỡ khỏi dự án ${project.name}`);
          await new NotificationServiceImpl().createNotification(recipient.id, userId, "LEAVE THE PROJECT", "Project Access Removed", `Bạn đã bị gỡ khỏi dự án ${project.name}`, "");
        } catch (e) {
          logger.warn(`Remove-member notification failed: ${(e as Error).message}`);
        }
      }
      return new ServiceResponse<any>(ResponseStatus.Success, member.status === "accepted" ? `Đã gỡ ${who} khỏi dự án` : "Đã xoá lời mời", { memberId }, 200);
    } catch (err: any) {
      return new ServiceResponse(
        ResponseStatus.Failed,
        "Lỗi máy chủ, hãy thử lại",
        err.message,
        500
      );
    }
  }

  async leaveProject(
    projectId: string,
    userId: string
  ): Promise<ServiceResponse> {
    if (!Types.ObjectId.isValid(projectId)) {
      return new ServiceResponse(
        ResponseStatus.Failed,
        "Mã dự án không hợp lệ",
        null,
        400
      );
    }

    try {
      const project = await Project.findById(projectId);
      if (!project) {
        return new ServiceResponse(
          ResponseStatus.Failed,
          "Không tìm thấy dự án",
          null,
          404
        );
      }

      // tìm thành viên là chính user
      const memberIndex = project.members.findIndex(
        (m: any) => m.user_id.toString() === userId
      );
      if (memberIndex === -1) {
        return new ServiceResponse(
          ResponseStatus.Failed,
          "Bạn không phải thành viên của dự án này",
          null,
          404
        );
      }

      const member = project.members[memberIndex];

      // không cho owner rời
      if (member.role === "owner") {
        return new ServiceResponse(
          ResponseStatus.Failed,
          "Chủ dự án không rời dự án được: hãy chuyển quyền sở hữu hoặc xoá dự án",
          null,
          403
        );
      }

      // log trước khi xoá
      member.history.push({
        action: "left",
        by: new Types.ObjectId(userId),
        at: new Date(),
      });

      // xoá thành viên
      project.members.splice(memberIndex, 1);
      await project.save();
      workhubSyncService.schedule(String(project._id)); // thành viên đổi → đồng bộ sang WorkHub

      // báo cho chủ dự án (người mời có thể đã rời hoặc bị xoá)
      const owner = await User.findOne({ _id: project.owner_id });
      const recipient = await User.findOne({ _id: userId });
      const who = recipient?.name || recipient?.email || "Một thành viên";
      await this.logService.createLog({
        project_id: projectId,
        user_id: userId,
        action: "leave_project",
        target_id: userId,
        target_type: "member",
        level: "info",
        details: { message: `${who} (${recipient?.email ?? ""}) đã rời dự án ${project.name}` }
      });
      if (owner) {
        try {
          await notificationService.SocketNotification(owner.id, "Member Left Project", `${who} đã rời dự án ${project.name}`);
          await new NotificationServiceImpl().createNotification(owner.id, userId, "LEAVE THE PROJECT", "Member Left Project", `${who} đã rời dự án ${project.name}`, "");
        } catch (e) {
          logger.warn(`Leave notification failed: ${(e as Error).message}`);
        }
      }
      return new ServiceResponse<any>(ResponseStatus.Success, `Bạn đã rời dự án ${project.name}`, { status: "left" }, 200);
    } catch (err: any) {
      return new ServiceResponse(
        ResponseStatus.Failed,
        "Lỗi máy chủ, hãy thử lại",
        err.message,
        500
      );
    }
  }
  /**
 * Tìm kiếm user trong toàn hệ thống (không phụ thuộc project)
 */
  async searchUsers(
    userId: string,
    searchTerm: string
  ): Promise<ServiceResponse<any>> {
    try {
      const trimmedTerm = searchTerm?.trim();

      if (!trimmedTerm || trimmedTerm.length < 2) {
        return new ServiceResponse(
          ResponseStatus.Failed,
          "Nhập ít nhất 2 ký tự để tìm",
          null,
          400
        );
      }

      const users = await User.find({
        _id: { $ne: new mongoose.Types.ObjectId(userId) }, // Loại bỏ chính mình
        system_role: { $ne: "ADMIN" },
        status: { $ne: "INACTIVE" }, // tài khoản bị khoá không mời được
        $or: [
          { name: { $regex: escapeRegex(trimmedTerm), $options: 'i' } },
          { email: { $regex: escapeRegex(trimmedTerm), $options: 'i' } }
        ]
      })
        .select('_id name email avatar_url')
        .limit(20)
        .lean();

      // Format response
      const formattedUsers = users.map(user => ({
        _id: user._id,
        name: user.name || user.email.split('@')[0],
        email: user.email,
        avatar_url: user.avatar_url || null,
        display_name: user.name ? `${user.name} (${user.email})` : user.email
      }));

      return new ServiceResponse(
        ResponseStatus.Success,
        "Users found successfully",
        formattedUsers,
        200
      );

    } catch (err: any) {
      logger.error("Error searching users:", err);
      return new ServiceResponse(
        ResponseStatus.Failed,
        "Lỗi máy chủ, hãy thử lại",
        null, // Không trả về error message cho client
        500
      );
    }
  }
}
