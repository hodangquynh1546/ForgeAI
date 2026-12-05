import logger from "../../../../../lib/logger";
import { Request, Response, NextFunction } from 'express';
import { BaseController } from '../../../shared/base-controller';
import { handleServiceResponse } from '../../../services/httpHandlerResponse';
import { ServiceResponse, ResponseStatus } from '../../../services/serviceResponse';
import { validate } from 'class-validator';
import { plainToClass } from 'class-transformer';
import { HttpRequest } from "../../../types";
import { InviteMemberByEmailDto } from '../adapter/dto';
import { ShareProjectService } from '../domain/service';
import env from '../../../utils/env';

/** Link trong email (GET, mở bằng trình duyệt): về trang Dự án kèm kết quả thay vì một trang JSON. */
function redirectAfterEmailLink(res: Response, kind: 'accepted' | 'rejected', result: ServiceResponse<any>) {
  const ok = result.success;
  // encodeURIComponent (không dùng URLSearchParams): vue-router không đổi "+" thành dấu cách
  const q = `invite=${ok ? kind : 'error'}&message=${encodeURIComponent(result.message ?? '')}`;
  res.redirect(303, `${String(env.CLIENT_URL).replace(/\/$/, '')}/dashboard?${q}`);
}

export class ShareProjectController extends BaseController {
  constructor(private service: ShareProjectService) {
    super();
  }

