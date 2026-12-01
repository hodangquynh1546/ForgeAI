import { afterAll, beforeAll, describe, expect, it, jest } from "@jest/globals";
import express from "express";
import { AddressInfo } from "net";
import { Server } from "http";

jest.mock("../../../../../internal/model/access_token", () => ({ __esModule: true, default: {} }));
jest.mock("../../../../../internal/model/user", () => ({ __esModule: true, default: {} }));

let server: Server;
let base = "";
const seen: string[] = [];

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  // the Core REST API the tools call back into (loopback), answering as the token's owner
  app.get("/api/projects/myproject", (req, res) => {
    seen.push(String(req.headers.authorization));
    res.json({ data: [{ _id: "p1", name: "Shop", description: "Bán hàng", current_version: "v1" }] });
  });
  app.get("/api/projects/shared", (_req, res) => res.json({ data: [] }));
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.MCP_SELF_URL = base;
  const { default: initMcpRoute } = await import("./route");
  app.use("/mcp", initMcpRoute());
});

afterAll(() => new Promise<void>((done) => server.close(() => done())));

describe("MCP in Core", () => {
  it("refuses requests without a personal token", async () => {
    const res = await fetch(`${base}/mcp/smartspec`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    expect(res.status).toBe(401);
  });

  it("lists tools and runs them with the caller's own token", async () => {
    const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
    const { StreamableHTTPClientTransport } = await import("@modelcontextprotocol/sdk/client/streamableHttp.js");
    const client = new Client({ name: "test", version: "1" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp/smartspec`), {
      requestInit: { headers: { Authorization: "Bearer ssp_test_token" } },
    }));
    const tools = await client.listTools();
    expect(tools.tools.map((t) => t.name)).toEqual(expect.arrayContaining(["smartspec_schema", "smartspec_list_projects", "smartspec_add_usecases"]));

    const result: any = await client.callTool({ name: "smartspec_list_projects", arguments: {} });
    expect(result.isError).toBeFalsy();
    expect(result.content[0].text).toContain('"projectId": "p1"');
    expect(seen).toEqual(["Bearer ssp_test_token"]);
    await client.close();
  });
});
