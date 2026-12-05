import { Types } from "mongoose";
import ActivityDiagram from "../../../../../internal/model/activity_diagram";
import AiCopilotChat from "../../../../../internal/model/ai_copilot_chat";
import AiRun from "../../../../../internal/model/ai_run";
import CiReport from "../../../../../internal/model/ci_report";
import Database from "../../../../../internal/model/database";
import DeployError from "../../../../../internal/model/deploy_error";
import DeploySetting from "../../../../../internal/model/deploy_setting";
import Deployment from "../../../../../internal/model/deployment";
import Input from "../../../../../internal/model/input";
import ProjectLog from "../../../../../internal/model/log";
import Preview from "../../../../../internal/model/preview";
import Project from "../../../../../internal/model/project";
import Release from "../../../../../internal/model/release";
import SequenceDiagram from "../../../../../internal/model/sequence_diagram";
import Testcase from "../../../../../internal/model/testcase";
import Usecase from "../../../../../internal/model/usecase";
import UsecaseDiagram from "../../../../../internal/model/usecase_diagram";
import Version from "../../../../../internal/model/version";
import WorkDesignDoc from "../../../../../internal/model/work_design_doc";
import EntityRevision from "../../../../../internal/model/entity_revision";
import SpecComment from "../../../../../internal/model/spec_comment";

/**
 * Xoá vĩnh viễn một dự án đã ở thùng rác: mọi dữ liệu gắn `project_id` (đặc tả, sơ đồ, CSDL, test case, nhập liệu,
 * nhật ký, chat AI, lượt chạy AI, báo cáo CI, phát hành/deploy/lỗi, tài liệu thiết kế đã đẩy) rồi chính dự án. Đi thẳng vào collection để KHÔNG
 * chạy hook đồng bộ (xoá use case sẽ kéo theo xoá task ở Công việc): dự án ở Công việc giữ trạng thái lưu trữ.
 * Không xoá `api_usages` (lịch sử chi phí AI cần cho báo cáo quản trị).
 */
const MODELS = [
  Usecase, Testcase, UsecaseDiagram, ActivityDiagram, SequenceDiagram, Database, Preview, Input, ProjectLog, AiCopilotChat,
  AiRun, CiReport, Release, Deployment, DeployError, DeploySetting, WorkDesignDoc, EntityRevision, SpecComment, Version,
] as const;

export async function purgeProject(projectId: string | Types.ObjectId): Promise<Record<string, number>> {
  const id = new Types.ObjectId(String(projectId));
  const counts: Record<string, number> = {};
  for (const m of MODELS) {
    const r = await (m as any).collection.deleteMany({ project_id: id });
    if (r.deletedCount) counts[(m as any).collection.collectionName] = r.deletedCount;
  }
  await Project.collection.deleteOne({ _id: id });
  return counts;
}