  /**
   * Mời thành viên vào dự án
   * POST /api/projects/:projectId/members/invite
   */
  public inviteMember = async (req: HttpRequest, res: Response, next: NextFunction) => {
    await this.execWithTryCatchBlock(req, res, next, async () => {
      const subId = req.getSubject();
      if (!subId) {
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, 'Unauthorized', null, 401), res);
        return;
      }
      const dto = plainToClass(InviteMemberByEmailDto, req.body);

      const errors = await validate(dto);
      if (errors.length > 0) {
        const errorMessages = errors.map(e => Object.values(e.constraints || {})).flat().join('; ');
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, errorMessages, null, 400), res);
        return;
      }

      const { projectId } = req.params;

      // Gọi service mới với email
      const result = await this.service.inviteMemberByEmail(projectId, subId, dto.email, dto.role);
      logger.info(result);
      handleServiceResponse(result, res);
    });
  };

  /**
   * Lấy tất cả invites của project
   * GET /api/projects/:projectId/members/invites
   */
  public getProjectInvites = async (req: HttpRequest, res: Response, next: NextFunction) => {
    await this.execWithTryCatchBlock(req, res, next, async () => {
      const userId = (req as any).getSubject?.();
      if (!userId) {
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, 'Unauthorized', null, 401), res);
        return;
      }

      const { projectId } = req.params;
      const result = await this.service.getProjectInvites(projectId, userId);
      handleServiceResponse(result, res);
    });
  };
  /**
   * Lấy tất cả invites mà user nhận được
   * GET /api/users/me/invites
   */
  public getUserInvites = async (req: HttpRequest, res: Response, next: NextFunction) => {
    await this.execWithTryCatchBlock(req, res, next, async () => {
      const userId = req.getSubject();
      if (!userId) {
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, 'Unauthorized', null, 401), res);
        return;
      }

      const result = await this.service.getUserInvites(userId);
      handleServiceResponse(result, res);
    });
  }

  /**
   * Chấp nhận invite vào project
   * POST /api/projects/:projectId/members/:memberId/accept
   */
  public acceptInvite = async (req: HttpRequest, res: Response, next: NextFunction) => {
    await this.execWithTryCatchBlock(req, res, next, async () => {
      const userId = typeof req.getSubject === "function" ? req.getSubject() : req.params.memberId;
      if (!userId) {
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, 'Unauthorized', null, 401), res);
        return;
      }
      const { projectId } = req.params;
      const token = (req.query.token as string) || (req.body.token as string);
      if (!token) {
        const missing = new ServiceResponse(ResponseStatus.Failed, "Link mời thiếu mã xác nhận", null, 400);
        if (req.method === 'GET') return redirectAfterEmailLink(res, 'accepted', missing);
        handleServiceResponse(missing, res);
        return;
      }
      const result = await this.service.acceptInvite(projectId, userId, token);
      if (req.method === 'GET') return redirectAfterEmailLink(res, 'accepted', result);
      handleServiceResponse(result, res);
    });
  };

  /**
   * Từ chối lời mời vào project
   * POST /api/projects/:projectId/members/:memberId/reject
   */
  public rejectInvite = async (req: HttpRequest, res: Response, next: NextFunction) => {
    await this.execWithTryCatchBlock(req, res, next, async () => {
      const userId = typeof req.getSubject === "function" ? req.getSubject() : req.params.memberId;
      if (!userId) {
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, 'Unauthorized', null, 401), res);
        return;
      }
      const { projectId } = req.params;
      const token = (req.query.token as string) || (req.body.token as string);
      if (!token) {
        const missing = new ServiceResponse(ResponseStatus.Failed, "Link mời thiếu mã xác nhận", null, 400);
        if (req.method === 'GET') return redirectAfterEmailLink(res, 'accepted', missing);
        handleServiceResponse(missing, res);
        return;
      }
      const result = await this.service.rejectInvite(projectId, userId, token);
      if (req.method === 'GET') return redirectAfterEmailLink(res, 'rejected', result);
      handleServiceResponse(result, res);
    });
  };

  public changeMemberRole = async (req: HttpRequest, res: Response, next: NextFunction) => {
    await this.execWithTryCatchBlock(req, res, next, async () => {
      const userId = req.getSubject();
      const { projectId, memberId } = req.params;
      const result = await this.service.changeMemberRole(projectId, memberId, userId, req.body?.role);
      handleServiceResponse(result, res);
    });
  };

  public cancelInvite = async (req: HttpRequest, res: Response, next: NextFunction) => {
    await this.execWithTryCatchBlock(req, res, next, async () => {
      const userId = req.getSubject();
      if (!userId) {
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, 'Unauthorized', null, 401), res);
        return;
      }

      const { projectId, memberId } = req.params;
      const result = await this.service.cancelInvite(projectId, memberId, userId);
      handleServiceResponse(result, res);
    });
  }

  public removeMember = async (req: HttpRequest, res: Response, next: NextFunction) => {
    await this.execWithTryCatchBlock(req, res, next, async () => {
      const userId = req.getSubject();
      if (!userId) {
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, 'Unauthorized', null, 401), res);
        return;
      }

      const { projectId, memberId } = req.params;
      const result = await this.service.removeMember(projectId, memberId, userId);
      handleServiceResponse(result, res);
    });
  };

  /**
 * Thành viên rời khỏi dự án
 * POST /api/projects/:projectId/leave
 */
  public leaveProject = async (req: HttpRequest, res: Response, next: NextFunction) => {
    await this.execWithTryCatchBlock(req, res, next, async () => {
      const userId = req.getSubject();
      if (!userId) {
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, "Unauthorized", null, 401), res);
        return;
      }

      const { projectId } = req.params;
      const result = await this.service.leaveProject(projectId, userId);
      handleServiceResponse(result, res);
    });
  };
  /**
 * Tìm kiếm user trong hệ thống (có thể kèm thông tin member trong project)
 * GET /api/projects/:projectId/members/search?q=searchTerm
 */
  /**
  * Tìm kiếm user toàn hệ thống
  * GET /api/users/search?q=searchTerm
  */
  public searchUsers = async (req: HttpRequest, res: Response, next: NextFunction) => {
    await this.execWithTryCatchBlock(req, res, next, async () => {
      const userId = req.getSubject();
      if (!userId) {
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, 'Unauthorized', null, 401), res);
        return;
      }

      const searchTerm = req.query.q as string;

      if (!searchTerm || searchTerm.trim() === '') {
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, 'Search term is required', null, 400), res);
        return;
      }

      const result = await this.service.searchUsers(userId, searchTerm.trim());
      handleServiceResponse(result, res);
    });
  };
}