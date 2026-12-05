import logger from "../../../../../lib/logger";
import { complete as aiComplete } from "../../ai_gateway/domain/gateway";
import { ApiKeyService } from "../../orchestrator/domain/ApiKeyService";
import { UsecaseService } from "../../usecase/domain/service";
import { TestcaseService } from "../../testcase/domain/service";
import { DatabaseCoreService } from "../../database/domain/DatabaseCoreService";
import { ProjectService } from "../../project/domain/service";
import Version from "../../../../../internal/model/version";
import Usecase from "../../../../../internal/model/usecase";
import Testcase from "../../../../../internal/model/testcase";
import Database from "../../../../../internal/model/database";
import AICopilotChat from "../../../../../internal/model/ai_copilot_chat";
import Project from "../../../../../internal/model/project";
import User from "../../../../../internal/model/user";
import { VersionService } from "../../version/domain/service";
import { LogService } from "../../log/domain/service";
import { AuthError } from "../../auth/domain/errors";
import { AIAction, describeAction, normalizeAction, parseActions, pickFields, validateAction } from "./actions";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface ProjectContext {
  usecases: any[];
  testcases: any[];
  database: any;
  requirements: any[];
}

export class AICopilotService {
  private apiKeyService = new ApiKeyService();
  private usecaseService = new UsecaseService();
  private testcaseService = new TestcaseService();
  private databaseService = new DatabaseCoreService();
  private versionService = new VersionService();
  private logService = new LogService();

  /**
   * Chat with AI Copilot
   */
  async chat(
    projectId: string,
    versionId: string | null,
    message: string,
    context: any[] = [],
    conversationHistory: ChatMessage[] = [],
    userId: string | null = null
  ): Promise<{ content: string; actions?: AIAction[] }> {
    // Load project data
    const projectData = await this.loadProjectData(projectId, versionId);

    // Build context prompt
    const contextPrompt = this.buildContextPrompt(projectData, context);

    // Build conversation prompt
    const conversationPrompt = this.buildConversationPrompt(
      message,
      contextPrompt,
      conversationHistory
    );

    // Giữ nguyên văn bản (cleanJsonResponse sẽ cắt mất các khối đề xuất)
    const r = await aiComplete({ feature: "ai_copilot", userId: userId ?? null, projectId, prompt: conversationPrompt, maxTokens: 16000 });
    const response = r.text;
    const actions = parseActions(response);

    return {
      content: response,
      actions: actions.length > 0 ? actions : undefined,
    };
  }

  /**
   * Chat with AI Copilot (Streaming)
   */
  async chatStream(
    projectId: string,
    versionId: string | null,
    message: string,
    context: any[] = [],
    conversationHistory: ChatMessage[] = [],
    onChunk: (chunk: string) => void,
    userId: string | null = null
  ): Promise<{ actions: AIAction[] }> {
    // Load project data
    const projectData = await this.loadProjectData(projectId, versionId);

    // Build context prompt
    const contextPrompt = this.buildContextPrompt(projectData, context);

    // Build conversation prompt
    const conversationPrompt = this.buildConversationPrompt(
      message,
      contextPrompt,
      conversationHistory
    );

    let full = "";
    await this.callGeminiStream(conversationPrompt, (chunk) => {
      full += chunk;
      onChunk(chunk);
    }, projectId, userId);
    return { actions: parseActions(full) };
  }

