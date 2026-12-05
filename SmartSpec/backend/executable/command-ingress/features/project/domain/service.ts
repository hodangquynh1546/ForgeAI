import { workhubSyncService } from "../../workhub/domain/service";
import { DEMO_PROJECT, seedDemoProject } from './demo';
import { projectQuotaError } from "../../../shared/projectQuota";
import { projectBusyReason } from "../../../shared/projectActivity";
import logger from "../../../../../lib/logger";
import Project from '../../../../../internal/model/project';
import Input from '../../../../../internal/model/input';
import Version from '../../../../../internal/model/version';
import ProjectLog from '../../../../../internal/model/log';
import Usecase from '../../../../../internal/model/usecase';
import Testcase from '../../../../../internal/model/testcase';
import DatabaseModel from '../../../../../internal/model/database';
import { OrchestratorService } from "../../orchestrator/domain/service";
import { UploadedFile } from "express-fileupload";
import { ServiceResponse, ResponseStatus } from '../../../services/serviceResponse';
import mongoose, { Types } from 'mongoose';
import { CreateProjectDto, UpdateProjectDto } from '../adapter/dto';
import { InputService } from '../../orchestrator/domain/InputService';
import { LogService } from '../../log/domain/service';
import User from '../../../../../internal/model/user'
import { purgeProject } from "./purge";

export class ProjectService {
  private logService: LogService;

  constructor(
    private orchestratorService: OrchestratorService,
    private inputService: InputService
  ) {
    this.logService = new LogService();
  }

  async createProject(
    data: CreateProjectDto,
    ownerId: string,
    files: UploadedFile[]
  ): Promise<ServiceResponse<any>> {
    const { name, description, language, rawText } = data;
    const full = await projectQuotaError(String(ownerId));
    if (full) return new ServiceResponse(ResponseStatus.Failed, full, { code: "PROJECT_LIMIT" }, 403);
    const session = await mongoose.startSession();

    try {
      session.startTransaction();

      const newProjectData = {
        name,
        description: (description ?? '').trim(),
        owner_id: ownerId,
        language: language || 'vi-VN',
        members: [{
          user_id: ownerId,
          role: 'owner',
          status: 'accepted',
          invited_by: ownerId,
          invited_at: new Date(),
          responded_at: new Date(),
          history: [{ action: 'accepted', by: ownerId, at: new Date() }]
        }]
      };

      const createdProjects = await Project.create([newProjectData], { session });
      const newProject = createdProjects[0];

      const newVersionData = {
        project_id: newProject._id,
        version_number: 1,
        status: "completed",
        stage: "completed",
        created_by: ownerId
      };
      const createdVersions = await Version.create([newVersionData], { session });
      const newVersion = createdVersions[0];

      newProject.current_version = newVersion._id;
      await newProject.save({ session });

      await session.commitTransaction();

      // Xử lý nền: chỉ khi có đầu vào. Dự án tạo trống thì không có gì để phân tích (trước đây vẫn chạy và treo ở "processing").
      const hasInput = (files?.length ?? 0) > 0 || !!rawText?.trim();
      if (hasInput) this.orchestratorService.run(
        newProject._id.toString(),
        newVersion._id.toString(),
        { files, rawText, mode: "full" },
        newProject.language,
        ownerId
      ).catch(async (err) => {
        const errorMessage = `Lỗi xử lý nền: ${err.message || 'Lỗi không xác định'}`;
        logger.error(`[SERVICE] ${errorMessage} cho version ${newVersion._id}`);
        await Version.findByIdAndUpdate(newVersion._id, { $push: { processing_errors: errorMessage } });
      });

      // Log action
      const owner = await User.findById(ownerId).select("name email").lean();

      await this.logService.createLog({
        user_id: ownerId,
        project_id: newProject._id.toString(),
        action: "create_project",
        target_id: newProject._id.toString(),
        target_type: "project",
        details: {
          after: {
            name: newProject.name,
            description: newProject.description,
            language: newProject.language,
          },
          message: `${owner.name} đã tạo dự án "${newProject.name}"`,
        },
        level: "info",
      });

      return new ServiceResponse(ResponseStatus.Success, 'Project created successfully', newProject, 201);
    } catch (error: any) {
      await session.abortTransaction();
      logger.error("[SERVICE] ❌ Transaction đã được rollback.");
      throw error;
    } finally {
      await session.endSession();
    }
  }

