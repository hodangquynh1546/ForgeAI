import { Types } from "mongoose";
import Version from "../../../../../internal/model/version";
import Project from "../../../../../internal/model/project";
import Usecase from "../../../../../internal/model/usecase";
import Testcase from "../../../../../internal/model/testcase";
import Database from "../../../../../internal/model/database";
import { databaseDocument, srsDocument, testPlanDocument } from "../../workhub/domain/design.export";

/**
 * Tài liệu SRS đầy đủ của một phiên bản (Markdown): đặc tả use case theo module, thiết kế CSDL (từ điển dữ liệu + SQL)
 * và kế hoạch kiểm thử. Dùng chung bộ dựng với tài liệu gửi sang WorkHub (design.export.ts); giao diện chuyển sang DOCX/PDF.
 */
export async function buildSrs(versionId: string) {
  if (!Types.ObjectId.isValid(versionId)) return null;
  const version: any = await Version.findById(versionId).select("project_id version_number version_temporary").lean();
  if (!version) return null;
  const vid = version._id;
  const [project, usecases, testcases, dbs]: any[] = await Promise.all([
    Project.findById(version.project_id).select("name").lean(),
    Usecase.find({ version_id: vid }).sort({ createdAt: 1, _id: 1 }).lean(),
    Testcase.find({ version_id: vid }).select("title test_type priority status bug source_requirement_ids").sort({ createdAt: 1, _id: 1 }).lean(),
    Database.find({ version_id: vid }).lean(),
  ]);
  const name = project?.name ?? "Dự án";
  const vnum = `${version.version_number}${version.version_temporary ? " (bản nháp)" : ""}`;
  const ucName = new Map<string, string>();
  for (const u of usecases) for (const k of [u._id, u.lineage_id].filter(Boolean)) ucName.set(String(k), u.name);
  const opts = { standalone: true };
  const parts = [srsDocument(name, vnum, usecases, opts)];
  for (const d of dbs) if ((d.tables ?? []).length) parts.push(databaseDocument(d, ucName, opts));
  if (testcases.length) parts.push(testPlanDocument(name, testcases, ucName, opts));
  const stamp = new Date().toISOString().slice(0, 10);
  const safe = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "du-an";
  return {
    title: `Đặc tả yêu cầu phần mềm: ${name}`,
    projectName: name,
    version: vnum,
    fileName: `SRS-${safe}-v${version.version_number}-${stamp}`,
    counts: { usecases: usecases.length, testcases: testcases.length, tables: dbs.reduce((n: number, d: any) => n + (d.tables?.length ?? 0), 0) },
    markdown: parts.join("\n\n"),
  };
}
