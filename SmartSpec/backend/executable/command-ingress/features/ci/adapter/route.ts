import express, { NextFunction, Request, Response } from "express";
import { requireAuthorizedUser } from "../../../middlewares/auth";
import { HttpRequest } from "../../../types";
import { onWorkflowCompleted as registerWorkflowHook } from "../../github/domain/webhook";
import { canSeeProject } from "../../work/domain/service";
import { onWorkflowCompleted } from "../domain/github";
import { coverage, getReport, ingestReport, listReports, testcasesWithCodes } from "../domain/service";

const wrap = (fn: (req: HttpRequest, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
  fn(req as HttpRequest, res).catch(next);

const member = async (req: HttpRequest, res: Response): Promise<string | null> => {
  const id = String(req.params.projectId);
  if (await canSeeProject(req.getSubject(), id)) return id;
  res.status(404).json({ success: false, code: "PROJECT_NOT_FOUND" });
  return null;
};

/**
 * `/api/ci` (sprint 13), thành viên dự án (token cá nhân `ssp_` dùng được, để CI gửi báo cáo):
 * - `GET /projects/:projectId/testcase-codes` — mã `TC-XXXXXX` của từng test case (đặt vào tên test tự động).
 * - `POST /projects/:projectId/reports {files:[{name, content}], branch?, sha?, url?}` — CI gửi JUnit XML trực tiếp.
 * - `GET /projects/:projectId/reports`, `GET /reports/:id` — các lần CI báo kết quả.
 * - `GET /projects/:projectId/coverage` — độ phủ theo use case (test case, tự động hoá, đạt/hỏng lần gần nhất).
 * GitHub Actions: artifact JUnit được đọc tự động khi workflow của kho đã liên kết chạy xong.
 */
export default function initCiRoute(): express.Router {
  registerWorkflowHook(onWorkflowCompleted);
  const router = express.Router();
  router.use(requireAuthorizedUser);

  router.get("/projects/:projectId/testcase-codes", wrap(async (req, res) => {
    const id = await member(req, res);
    if (id) res.json({ success: true, data: (await testcasesWithCodes(id)).map((t) => ({ code: t.code, title: t.title, usecaseIds: t.usecaseIds, lineage: t.lineage })) });
  }));

  router.post("/projects/:projectId/reports", wrap(async (req, res) => {
    const id = await member(req, res);
    if (!id) return;
    const files = (Array.isArray(req.body?.files) ? req.body.files : [])
      .filter((f: any) => typeof f?.content === "string").slice(0, 200)
      .map((f: any) => ({ name: String(f.name ?? "report.xml").slice(0, 200), content: f.content }));
    if (!files.length) return void res.status(400).json({ success: false, code: "INVALID_BODY", message: "Cần files: [{name, content}] (JUnit XML)" });
    const r = await ingestReport(id, files, {
      source: "upload", branch: req.body?.branch ? String(req.body.branch) : null, sha: req.body?.sha ? String(req.body.sha) : null,
      url: req.body?.url ? String(req.body.url) : null, uploadedBy: req.getSubject(),
    });
    if (!r) return void res.status(422).json({ success: false, code: "NO_TESTCASES_IN_REPORT", message: "Không tìm thấy <testcase> nào trong báo cáo" });
    res.status(201).json({ success: true, data: r });
  }));

  router.get("/projects/:projectId/reports", wrap(async (req, res) => {
    const id = await member(req, res);
    if (id) res.json({ success: true, data: await listReports(id, Number(req.query.limit) || 30) });
  }));
  router.get("/reports/:reportId", wrap(async (req, res) => {
    const r: any = await getReport(String(req.params.reportId));
    if (!r || !(await canSeeProject(req.getSubject(), String(r.project_id)))) return void res.status(404).json({ success: false, code: "REPORT_NOT_FOUND" });
    res.json({ success: true, data: r });
  }));
  router.get("/projects/:projectId/coverage", wrap(async (req, res) => {
    const id = await member(req, res);
    if (id) res.json({ success: true, data: await coverage(id) });
  }));

  return router;
}
