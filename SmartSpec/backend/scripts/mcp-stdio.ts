/**
 * MCP "smartspec" qua stdio (Claude Code/Desktop chạy cục bộ, không cần mở cổng). Cấu hình:
 *   { "mcpServers": { "smartspec": { "command": "npx", "args": ["ts-node", "--transpile-only", "<repo>/SmartSpec/backend/scripts/mcp-stdio.ts"],
 *       "env": { "SMARTSPEC_URL": "https://forgeai.example", "SMARTSPEC_TOKEN": "ssp_…" } } } }
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { SmartSpecClient, buildSmartSpecServer } from "../executable/command-ingress/features/mcp/domain/smartspec.tools";

const server = buildSmartSpecServer(new SmartSpecClient(process.env.SMARTSPEC_URL ?? "http://localhost:8000", process.env.SMARTSPEC_TOKEN ?? ""));
server.connect(new StdioServerTransport()).catch((e) => {
  console.error(e);
  process.exit(1);
});
