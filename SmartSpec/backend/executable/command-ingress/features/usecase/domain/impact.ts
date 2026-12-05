import { Types } from "mongoose";
import Usecase from "../../../../../internal/model/usecase";
import Testcase from "../../../../../internal/model/testcase";
import UsecaseDiagram from "../../../../../internal/model/usecase_diagram";
import SequenceDiagram from "../../../../../internal/model/sequence_diagram";
import ActivityDiagram from "../../../../../internal/model/activity_diagram";

/**
 * Tác động khi sửa/xoá một use case (hiện trước khi lưu): test case trỏ tới nó, bảng CSDL các test case đó chạm tới,
 * sơ đồ có nhắc tới use case (sơ đồ use case theo tên, tuần tự theo `usecase_ref_id`/tên, hoạt động theo tên) và task
 * bên Công việc (`implementation`, xoá use case thì task bị xoá theo).
 */
export async function usecaseImpact(versionId: string, usecaseId: string) {
  if (!Types.ObjectId.isValid(versionId) || !Types.ObjectId.isValid(usecaseId)) return null;
  const vid = new Types.ObjectId(versionId);
  const uc: any = await Usecase.findOne({ _id: usecaseId, version_id: vid }).select("name lineage_id implementation").lean();
  if (!uc) return null;
  const keys = [String(uc._id), uc.lineage_id && String(uc.lineage_id)].filter(Boolean) as string[];
  const nameRe = new RegExp(`^\\s*${String(uc.name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "i");

  const [testcases, ucd, seq, act] = await Promise.all([
    Testcase.find({ version_id: vid, source_requirement_ids: { $in: keys } }).select("title status database_tables review").lean(),
    UsecaseDiagram.find({ version_id: vid, "usecases.title": nameRe }).select("name").lean(),
    SequenceDiagram.find({ version_id: vid, $or: [{ usecase_ref_id: { $in: keys } }, { name: nameRe }] }).select("name").lean(),
    ActivityDiagram.find({ version_id: vid, name: nameRe }).select("name").lean(),
  ]);
  const tables = Array.from(new Set(testcases.flatMap((t: any) => t.database_tables ?? []))).sort();
  const impl = uc.implementation;
  return {
    usecase: { id: String(uc._id), name: uc.name },
    testcases: testcases.map((t: any) => ({ id: String(t._id), title: t.title, status: t.status ?? "not_executed", needsReview: !!t.review?.needed })),
    tables,
    diagrams: [
      ...ucd.map((d: any) => ({ kind: "usecase", id: String(d._id), name: d.name })),
      ...seq.map((d: any) => ({ kind: "sequence", id: String(d._id), name: d.name })),
      ...act.map((d: any) => ({ kind: "activity", id: String(d._id), name: d.name })),
    ],
    task: impl?.issue_key && !impl.deleted ? { key: impl.issue_key, id: impl.issue_id ?? null, status: impl.status ?? null } : null,
  };
}