  /** Dự án mẫu có sẵn dữ liệu (không dùng AI). Đã có (chưa xoá) thì trả lại dự án cũ thay vì tạo thêm. */
  async createDemoProject(ownerId: string): Promise<ServiceResponse<any>> {
    const existing: any = await Project.findOne({ owner_id: new Types.ObjectId(ownerId), name: DEMO_PROJECT.name, 'status.is_trashed': { $ne: true } }).select('_id').lean();
    if (existing) return new ServiceResponse(ResponseStatus.Success, 'Đã có dự án mẫu', { _id: existing._id, existing: true }, 200);
    const created = await this.createProject({ ...DEMO_PROJECT, language: 'vi-VN' } as any, ownerId, []);
    if (!created.success) return created;
    const project: any = created.data;
    try {
      const counts = await seedDemoProject(String(project._id), String(project.current_version), ownerId);
      return new ServiceResponse(ResponseStatus.Success, 'Đã tạo dự án mẫu', { _id: project._id, existing: false, counts }, 201);
    } catch (e: any) {
      logger.error(`[SERVICE] seed demo project failed: ${e?.message ?? e}`);
      return new ServiceResponse(ResponseStatus.Success, 'Đã tạo dự án mẫu nhưng chưa nạp đủ dữ liệu', { _id: project._id, existing: false }, 201);
    }
  }

  async getMyProjects(userId: string): Promise<ServiceResponse<any>> {
    const projects = await Project.find({
      owner_id: new Types.ObjectId(userId),
      'status.is_trashed': { $ne: true },
      // RÀNG BUỘC MỚI: Chỉ lấy projects mà user có status accepted
      'members': {
        $elemMatch: {
          user_id: new Types.ObjectId(userId),
          status: 'accepted'
        }
      }
    })
      .populate('owner_id', 'name email avatar_url')
      .populate('members.user_id', 'name email avatar_url')
      .sort({ last_accessed_at: -1, updated_at: -1 })
      .lean();

    return new ServiceResponse(ResponseStatus.Success, 'OK', projects, 200);
  }

  async updateProject(projectId: string, userId: string, data: UpdateProjectDto): Promise<ServiceResponse<any>> {
    // THÊM RÀNG BUỘC: Kiểm tra user có status accepted trong project
    // Đổi tên / mô tả / ngôn ngữ là thiết lập của dự án: chỉ chủ dự án (xoá, khôi phục cũng chỉ chủ dự án).
    const project = await Project.findOne({
      _id: new Types.ObjectId(projectId),
      owner_id: new Types.ObjectId(userId),
      'status.is_trashed': { $ne: true },
      'members': {
        $elemMatch: {
          user_id: new Types.ObjectId(userId),
          status: 'accepted'
        }
      }
    });

    if (!project) {
      return new ServiceResponse(ResponseStatus.Failed, 'Project not found or access denied', null, 404);
    }

    const before = {
      name: project.name,
      description: project.description,
      language: project.language,
    };

    // chỉ các trường được phép; không cho client ghi đè status/owner/members qua đường này
    const otherData: Record<string, unknown> = {};
    for (const key of ['name', 'description', 'language'] as const) {
      if ((data as any)[key] !== undefined) otherData[key] = (data as any)[key];
    }
    Object.assign(project, otherData);

    const updatedProject = await project.save();
    const after = {
      name: updatedProject.name,
      description: updatedProject.description,
      language: updatedProject.language,
    };

    const user = await User.findById(userId).select("name email").lean();

    await this.logService.createLog({
      user_id: userId,
      project_id: projectId,
      action: "update_project",
      target_id: projectId,
      target_type: "project",
      details: { before, after, message: `${user.name} đã cập nhật dự án ${project.name}` },
      level: "info",
    });

    return new ServiceResponse(ResponseStatus.Success, 'Project updated successfully', updatedProject, 200);
  }

