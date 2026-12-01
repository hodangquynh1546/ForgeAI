import express, { NextFunction, Request, Response } from "express";
import logger from "../../../../../lib/logger";
import { requireDevice } from "../../devices/adapter/route";
import { anthropicError, proxyMessages } from "../domain/proxy";
import { prices } from "../domain/pricing";

/**
 * `/api/ai/proxy/*` — điểm vào kiểu Anthropic cho agent trên máy lập trình viên (token thiết bị `fda_`, gửi qua
 * `Authorization: Bearer` hoặc `x-api-key`). `POST /v1/messages` (cả stream), `POST /v1/messages/count_tokens`,
 * `GET /v1/models`.
 */
export default function initAiProxyRoute(): express.Router {
  const router = express.Router();
  router.use(requireDevice);

  const handle = (path: string) => (req: Request, res: Response, next: NextFunction) => {
    const caller = { userId: (req as any).getSubject(), deviceId: (req as any).deviceId, runHeader: req.header("x-forgeai-run") ?? null };
    proxyMessages(caller, req.headers as Record<string, unknown>, req.body, res, path).catch((e) => {
      logger.error(`[ai-proxy] ${e.message}`);
      if (res.headersSent) return void res.end();
      if (e instanceof Error) return anthropicError(res, 500, "api_error", "ForgeAI: lỗi máy chủ");
      next(e);
    });
  };
  router.post("/v1/messages", handle("/v1/messages"));
  router.post("/v1/messages/count_tokens", handle("/v1/messages/count_tokens"));
  router.get("/v1/models", (_req, res) => {
    res.json({ data: Object.keys(prices()).map((id) => ({ type: "model", id, display_name: id, created_at: "2026-01-01T00:00:00Z" })), has_more: false, first_id: null, last_id: null });
  });
  return router;
}