  /**
   * Áp dụng một đề xuất của Trợ lý AI sau khi người dùng bấm "Áp dụng".
   * Ghi qua đúng các service mà người dùng sửa tay đang dùng: phiên bản đã chốt tự tạo bản nháp mới (id bị clone,
   * nên mã mục được ánh xạ lại), có bản ghi thay đổi chờ duyệt, nhật ký, realtime và đồng bộ Công việc.
   * Người xem bị chặn ở `guardProjectResources` (POST ghi).
   */
  async applyAction(projectId: string, versionId: string | null, raw: any, userId: string): Promise<any> {
    const action = normalizeAction(raw);
    if (!action) throw new AuthError(400, "INVALID_ACTION", "Đề xuất không hợp lệ: chỉ hỗ trợ tạo/sửa/xoá use case hoặc test case");
    const errors = validateAction(action);
    if (errors.length) throw new AuthError(400, "INVALID_ACTION", errors.join("; "));
    if (!versionId) throw new AuthError(400, "VERSION_REQUIRED", "Hãy chọn phiên bản trước khi áp dụng đề xuất");
    const version: any = await Version.findById(versionId).lean();
    if (!version || String(version.project_id) !== String(projectId)) throw new AuthError(404, "VERSION_NOT_FOUND", "Không tìm thấy phiên bản trong dự án này");
    const project: any = await Project.findById(projectId).select("status").lean();
    if (project?.status?.is_trashed) throw new AuthError(409, "PROJECT_TRASHED", "Dự án đang ở thùng rác");

    const data = pickFields(action.target, action.data);
    let name = "";
    let result: any;
    if (action.target === "usecase") {
      if (action.type === "create") {
        const dup = await Usecase.findOne({ version_id: versionId, name: String(data.name).trim() }).select("_id").lean();
        if (dup) throw new AuthError(409, "DUPLICATE", `Phiên bản đã có use case tên "${data.name}"`);
        if (!data.actor) data.actor = { name: "Người dùng" };
        result = await this.usecaseService.addUsecaseToVersion(versionId, userId, data as any);
        name = data.name;
      } else {
        const uc: any = await Usecase.findOne({ _id: action.targetId, version_id: versionId }).lean();
        if (!uc) throw new AuthError(404, "NOT_FOUND", "Use case không thuộc phiên bản đang xem (có thể đã bị xoá hoặc đổi phiên bản)");
        name = data.name ?? uc.name;
        if (action.type === "update") {
          const { _id, project_id, version_id, lineage_id, implementation, createdAt, updatedAt, __v, ...current } = uc; // eslint-disable-line @typescript-eslint/no-unused-vars
          result = await this.usecaseService.updateUsecaseInVersion(versionId, String(uc._id), userId, { ...current, ...data } as any);
        } else {
          result = await this.usecaseService.deleteUsecaseFromVersion(versionId, String(uc._id), userId);
        }
      }
      if (result && result.success === false) throw new AuthError(result.statusCode ?? 400, "APPLY_FAILED", String(result.message ?? "Không áp dụng được"));
    } else if (action.type === "create") {
      let target = String(versionId);
      let ucMap: Map<string, string> | undefined;
      if (version.version_temporary === false) {
        const bumped: any = await this.versionService.bumpVersion(target, userId, "minor");
        if (!bumped?.data?.newVersion) throw new Error(bumped?.message || "Không tạo được bản nháp mới từ phiên bản đã chốt");
        target = String(bumped.data.newVersion._id);
        ucMap = bumped.data.idMaps?.usecaseMap;
      }
      const ids: string[] = Array.isArray(data.source_requirement_ids) ? data.source_requirement_ids.map(String) : [];
      data.source_requirement_ids = ids.map((id) => ucMap?.get(id) ?? id);
      const saved = await this.testcaseService.saveTestCases(String(projectId), target, [{ ...data, test_type: data.test_type ?? "integration", priority: data.priority ?? "medium", status: "not_executed" }], userId);
      result = { versionId: target, testcase: Array.isArray(saved) ? saved[0] : saved };
      name = data.title;
    } else {
      const tc: any = await Testcase.findOne({ _id: action.targetId, project_id: projectId, version_id: versionId }).select("_id title").lean();
      if (!tc) throw new AuthError(404, "NOT_FOUND", "Test case không thuộc phiên bản đang xem (có thể đã bị xoá hoặc đổi phiên bản)");
      name = data.title ?? tc.title;
      result = action.type === "update"
        ? await this.testcaseService.updateTestCase(String(tc._id), data, userId)
        : await this.testcaseService.deleteTestCase(userId, String(tc._id));
    }

    // Bản nháp mà thay đổi đã đi vào (phiên bản đã chốt → bản nháp mới nhất của dự án)
    const latest: any = version.version_temporary === false
      ? await Version.findOne({ project_id: projectId, version_temporary: true }).sort({ created_at: -1, _id: -1 }).select("_id version_number").lean()
      : version;
    const who: any = await User.findById(userId).select("name").lean();
    await this.logService.createLog({
      project_id: projectId, user_id: userId, action: "generate_output", target_id: String(latest?._id ?? versionId),
      target_type: action.target === "usecase" ? "requirement_model" : "testcases", version_number: latest?.version_number ?? version.version_number,
      affects_requirement: action.target === "usecase", level: "info", performed_by_ai: true,
      details: { message: `${who?.name ?? "Một thành viên"} đã áp dụng đề xuất của Trợ lý AI: ${describeAction(action, name)}` },
    } as any).catch((e: any) => logger.warn(`copilot log failed: ${e?.message ?? e}`));

    return {
      message: `Đã ${describeAction(action, name)}`,
      versionId: String(latest?._id ?? versionId),
      bumped: version.version_temporary === false,
      versionNumber: latest?.version_number ?? version.version_number,
    };
  }