  async deleteProject(projectId: string, userId: string) {
    // THÊM RÀNG BUỘC: Chỉ owner có status accepted mới được xóa
    const project = await Project.findOne({
      _id: projectId,
      owner_id: new Types.ObjectId(userId),
      'members': {
        $elemMatch: {
          user_id: new Types.ObjectId(userId),
          status: 'accepted'
        }
      }
    });

    if (!project) return null;

    // Claude (MCP) hoặc lượt AI chạy task đang làm trong dự án → không cho xoá giữa chừng
    const busy = await projectBusyReason(projectId);
    if (busy) return { busy };

    if (!project.status || project.status.is_trashed === false) {
      if (!project.status) {
        project.status = {
          is_trashed: true,
          trashed_at: new Date(),
          delete_after_days: 30,
        };
      } else {
        project.status.is_trashed = true;
        project.status.trashed_at = new Date();
      }

      await project.save();
      workhubSyncService.projectTrashed(projectId); // dự án WorkHub → lưu trữ (chỉ đọc)

      const user = await User.findById(userId).select("name email").lean();

      await this.logService.createLog({
        user_id: userId,
        project_id: projectId,
        action: "delete_project",
        target_id: projectId,
        target_type: "project",
        details: { message: `${user.name} đã xoá dự án ${project.name}` },
        level: "info",
      });

      return true;
    }

    // đã ở thùng rác → xoá vĩnh viễn toàn bộ dữ liệu của dự án (trước chỉ xoá nhập liệu/phiên bản/nhật ký, để sót phần còn lại)
    const purged = await purgeProject(project._id);
    logger.info(`[project] xoá vĩnh viễn ${project._id}: ${JSON.stringify(purged)}`);

    return true;
  }

  async restoreProject(projectId: string, userId: string): Promise<ServiceResponse<null>> {
    // THÊM RÀNG BUỘC: Chỉ owner có status accepted mới được restore
    const project = await Project.findOne({
      _id: new Types.ObjectId(projectId),
      owner_id: new Types.ObjectId(userId),
      'status.is_trashed': true,
      'members': {
        $elemMatch: {
          user_id: new Types.ObjectId(userId),
          status: 'accepted'
        }
      }
    });

    if (!project) {
      return new ServiceResponse(ResponseStatus.Failed, 'Project not found, not trashed, or access denied', null, 404);
    }

    if (project.status) {
      project.status.is_trashed = false;
      project.status.trashed_at = null;
    }

    await project.save();
    workhubSyncService.projectRestored(projectId); // mở lại dự án WorkHub

    const user = await User.findById(userId).select("name email").lean();

    await this.logService.createLog({
      user_id: userId,
      project_id: projectId,
      action: "restore_project",
      target_id: projectId,
      target_type: "project",
      details: { message: `${user.name} đã khôi phục dự án ${project.name}` },
      level: "info",
    });

    return new ServiceResponse(ResponseStatus.Success, 'Project restored successfully', null, 200);
  }

  async getRecentProjects(userId: string): Promise<ServiceResponse<any>> {
    const projects = await Project.find({
      'status.is_trashed': { $ne: true },
      // RÀNG BUỘC MỚI: Chỉ lấy projects mà user có status accepted
      'members': {
        $elemMatch: {
          user_id: new Types.ObjectId(userId),
          status: 'accepted'
        }
      }
    })
      .sort({ last_accessed_at: -1 })
      .limit(5)
      .lean();

    return new ServiceResponse(ResponseStatus.Success, 'OK', projects, 200);
  }

