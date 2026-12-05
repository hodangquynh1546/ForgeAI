import { Request, Response, NextFunction } from 'express';
import { HttpRequest } from "../../../types";
import { BaseController } from '../../../shared/base-controller';
import { ProjectService } from '../domain/service';
import { handleServiceResponse } from '../../../services/httpHandlerResponse';
import { ServiceResponse, ResponseStatus } from '../../../services/serviceResponse';
import { validate } from 'class-validator';
import { plainToClass } from 'class-transformer';
import { CreateProjectDto, UpdateProjectDto } from '../adapter/dto';
import { UploadedFile } from "express-fileupload";

export class ProjectController extends BaseController {
  // Chỉ giữ lại service được inject qua constructor, xóa các khai báo thừa
  constructor(private service: ProjectService) {
    super();
  }

  // Chuyển tất cả các phương thức thành arrow function `public myMethod = async (...) => { ... }`
  // để giải quyết triệt để lỗi `this` context

  public getMyProjects = async (req: HttpRequest, res: Response, next: NextFunction) => {
    await this.execWithTryCatchBlock(req, res, next, async (req: HttpRequest, res: Response) => {
      const userId = req.getSubject();
      if (!userId) {
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, 'Unauthorized', null, 401), res);
        return;
      }
      const result = await this.service.getMyProjects(userId);
      handleServiceResponse(result, res);
    });
  };

  public createProject = async (req: HttpRequest, res: Response, next: NextFunction) => {
    await this.execWithTryCatchBlock(req, res, next, async (req: HttpRequest, res: Response) => {
      const ownerId = req.getSubject();
      if (!ownerId) {
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, 'Unauthorized', null, 401), res);
        return;
      }

      const dto = plainToClass(CreateProjectDto, req.body);
      const errors = await validate(dto);
      if (errors.length > 0) {
        const errorMessages = errors.map(e => Object.values(e.constraints || {})).flat().join('; ');
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, errorMessages, null, 400), res);
        return;
      }

      let files: UploadedFile[] = [];
      if (req.files && req.files.files) {
        files = Array.isArray(req.files.files) ? req.files.files : [req.files.files];
      }

      const result = await this.service.createProject(dto, ownerId, files);
      handleServiceResponse(result, res);
    });
  };

  public createDemoProject = async (req: HttpRequest, res: Response, next: NextFunction) => {
    await this.execWithTryCatchBlock(req, res, next, async (req: HttpRequest, res: Response) => {
      const ownerId = req.getSubject();
      if (!ownerId) {
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, 'Unauthorized', null, 401), res);
        return;
      }
      handleServiceResponse(await this.service.createDemoProject(ownerId), res);
    });
  };

  public updateProject = async (req: HttpRequest, res: Response, next: NextFunction) => {
    await this.execWithTryCatchBlock(req, res, next, async (req: HttpRequest, res: Response) => {
      const userId = req.getSubject();
      if (!userId) {
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, 'Unauthorized', null, 401), res);
        return;
      }
      const projectId = req.params.projectId;

      const dto = plainToClass(UpdateProjectDto, req.body);
      const errors = await validate(dto, { skipMissingProperties: true });
      if (errors.length > 0) {
        const errorMessages = errors.map(e => Object.values(e.constraints || {})).flat().join('; ');
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, errorMessages, null, 400), res);
        return;
      }

      const result = await this.service.updateProject(projectId, userId, dto);
      handleServiceResponse(result, res);
    });
  };

  deleteProject = async (req: Request & { getSubject?: () => string }, res: Response, next: NextFunction) => {
    return this.execWithTryCatchBlock(req as any, res, next, async (_req, _res) => {
      const userId = req.getSubject?.();
      if (!userId) {
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, 'Unauthorized', null, 401), res);
        return;
      }

      const projectId = req.params.projectId;
      if (!projectId) {
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, 'Project ID is required', null, 400), res);
        return;
      }

      const deleted = await this.service.deleteProject(projectId, userId);
      if (!deleted) {
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, 'Project not found or access denied', null, 404), res);
        return;
      }
      if (typeof deleted === 'object' && deleted.busy) {
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, deleted.busy, null, 409), res);
        return;
      }
      handleServiceResponse(new ServiceResponse(ResponseStatus.Success, "Project deleted successfully", null, 204), res);
    });
  };

  public restoreProject = async (req: HttpRequest, res: Response, next: NextFunction) => {
    await this.execWithTryCatchBlock(req, res, next, async (req: HttpRequest, res: Response) => {
      const userId = req.getSubject();
      if (!userId) {
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, 'Unauthorized', null, 401), res);
        return;
      }
      const projectId = req.params.projectId;
      const result = await this.service.restoreProject(projectId, userId);
      handleServiceResponse(result, res);
    });
  };

  public getRecentProjects = async (req: HttpRequest, res: Response, next: NextFunction) => {
    await this.execWithTryCatchBlock(req, res, next, async (req: HttpRequest, res: Response) => {
      const userId = req.getSubject();
      if (!userId) {
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, 'Unauthorized', null, 401), res);
        return;
      }
      const result = await this.service.getRecentProjects(userId);
      handleServiceResponse(result, res);
    });
  };

  public getProjectSummaries = async (req: HttpRequest, res: Response, next: NextFunction) => {
    await this.execWithTryCatchBlock(req, res, next, async (req: HttpRequest, res: Response) => {
      const userId = req.getSubject();
      if (!userId) {
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, 'Unauthorized', null, 401), res);
        return;
      }
      handleServiceResponse(await this.service.getProjectSummaries(userId), res);
    });
  };

  public getSharedProjects = async (req: HttpRequest, res: Response, next: NextFunction) => {
    await this.execWithTryCatchBlock(req, res, next, async (req: HttpRequest, res: Response) => {
      const userId = req.getSubject();
      if (!userId) {
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, 'Unauthorized', null, 401), res);
        return;
      }
      const result = await this.service.getSharedProjects(userId);
      handleServiceResponse(result, res);
    });
  };

  public getProjectDetail = async (req: HttpRequest, res: Response, next: NextFunction) => {
    await this.execWithTryCatchBlock(req, res, next, async (req: HttpRequest, res: Response) => {
      const projectId = req.params.projectId;
      const userId = req.getSubject();
      if (!userId) {
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, 'Unauthorized', null, 401), res);
        return;
      }
      const result = await this.service.getProjectDetail(projectId, userId);
      handleServiceResponse(result, res);
    });
  };

  public getVersionStatus = async (req: HttpRequest, res: Response, next: NextFunction) => {
    await this.execWithTryCatchBlock(req, res, next, async (req: HttpRequest, res: Response) => {
      const { versionId } = req.params;
      const userId = req.getSubject();
      if (!userId) {
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, 'Unauthorized', null, 401), res);
        return;
      }
      const result = await this.service.getVersionStatus(versionId, userId);
      handleServiceResponse(result, res);
    });
  };
  public getAllProjectsForAdmin = async (req: HttpRequest, res: Response, next: NextFunction) => {
    await this.execWithTryCatchBlock(req, res, next, async (req: HttpRequest, res: Response) => {
      // 🔐 Kiểm tra quyền admin
      const userId = req.getSubject();
      if (!userId) {
        handleServiceResponse(
          new ServiceResponse(ResponseStatus.Failed, "Unauthorized", null, 401),
          res
        );
        return;
      }

      // (Tuỳ chọn) kiểm tra role admin nếu User có field roles
      // const user = await User.findById(userId);
      // if (!user || !user.roles?.includes('admin')) {
      //   handleServiceResponse(
      //     new ServiceResponse(ResponseStatus.Failed, "Access denied", null, 403),
      //     res
      //   );
      //   return;
      // }

      const result = await this.service.getAllProjectsForAdmin();
      handleServiceResponse(result, res);
    });
  };

  public getDeleteProjects = async (req: HttpRequest, res: Response, next: NextFunction) => {
    await this.execWithTryCatchBlock(req, res, next, async (req: HttpRequest, res: Response) => {
      const userId = req.getSubject();
      if (!userId) {
        handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, 'Unauthorized', null, 401), res);
        return;
      }

      // Gọi service và nhận về ServiceResponse
      const result = await this.service.getDeleteProjects(userId);

      // Chuyển tiếp kết quả cho handler
      handleServiceResponse(result, res);
    });
  };

  // public getAllProjectsForAdmin = async (req: HttpRequest, res: Response, next: NextFunction) => {
  //   await this.execWithTryCatchBlock(req, res, next, async (req: HttpRequest, res: Response) => {
  //     // 🔐 Kiểm tra quyền admin
  //     const userId = req.getSubject();
  //     if (!userId) {
  //       handleServiceResponse(
  //         new ServiceResponse(ResponseStatus.Failed, "Unauthorized", null, 401),
  //         res
  //       );
  //       return;
  //     }

  //     // (Tuỳ chọn) kiểm tra role admin nếu User có field roles
  //     // const user = await User.findById(userId);
  //     // if (!user || !user.roles?.includes('admin')) {
  //     //   handleServiceResponse(
  //     //     new ServiceResponse(ResponseStatus.Failed, "Access denied", null, 403),
  //     //     res
  //     //   );
  //     //   return;
  //     // }

  //     const result = await this.service.getAllProjectsForAdmin();
  //     handleServiceResponse(result, res);
  //   });
  // };

  // public suggestRelations = async (req: HttpRequest, res: Response, next: NextFunction) => {
  //   await this.execWithTryCatchBlock(req, res, next, async (req: HttpRequest, res: Response) => {
  //     const { versionId } = req.params;
  //     const userId = req.getSubject();
  //     if (!userId) {
  //       handleServiceResponse(new ServiceResponse(ResponseStatus.Failed, 'Unauthorized', null, 401), res);
  //       return;
  //     }
  //     // Gọi service và trả về response ngay lập tức
  //     const result = await this.service.suggestRelations(versionId);
  //     handleServiceResponse(result, res);
  //   });
  // };
}