  /**
   * Analyze project for inconsistencies
   */
  async analyzeProject(
    projectId: string,
    versionId: string | null,
    options: { includeSuggestions?: boolean } = {},
    userId: string | null = null
  ): Promise<any> {
    const projectData = await this.loadProjectData(projectId, versionId);

    const analysisPrompt = this.buildAnalysisPrompt(projectData, options);

    const response = await this.callGemini(analysisPrompt, projectId, userId);

    try {
      return JSON.parse(this.cleanJsonResponse(response));
    } catch {
      return { analysis: response, issues: [] };
    }
  }

  /**
   * Get project data summary
   */
  async getProjectSummary(
    projectId: string,
    versionId: string | null
  ): Promise<any> {
    const projectData = await this.loadProjectData(projectId, versionId);

    return {
      usecases: {
        count: projectData.usecases.length,
        items: projectData.usecases.map((uc: any) => ({
          id: uc._id || uc.id,
          name: uc.name,
          goal: uc.goal,
        })),
      },
      testcases: {
        count: projectData.testcases.length,
        items: projectData.testcases.map((tc: any) => ({
          id: tc._id || tc.id,
          title: tc.title,
          test_type: tc.test_type,
        })),
      },
      database: {
        tables: projectData.database?.tables?.length || 0,
        tables_list: projectData.database?.tables?.map((t: any) => t.name) || [],
      },
      requirements: {
        count: projectData.requirements.length,
      },
    };
  }

  // Private methods

  private async loadProjectData(
    projectId: string,
    versionId: string | null
  ): Promise<ProjectContext> {
    const data: ProjectContext = {
      usecases: [],
      testcases: [],
      database: null,
      requirements: [],
    };

    try {
      // Load use cases from version
      if (versionId) {
        const version = await Version.findById(versionId).lean();
        // versionId đến từ body: phải thuộc đúng dự án trên URL (đã kiểm tra quyền), không đọc chéo dự án khác
        if (version && String(version.project_id) !== String(projectId)) throw new AuthError(404, "VERSION_NOT_FOUND", "Không tìm thấy phiên bản trong dự án này");
        if (version) {
          const usecases = await Usecase.find({ version_id: version._id }).lean();
          data.usecases = usecases;
          data.requirements = usecases;
        }
      }

      // Load test cases
      const testcasesQuery: any = { project_id: projectId };
      if (versionId) {
        testcasesQuery.version_id = versionId;
      }
      data.testcases = await Testcase.find(testcasesQuery).lean();

      // Load database
      if (versionId) {
        const database = await Database.findOne({
          project_id: projectId,
          version_id: versionId
        }).lean();
        if (database) {
          data.database = database;
        }
      }
    } catch (error) {
      if (error instanceof AuthError) throw error;
      logger.error("Error loading project data:", error);
    }

    return data;
  }