  /**
   * Số liệu tóm tắt cho thẻ dự án ở trang chủ (một lần gọi cho mọi dự án của người dùng):
   * use case, test case (đạt/đã chạy), bảng CSDL của phiên bản hiện tại và tiến độ công việc
   * (use case đã có task, task xong) theo `usecase.implementation`.
   */
  async getProjectSummaries(userId: string): Promise<ServiceResponse<any>> {
    const uid = new Types.ObjectId(userId);
    const projects = await Project.find({
      'status.is_trashed': { $ne: true },
      members: { $elemMatch: { user_id: uid, status: 'accepted' } },
    }).select('_id current_version').lean();
    if (!projects.length) return new ServiceResponse(ResponseStatus.Success, 'OK', {}, 200);

    // Dự án chưa có current_version: lấy phiên bản mới nhất
    const missing = projects.filter((p: any) => !p.current_version).map((p: any) => p._id);
    const latest = new Map<string, any>();
    if (missing.length) {
      const rows = await Version.aggregate([
        { $match: { project_id: { $in: missing } } },
        { $sort: { created_at: -1, _id: -1 } },
        { $group: { _id: '$project_id', v: { $first: '$_id' } } },
      ]);
      rows.forEach((r: any) => latest.set(String(r._id), r.v));
    }
    const versionOf = new Map<string, any>();
    projects.forEach((p: any) => {
      const v = p.current_version || latest.get(String(p._id));
      if (v) versionOf.set(String(p._id), new Types.ObjectId(String(v)));
    });
    const versionIds = Array.from(versionOf.values());

    const [ucRows, tcRows, dbRows] = await Promise.all([
      Usecase.aggregate([
        { $match: { version_id: { $in: versionIds } } },
        {
          $group: {
            _id: '$version_id',
            total: { $sum: 1 },
            tasks: { $sum: { $cond: [{ $and: [{ $ifNull: ['$implementation.issue_key', false] }, { $ne: ['$implementation.deleted', true] }] }, 1, 0] } },
            done: { $sum: { $cond: [{ $and: [{ $eq: ['$implementation.status', 'DONE'] }, { $ne: ['$implementation.deleted', true] }] }, 1, 0] } },
          },
        },
      ]),
      Testcase.aggregate([
        { $match: { version_id: { $in: versionIds } } },
        {
          $group: {
            _id: '$version_id',
            total: { $sum: 1 },
            passed: { $sum: { $cond: [{ $eq: ['$status', 'passed'] }, 1, 0] } },
            executed: { $sum: { $cond: [{ $in: ['$status', ['passed', 'failed', 'blocked']] }, 1, 0] } },
            failed: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } },
            review: { $sum: { $cond: [{ $eq: ['$review.needed', true] }, 1, 0] } },
          },
        },
      ]),
      DatabaseModel.aggregate([
        { $match: { version_id: { $in: versionIds } } },
        { $group: { _id: '$version_id', tables: { $sum: { $size: { $ifNull: ['$tables', []] } } } } },
      ]),
    ]);
    const byV = (rows: any[]) => new Map(rows.map((r: any) => [String(r._id), r]));
    const uc = byV(ucRows), tc = byV(tcRows), db = byV(dbRows);
    const out: Record<string, any> = {};
    for (const [pid, v] of Array.from(versionOf.entries())) {
      const k = String(v);
      const u: any = uc.get(k) || {}, t: any = tc.get(k) || {}, d: any = db.get(k) || {};
      out[pid] = {
        usecases: u.total || 0,
        tasks: u.tasks || 0,
        tasksDone: u.done || 0,
        testcases: t.total || 0,
        passed: t.passed || 0,
        executed: t.executed || 0,
        failed: t.failed || 0,
        review: t.review || 0,
        tables: d.tables || 0,
      };
    }
    return new ServiceResponse(ResponseStatus.Success, 'OK', out, 200);
  }

  async getSharedProjects(userId: string): Promise<ServiceResponse<any>> {
    const projects = await Project.find({
      owner_id: { $ne: new Types.ObjectId(userId) },
      'status.is_trashed': { $ne: true },
      // RÀNG BUỘC MỚI: Chỉ lấy projects mà user có status accepted
      'members': {
        $elemMatch: {
          user_id: new Types.ObjectId(userId),
          status: 'accepted'
        }
      }
    })
      .populate('owner_id', 'name email avatar_url')
      .populate('members.user_id', 'name email avatar_url')
      .sort({ last_accessed_at: -1 })
      .lean();

    return new ServiceResponse(ResponseStatus.Success, 'OK', projects, 200);
  }

  async getVersionStatus(versionId: string, userId: string): Promise<ServiceResponse<any>> {
    const version = await Version.findById(versionId).lean();
    if (!version) {
      return new ServiceResponse(ResponseStatus.Failed, 'Version not found', null, 404);
    }
    const project: any = await Project.findById(version.project_id).lean();
    // Chỉ thành viên đã nhận lời mời mới xem được (trước đây ai đăng nhập cũng đọc được phiên bản và dự án của người khác)
    const isMember = project?.members?.some((m: any) => String(m.user_id) === String(userId) && m.status === "accepted");
    if (!isMember) {
      return new ServiceResponse(ResponseStatus.Failed, 'Access denied', null, 403);
    }

    return new ServiceResponse(ResponseStatus.Success, 'OK', {
      status: version.status,
      stage: version.stage,
      progress: version.progress,
      version,
      project
    }, 200);
  }

  async getProjectDetail(projectId: string, userId: string): Promise<ServiceResponse<any>> {
    const project = await Project.findById(projectId)
      .populate("owner_id", "name email avatar_url")
      .populate("members.user_id", "name email avatar_url");

    if (!project) {
      return new ServiceResponse(ResponseStatus.Failed, 'Project not found', null, 404);
    }

    // THÊM RÀNG BUỘC: Kiểm tra user có status accepted trong project
    const userMember = project.members.find((m: any) =>
      (m.user_id._id.toString() === userId || m.user_id.toString() === userId) &&
      m.status === "accepted"
    );

    if (!userMember) {
      throw { status: 403, message: "You do not have access to this project." };
    }

    // Nếu chưa có version => tạo Version 1
    if (!project.current_version) {
      const newVersion = await Version.create({
        project_id: project._id,
        version_number: 1,
        created_by: userId,
        status: "completed",
        affects_requirement: false,
        pending_conflicts: [],
        processing_errors: [],
      });

      project.current_version = newVersion._id;
      await project.save();

      await ProjectLog.create({
        project_id: project._id,
        version_id: newVersion._id,
        user_id: userId,
        action: "create_version",
        target_id: newVersion._id,
        target_type: "version",
        affects_requirement: false,
        details: { message: "Tự tạo phiên bản đầu tiên của dự án" },
      });
    }

    // Lấy danh sách versions (metadata) - bao gồm pending_conflicts để frontend có thể check
    const versions = await Version.find({ project_id: project._id })
      .select("_id version_number status created_at updated_at pending_conflicts")
      .sort({ version_number: -1 })
      .lean();
    
    // Populate usecases trong conflicts cho tất cả versions
    if (versions && versions.length > 0) {
      // Collect tất cả usecase IDs từ tất cả conflicts trong tất cả versions
      const allUsecaseIds: Types.ObjectId[] = [];
      versions.forEach((version: any) => {
        if (version.pending_conflicts && Array.isArray(version.pending_conflicts)) {
          version.pending_conflicts.forEach((conflict: any) => {
            if (conflict.items && Array.isArray(conflict.items)) {
              conflict.items.forEach((item: any) => {
                const itemId = item?._id || item?.id || item;
                if (itemId && Types.ObjectId.isValid(itemId)) {
                  const objId = new Types.ObjectId(itemId);
                  // Avoid duplicates
                  if (!allUsecaseIds.some(id => id.toString() === objId.toString())) {
                    allUsecaseIds.push(objId);
                  }
                }
              });
            }
          });
        }
      });

      // Fetch tất cả usecases một lần
      if (allUsecaseIds.length > 0) {
        const usecases = await Usecase.find({
          _id: { $in: allUsecaseIds }
        }).lean();

        // Tạo map để lookup nhanh
        const usecaseMap = new Map();
        usecases.forEach((uc: any) => {
          usecaseMap.set(uc._id.toString(), uc);
        });

        // Populate conflicts cho tất cả versions
        versions.forEach((version: any) => {
          if (version.pending_conflicts && Array.isArray(version.pending_conflicts)) {
            version.pending_conflicts = version.pending_conflicts.map((conflict: any) => {
              const populatedItems = (conflict.items || []).map((item: any) => {
                const itemId = item?._id || item?.id || item;
                const itemIdStr = itemId ? (itemId.toString ? itemId.toString() : String(itemId)) : null;
                
                if (itemIdStr && usecaseMap.has(itemIdStr)) {
                  return usecaseMap.get(itemIdStr);
                }
                
                // Fallback: return original item if not found
                return item;
              });

              return {
                ...conflict,
                items: populatedItems
              };
            });
          }
        });
      }
    }

    // Lấy current version (đầy đủ tất cả field)
    const currentVersion = await Version.findById(project.current_version).lean();

    let inputs: any[] = [];

    if (currentVersion) {
      inputs = await Input.find({ version_id: currentVersion._id }).sort({ created_at: 1 }).lean();
      
      // Populate usecases trong conflicts nếu có
      if (currentVersion.pending_conflicts && currentVersion.pending_conflicts.length > 0) {
        // Collect tất cả usecase IDs từ conflicts
        const usecaseIds: Types.ObjectId[] = [];
        currentVersion.pending_conflicts.forEach((conflict: any) => {
          if (conflict.items && Array.isArray(conflict.items)) {
            conflict.items.forEach((item: any) => {
              const itemId = item?._id || item?.id || item;
              if (itemId && Types.ObjectId.isValid(itemId)) {
                usecaseIds.push(new Types.ObjectId(itemId));
              }
            });
          }
        });

        // Fetch tất cả usecases một lần
        if (usecaseIds.length > 0) {
          const usecases = await Usecase.find({
            _id: { $in: usecaseIds }
          }).lean();

          // Tạo map để lookup nhanh
          const usecaseMap = new Map();
          usecases.forEach((uc: any) => {
            usecaseMap.set(uc._id.toString(), uc);
          });

          // Populate conflicts với usecase objects
          currentVersion.pending_conflicts = (currentVersion.pending_conflicts || []).map((conflict: any) => {
            const populatedItems = (conflict.items || []).map((item: any) => {
              const itemId = item?._id || item?.id || item;
              const itemIdStr = itemId ? (itemId.toString ? itemId.toString() : String(itemId)) : null;
              
              if (itemIdStr && usecaseMap.has(itemIdStr)) {
                return usecaseMap.get(itemIdStr);
              }
              
              // Fallback: return original item if not found
              return item;
            });

            return {
              ...conflict,
              items: populatedItems
            };
          }) as any;
        }
      }
    }

    // Lấy logs của current version
    const logs = await ProjectLog.find({
      project_id: project._id,
      version_id: currentVersion?._id,
    })
      .populate("user_id", "name email avatar_url")
      .sort({ created_at: 1 })
      .lean();

    // Enrich logs với input metadata
    const chatLogs = logs.map((log: any) => {
      const input = log.input_id
        ? inputs.find((i: any) => i._id.toString() === log.input_id.toString())
        : null;

      return {
        ...log,
        input_meta: input
          ? { id: input._id, name: input.name, type: input.type }
          : null,
        output_meta: null, // Output model đã bị xóa
      };
    });

    const resultData = {
      project: project.toObject(),
      current_version: currentVersion,
      versions,
      inputs,
      outputs: [], // Output model đã bị xóa
      chatLogs,
    };

    return new ServiceResponse(ResponseStatus.Success, 'OK', resultData, 200);
  }

  async getDeleteProjects(userId: string): Promise<ServiceResponse<any>> {
    try {
      const projects = await Project.find({
        owner_id: new Types.ObjectId(userId),
        'status.is_trashed': true,
        // RÀNG BUỘC MỚI: Chỉ lấy projects mà user có status accepted
        'members': {
          $elemMatch: {
            user_id: new Types.ObjectId(userId),
            status: 'accepted'
          }
        }
      })
        .populate('owner_id', 'name email avatar_url')
        .populate('members.user_id', 'name email avatar_url')
        .sort({ 'status.trashed_at': -1 })
        .lean();

      return new ServiceResponse(ResponseStatus.Success, 'Fetched trashed projects successfully', projects, 200);
    } catch (error) {
      throw error;
    }
  }

  async getAllProjectsForAdmin(): Promise<ServiceResponse<any>> {
    try {
      const projects = await Project.find()
        .populate('owner_id', 'name email avatar_url')
        .populate('members.user_id', 'name email avatar_url')
        .sort({ updated_at: -1 })
        .lean();

      const formattedProjects = projects.map((project: any) => ({
        id: project._id,
        name: project.name,
        description: project.description,
        language: project.language,
        owner: project.owner_id ? {
          id: project.owner_id._id,
          name: project.owner_id.name,
          email: project.owner_id.email,
          avatar: project.owner_id.avatar_url
        } : null,
        members: (project.members ?? []).map((m: any) => ({
          id: m.user_id?._id ?? m.user_id, name: m.user_id?.name, email: m.user_id?.email, role: m.role, status: m.status,
        })),
        trashedAt: project.status?.trashed_at ?? null,
        memberCount: project.members?.length || 0,
        acceptedMembers: project.members?.filter((m: any) => m.status === 'accepted').length || 0,
        pendingMembers: project.members?.filter((m: any) => m.status === 'pending').length || 0,
        isTrashed: project.status?.is_trashed || false,
        createdAt: project.created_at,
        updatedAt: project.updated_at,
        lastAccessedAt: project.last_accessed_at,
      }));

      return new ServiceResponse(
        ResponseStatus.Success,
        "Fetched all projects for admin successfully",
        formattedProjects,
        200
      );
    } catch (error) {
      logger.error("[SERVICE] Error fetching all projects for admin:", error);
      return new ServiceResponse(
        ResponseStatus.Failed,
        "Failed to retrieve all projects",
        null,
        500
      );
    }
  }
}