import express from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import env from "../../../utils/env";
import { PAT_PREFIX } from "../../../middlewares/auth";
import { SmartSpecClient, buildSmartSpecServer } from "../domain/smartspec.tools";

/**
 * MCP qua HTTP ngay trong Lõi (trước ở ForgeBridge): không trạng thái, mỗi request mang token cá nhân `ssp_…` của người
 * gọi nên mọi công cụ hành động với đúng quyền của người đó. Qua cổng chung: `<địa chỉ ForgeAI>/mcp/smartspec`.
 *   claude mcp add --transport http smartspec https://forgeai.example/mcp/smartspec --header "Authorization: Bearer ssp_…"
 * Công cụ gọi lại REST của chính Lõi qua loopback (MCP_SELF_URL, mặc định http://127.0.0.1:<PORT>).
 */
export default function initMcpRoute(): express.Router {
  const router = express.Router();
  const self = process.env.MCP_SELF_URL || `http://127.0.0.1:${env.PORT}`;

  router.all("/smartspec", async (req, res) => {
    const token = String(req.header("authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!token.startsWith(PAT_PREFIX)) {
      return void res.status(401).json({ jsonrpc: "2.0", error: { code: -32001, message: "Cần token cá nhân (ssp_…) trong header Authorization" }, id: null });
    }
    const server = buildSmartSpecServer(new SmartSpecClient(self, token));
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on("close", () => { void transport.close(); void server.close(); });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (e: any) {
      if (!res.headersSent) res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: e?.message ?? "MCP error" }, id: null });
    }
  });

  return router;
}