  private buildContextPrompt(
    projectData: ProjectContext,
    context: any[]
  ): string {
    const clip = (v: unknown, n = 160) => String(v ?? "").replace(/\s+/g, " ").slice(0, n);
    const ucs = projectData.usecases;
    const tcs = projectData.testcases;
    const tables = projectData.database?.tables ?? [];
    let prompt = "## Project Context\n\n";
    prompt += `Use cases: ${ucs.length} · Test cases: ${tcs.length} · Database tables: ${tables.length}\n\n`;

    // Danh sách gọn để AI dùng đúng mã khi đề xuất sửa/xoá (giới hạn để không vượt ngữ cảnh)
    if (ucs.length) {
      prompt += "### Use cases (id | name | priority | actor | #main_flow steps)\n";
      prompt += ucs.slice(0, 200).map((u: any) => `- ${u._id} | ${clip(u.name, 120)} | ${u.priority ?? ""} | ${clip(u.actor?.name, 40)} | ${(u.main_flow ?? []).length}`).join("\n") + "\n\n";
    }
    if (tcs.length) {
      prompt += "### Test cases (id | title | type | priority | status | use case ids)\n";
      prompt += tcs.slice(0, 200).map((t: any) => `- ${t._id} | ${clip(t.title, 120)} | ${t.test_type ?? ""} | ${t.priority ?? ""} | ${t.status ?? ""} | ${(t.source_requirement_ids ?? []).join(",")}`).join("\n") + "\n\n";
    }
    if (tables.length) {
      prompt += "### Database tables\n" + tables.slice(0, 60).map((t: any) => `- ${t.name}(${(t.columns ?? []).map((c: any) => c.name).slice(0, 15).join(", ")})`).join("\n") + "\n\n";
    }

    // Chi tiết đầy đủ của các mục người dùng chọn làm ngữ cảnh
    if (context.length > 0) {
      prompt += "### Selected items (full detail)\n";
      for (const ctx of context.slice(0, 10)) {
        const id = String(ctx.id ?? "");
        const item =
          ctx.type === "testcase" ? tcs.find((t: any) => String(t._id) === id)
          : ctx.type === "table" ? tables.find((t: any) => String(t._id ?? t.name) === id || t.name === ctx.name)
          : ucs.find((u: any) => String(u._id) === id);
        if (!item) {
          prompt += `- ${ctx.type}: ${ctx.name} (ID: ${id})\n`;
          continue;
        }
        const { implementation, bug, execution_history, audit, ...rest } = item as any; // eslint-disable-line @typescript-eslint/no-unused-vars
        prompt += `#### ${ctx.type} ${id}\n${JSON.stringify(rest).slice(0, 6000)}\n\n`;
      }
    }
    return prompt;
  }

  private buildConversationPrompt(
    message: string,
    contextPrompt: string,
    history: ChatMessage[]
  ): string {
    return `You are the AI assistant of ForgeAI, a software requirements platform. You help the user understand and improve
the project's use cases, test cases and database design. Answer in the user's language (Vietnamese by default), concise, with markdown.

${contextPrompt}
## Proposing changes
You cannot change data yourself. When the user asks to create, update or delete a use case or test case (or clearly
wants it), explain briefly, then add ONE fenced block per change using the language tag \`forgeai-action\`:

\`\`\`forgeai-action
{"type":"create|update|delete","target":"usecase|testcase","targetId":"<24-char id from the lists above, for update/delete>","summary":"<one short line in the user's language>","data":{...}}
\`\`\`

Rules:
- Only targets "usecase" and "testcase". For the database, explain in text only.
- targetId MUST be an id from the lists above; never invent ids. For "update", put only the fields that change in data.
- Use case data fields: name, description, goal, business_reason, priority (low|medium|high), actor {"name"}, preconditions [string],
  main_flow [{"step":1,"actor":"...","action":"...","expected_result":"..."}] (required, at least one step, for create),
  alternative_flows [{"id":"A1","at_step":2,"condition":"...","system_response":"..."}], exceptions [{"id":"E1","at_step":2,"description":"...","system_response":"..."}],
  postconditions [string], rules [{"id":"R1","description":"..."}].
- Test case data fields: title (required), description, test_type (unit|integration|api|ui|performance|security), priority (low|medium|high|critical),
  preconditions [string], steps [{"step_number":1,"action":"...","expected_immediate_result":"..."}] (required, for create),
  expected_results {"business_level":"..."}, source_requirement_ids [use case ids it tests], database_tables [table names].
- At most 5 blocks per answer. Do not put blocks for questions that only need an explanation.
- The user reviews each proposal and clicks "Áp dụng". A finalized version automatically gets a new draft version.

## Conversation History:
${history.map((msg) => `${msg.role}: ${msg.content}`).join("\n")}

## User Message:
${message}

## Your Response:`;
  }

