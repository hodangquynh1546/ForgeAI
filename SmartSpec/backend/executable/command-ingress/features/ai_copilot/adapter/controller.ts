import { AuthError } from "../../auth/domain/errors";
import logger from "../../../../../lib/logger";
import { Request, Response } from "express";
import { AICopilotService } from "../domain/service";
import { AiGatewayError } from "../../ai_gateway/domain/gateway";

/** Người gọi (middleware `requireAuthorizedUser` gắn `req.getSubject`; trước đây đọc `req.user` vốn không bao giờ có). */
const userOf = (req: Request): string | null => {
  const fn = (req as any).getSubject;
  return typeof fn === "function" ? String(fn.call(req)) : null;
};
/** Lỗi của Cổng AI (tắt AI, ngoài dự án được phép, chạm giới hạn, hết hạn mức…) giữ mã trạng thái và code riêng. */
const sendError = (res: Response, error: any, fallback: string) => {
  if (error instanceof AiGatewayError) return res.status(error.status).json({ error: error.message, code: error.code });
  if (error instanceof AuthError) return res.status(error.status).json({ error: error.message, message: error.message, code: error.code });
  logger.error(fallback, error);
  return res.status(500).json({ error: error?.message || fallback });
};

export class AICopilotController {
  private service: AICopilotService;

  constructor() {
    this.service = new AICopilotService();
  }

  // Chat Sessions CRUD
  getChatSessions = async (req: Request, res: Response) => {
    try {
      const { projectId } = req.params;
      const userId = userOf(req);
      
      if (!userId) {
        return res.status(401).json({ error: "User not authenticated" });
      }

      const chats = await this.service.getChatSessions(projectId, userId);
      res.json({ data: chats });
    } catch (error: any) {
      logger.error("Error getting chat sessions:", error);
      res.status(500).json({ error: error.message || "Failed to get chat sessions" });
    }
  };

  createChatSession = async (req: Request, res: Response) => {
    try {
      const { projectId } = req.params;
      const { versionId, title, messages, contextItems } = req.body;
      const userId = userOf(req);
      
      if (!userId) {
        return res.status(401).json({ error: "User not authenticated" });
      }

      const chat = await this.service.createChatSession(
        projectId,
        userId,
        versionId || null,
        title || "New Chat",
        messages || [],
        contextItems || []
      );
      res.status(201).json({ data: chat });
    } catch (error: any) {
      logger.error("Error creating chat session:", error);
      res.status(500).json({ error: error.message || "Failed to create chat session" });
    }
  };

  getChatSession = async (req: Request, res: Response) => {
    try {
      const { projectId, chatId } = req.params;
      const userId = userOf(req);
      
      if (!userId) {
        return res.status(401).json({ error: "User not authenticated" });
      }

      const chat = await this.service.getChatSession(projectId, chatId, userId);
      if (!chat) {
        return res.status(404).json({ error: "Chat session not found" });
      }
      res.json({ data: chat });
    } catch (error: any) {
      logger.error("Error getting chat session:", error);
      res.status(500).json({ error: error.message || "Failed to get chat session" });
    }
  };

  updateChatSession = async (req: Request, res: Response) => {
    try {
      const { projectId, chatId } = req.params;
      const { title, messages, contextItems, is_archived, is_pinned } = req.body;
      const userId = userOf(req);
      
      if (!userId) {
        return res.status(401).json({ error: "User not authenticated" });
      }

      const chat = await this.service.updateChatSession(
        projectId,
        chatId,
        userId,
        { title, messages, contextItems, is_archived, is_pinned }
      );
      if (!chat) {
        return res.status(404).json({ error: "Chat session not found" });
      }
      res.json({ data: chat });
    } catch (error: any) {
      logger.error("Error updating chat session:", error);
      res.status(500).json({ error: error.message || "Failed to update chat session" });
    }
  };

  deleteChatSession = async (req: Request, res: Response) => {
    try {
      const { projectId, chatId } = req.params;
      const userId = userOf(req);
      
      if (!userId) {
        return res.status(401).json({ error: "User not authenticated" });
      }

      await this.service.deleteChatSession(projectId, chatId, userId);
      res.json({ message: "Chat session deleted successfully" });
    } catch (error: any) {
      logger.error("Error deleting chat session:", error);
      res.status(500).json({ error: error.message || "Failed to delete chat session" });
    }
  };

  chat = async (req: Request, res: Response) => {
    try {
      const { projectId } = req.params;
      const userId = userOf(req);
      const message = req.body?.message;
      const versionId = req.body?.versionId;
      const context = req.body?.context || [];
      const conversationHistory = req.body?.conversationHistory || [];
      const stream = !!req.body?.stream;

      if (!message || typeof message !== "string" || !message.trim()) {
        return res.status(400).json({ error: "Message is required" });
      }

      // Stream (SSE). CORS do middleware chung đặt, không ghi đè ở đây.
      if (stream) {
        res.setHeader("Content-Type", "text/event-stream");
        res.setHeader("Cache-Control", "no-cache");
        res.setHeader("Connection", "keep-alive");
        try {
          const { actions } = await this.service.chatStream(projectId, versionId || null, message, context, conversationHistory, (chunk: string) => {
            if (chunk) res.write(`data: ${JSON.stringify({ content: chunk })}\n\n`);
          }, userId);
          // Đề xuất thao tác tách ở máy chủ (khối ```forgeai-action), gửi kèm sự kiện kết thúc
          res.write(`data: ${JSON.stringify({ done: true, actions })}\n\n`);
        } catch (error: any) {
          if (!(error instanceof AiGatewayError)) logger.error("Streaming error:", error);
          res.write(`data: ${JSON.stringify({ error: error.message || "Internal server error", code: error.code })}\n\n`);
        }
        res.end();
        return;
      }

      const result = await this.service.chat(projectId, versionId || null, message, context, conversationHistory, userId);
      res.json(result);
    } catch (error: any) {
      sendError(res, error, "AI Copilot chat error");
    }
  };

  applyAction = async (req: Request, res: Response) => {
    try {
      const { projectId } = req.params;
      const { versionId, action } = req.body ?? {};
      const userId = userOf(req);
      if (!userId) return res.status(401).json({ error: "User not authenticated" });
      const result = await this.service.applyAction(projectId, versionId || null, action, userId);
      res.json({ success: true, data: result });
    } catch (error: any) {
      sendError(res, error, "AI Copilot action error");
    }
  };

  getProjectSummary = async (req: Request, res: Response) => {
    try {
      const { projectId } = req.params;
      const { versionId } = req.query;

      const summary = await this.service.getProjectSummary(
        projectId,
        (versionId as string) || null
      );

      res.json(summary);
    } catch (error: any) {
      logger.error("AI Copilot summary error:", error);
      res.status(500).json({ error: error.message || "Internal server error" });
    }
  };

  analyzeProject = async (req: Request, res: Response) => {
    try {
      const { projectId } = req.params;
      const { versionId, ...options } = req.body;

      const analysis = await this.service.analyzeProject(projectId, versionId || null, options, userOf(req));
      res.json(analysis);
    } catch (error: any) {
      sendError(res, error, "AI Copilot analysis error");
    }
  };
}