  private buildAnalysisPrompt(
    projectData: ProjectContext,
    options: any
  ): string {
    return `Analyze the following project data for inconsistencies, errors, and improvement opportunities.

Project Data:
${JSON.stringify(projectData, null, 2)}

Provide analysis in JSON format:
{
  "issues": [
    {
      "type": "error|warning|suggestion",
      "severity": "high|medium|low",
      "description": "...",
      "location": "...",
      "suggestion": "..."
    }
  ],
  "summary": "...",
  "recommendations": [...]
}`;
  }

  /** Mọi lệnh gọi của Copilot đi qua Cổng AI của Lõi (Claude, key theo nhóm, ghi mức dùng theo dự án). */
  private async callGemini(prompt: string, projectId?: string, userId?: string | null): Promise<string> {
    const r = await aiComplete({ feature: "ai_copilot", userId: userId ?? null, projectId: projectId ?? null, prompt, maxTokens: 16000 });
    return this.cleanJsonResponse(r.text);
  }

  private async callGeminiStream(
    prompt: string,
    onChunk: (chunk: string) => void,
    projectId?: string,
    userId?: string | null
  ): Promise<void> {
    await aiComplete({ feature: "ai_copilot", userId: userId ?? null, projectId: projectId ?? null, prompt, maxTokens: 16000, onText: onChunk });
  }


  private cleanJsonResponse(text: string): string {
    if (!text) return "";

    // Remove markdown code blocks
    text = text.replace(/```json\n?/g, "").replace(/```\n?/g, "");

    // Try to extract JSON if wrapped in text
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      return jsonMatch[0];
    }

    return text.trim();
  }

  // Chat Sessions CRUD
  async getChatSessions(projectId: string, userId: string) {
    try {
      const chats = await AICopilotChat.find({
        project_id: projectId,
        user_id: userId,
        is_archived: false,
      })
        .sort({ updated_at: -1 })
        .lean();
      return chats;
    } catch (error: any) {
      logger.error("Error getting chat sessions:", error);
      throw new Error("Failed to get chat sessions");
    }
  }

  async createChatSession(
    projectId: string,
    userId: string,
    versionId: string | null,
    title: string,
    messages: any[],
    contextItems: any[]
  ) {
    try {
      const chat = new AICopilotChat({
        project_id: projectId,
        user_id: userId,
        version_id: versionId,
        title,
        messages,
        context_items: contextItems,
      });
      await chat.save();
      return chat.toObject();
    } catch (error: any) {
      logger.error("Error creating chat session:", error);
      throw new Error("Failed to create chat session");
    }
  }

  async getChatSession(projectId: string, chatId: string, userId: string) {
    try {
      const chat = await AICopilotChat.findOne({
        _id: chatId,
        project_id: projectId,
        user_id: userId,
      }).lean();
      return chat;
    } catch (error: any) {
      logger.error("Error getting chat session:", error);
      throw new Error("Failed to get chat session");
    }
  }

  async updateChatSession(
    projectId: string,
    chatId: string,
    userId: string,
    updates: {
      title?: string;
      messages?: any[];
      contextItems?: any[];
      is_archived?: boolean;
      is_pinned?: boolean;
    }
  ) {
    try {
      const chat = await AICopilotChat.findOneAndUpdate(
        {
          _id: chatId,
          project_id: projectId,
          user_id: userId,
        },
        {
          $set: {
            ...(updates.title && { title: updates.title }),
            ...(updates.messages && { messages: updates.messages }),
            ...(updates.contextItems && { context_items: updates.contextItems }),
            ...(updates.is_archived !== undefined && { is_archived: updates.is_archived }),
            ...(updates.is_pinned !== undefined && { is_pinned: updates.is_pinned }),
            updated_at: new Date(),
          },
        },
        { new: true }
      ).lean();
      return chat;
    } catch (error: any) {
      logger.error("Error updating chat session:", error);
      throw new Error("Failed to update chat session");
    }
  }

  async deleteChatSession(projectId: string, chatId: string, userId: string) {
    try {
      await AICopilotChat.findOneAndDelete({
        _id: chatId,
        project_id: projectId,
        user_id: userId,
      });
    } catch (error: any) {
      logger.error("Error deleting chat session:", error);
      throw new Error("Failed to delete chat session");
    }
  }
}
