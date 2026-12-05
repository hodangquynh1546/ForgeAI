import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { openDb } from "../src/db.js";
import { Store } from "../src/store.js";
import { SyncEngine, type SyncInput } from "../src/sync.js";
import { WorkHubError, type WorkHubClient } from "../src/workhub.js";
import { encrypt } from "../src/crypto.js";
import { config } from "../src/config.js";
import { contentHash, toIssueContent, type SsUsecase } from "../src/mapper.js";

/**
 * SyncEngine với WorkHub giả: mỗi lệnh gọi được ghi lại, câu trả lời lấy từ bảng `routes`
 * ("METHOD /path" → hàm, `:id` khớp mọi đoạn). Không có route → 404 như WorkHub.
 * Lời gọi sang SmartSpec (fetch) cũng bị chặn và ghi lại.
 */
type Call = { pat: string; method: string; path: string; body?: any };
type Handler = (body: any, m: string[]) => any;

let calls: Call[];
let routes: Record<string, Handler>;
let ssCalls: { url: string; body: any }[];
let store: Store;
let engine: SyncEngine;

const cfg = { ...config, secret: "test-secret" };

function fakeWorkhub(): WorkHubClient {
  return {
    async call(pat: string, method: string, path: string, body?: unknown) {
      calls.push({ pat, method, path, body });
      for (const [k, h] of Object.entries(routes)) {
        const [m, p] = k.split(" ");
        if (m !== method) continue;
        const re = new RegExp("^" + p.replace(/:[a-z]+/gi, "([^/]+)") + "$");
        const hit = path.match(re);
        if (hit) {
          const out = h(body, hit.slice(1));
          if (out instanceof Error) throw out;
          return out;
        }
      }
      throw new WorkHubError(404, "NOT_FOUND", `no route ${method} ${path}`);
    },
    async connect(input: { email: string }) {
      return { token: `pat-${input.email}`, tokenId: "tok-1", user: { id: `wh-${input.email}`, email: input.email, fullName: "Người thử" }, registered: false };
    },
  } as unknown as WorkHubClient;
}

function linkUser(ssUserId: string, email: string) {
  store.saveUser({ ss_user_id: ssUserId, wh_user_id: `wh-${email}`, email, full_name: email, token_enc: encrypt(`pat-${email}`, cfg.secret), token_id: null });
}

function linkProject(ssProjectId = "p1", owner = "u-owner") {
  store.saveProject({ ss_project_id: ssProjectId, owner_ss_user_id: owner, wh_workspace_id: "ws1", wh_team_id: "t1", wh_project_id: "whp1", wh_project_key: "PRJ" });
}

const uc = (key: string, extra: Partial<SsUsecase> = {}): SsUsecase => ({ key, name: `Use case ${key}`, priority: "medium", context: { module: "Tài khoản" }, ...extra });

function trackUsecase(u: SsUsecase, issueId: string) {
  store.upsertEntity({ ss_project_id: "p1", kind: "usecase", ss_key: u.key, wh_issue_id: issueId, wh_key: `PRJ-${issueId}`, content_hash: contentHash(toIssueContent(u)) });
  store.setSpec("p1", "usecase", u.key, u);
}

const input = (usecases: SsUsecase[], extra: Partial<SyncInput> = {}): SyncInput => ({
  actorSsUserId: "u-owner",
  project: { id: "p1", name: "Dự án thử" },
  version: { id: "v1", number: "1.1" },
  usecases,
  ...extra,
});
const made = (method: string, re: RegExp) => calls.filter((c) => c.method === method && re.test(c.path));

beforeEach(() => {
  calls = [];
  ssCalls = [];
  routes = {
    "GET /api/projects/whp1": () => ({ id: "whp1", name: "Dự án thử", description: "", status: "ACTIVE" }),
    "POST /api/projects/whp1/issues": (b) => ({ id: `new-${b.title}`, key: "PRJ-9", status: "TO_DO" }),
  };
  globalThis.fetch = (async (url: string, init?: any) => {
    ssCalls.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : undefined });
    return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  store = new Store(openDb(":memory:"));
  engine = new SyncEngine(cfg, store, fakeWorkhub());
  linkUser("u-owner", "owner@example.test");
});

test("linkUser lưu liên kết và chỉ nhận lời mời của dự án do Bridge quản lý", async () => {
  linkProject();
  routes["GET /api/me/invitations"] = () => [
    { id: "inv-a", projectId: "whp1" },
    { id: "inv-b", projectId: "du-an-cua-nguoi-khac" },
  ];
  routes["POST /api/me/invitations/:id/accept"] = () => ({});
  const r = await engine.linkUser({ ssUserId: "u-new", email: "new@example.test", password: "x" });
  assert.equal(r.projectsJoined, 1);
  assert.equal(store.user("u-new")?.wh_user_id, "wh-new@example.test");
  assert.deepEqual(made("POST", /accept$/).map((c) => c.path), ["/api/me/invitations/inv-a/accept"]);
});

test("unlinkUser thu hồi token, coi token đã bị thu hồi (404) là xong", async () => {
  store.saveUser({ ss_user_id: "u2", wh_user_id: "w2", email: "u2@example.test", full_name: "", token_enc: encrypt("pat-u2", cfg.secret), token_id: "tok-2" });
  routes["DELETE /api/integrations/tokens/:id"] = () => new WorkHubError(404, "NOT_FOUND", "gone");
  assert.deepEqual(await engine.unlinkUser("u2"), { unlinked: true, projects: 0 });
  assert.equal(store.user("u2"), undefined);
  assert.deepEqual(await engine.unlinkUser("u2"), { unlinked: false, projects: 0 });
});

test("người chưa liên kết WorkHub không đồng bộ được", async () => {
  linkProject();
  await assert.rejects(engine.sync(input([uc("a")], { actorSsUserId: "chua-lien-ket" })), /not linked/);
});

test("dự án tạm dừng: không gọi WorkHub", async () => {
  linkProject();
  store.setPaused("p1", true);
  const r = await engine.sync(input([uc("a")]));
  assert.equal(r.paused, true);
  assert.equal(calls.length, 0);
});

test("use case mới tạo task (kèm epic theo module), use case không đổi thì giữ nguyên", async () => {
  linkProject();
  const a = uc("a");
  trackUsecase(a, "i-a");
  store.upsertEntity({ ss_project_id: "p1", kind: "module", ss_key: "tai-khoan", wh_issue_id: "epic-1", wh_key: "PRJ-1", content_hash: "x" });
  const r = await engine.sync(input([a, uc("b")]));
  assert.equal(r.created, 1);
  assert.equal(r.unchanged, 1);
  const created = made("POST", /\/api\/projects\/whp1\/issues$/);
  assert.equal(created.length, 1);
  assert.equal(created[0].body.externalRef, "smartspec:usecase/p1/b");
  assert.equal(created[0].body.parentId, "epic-1");
  assert.equal(made("PUT", /\/api\/issues\//).length, 0);
  assert.equal(store.project("p1")?.last_version, "1.1");
});

test("use case đổi nội dung: cập nhật task, giữ các trường WorkHub sở hữu, để lại bình luận", async () => {
  linkProject();
  const a = uc("a");
  trackUsecase(a, "i-a");
  store.upsertEntity({ ss_project_id: "p1", kind: "module", ss_key: "tai-khoan", wh_issue_id: "epic-1", wh_key: "PRJ-1", content_hash: "x" });
  routes["GET /api/issues/i-a"] = () => ({ issue: { id: "i-a", storyPoints: 5, labels: ["smartspec", "gấp"], dueDate: "2026-12-31" } });
  routes["PUT /api/issues/i-a"] = () => ({});
  routes["POST /api/issues/i-a/comments"] = () => ({});
  const r = await engine.sync(input([{ ...a, goal: "Mục tiêu mới" }]));
  assert.equal(r.updated, 1);
  const put = made("PUT", /\/api\/issues\/i-a$/)[0].body;
  assert.equal(put.storyPoints, 5);
  assert.deepEqual(put.labels, ["smartspec", "gấp"]);
  assert.equal(put.dueDate, "2026-12-31");
  assert.match(made("POST", /comments$/)[0].body.body, /phiên bản 1\.1/);
});

test("use case bị xoá: gỡ khỏi sprint đang chạy, xoá việc con trước rồi xoá task", async () => {
  linkProject();
  trackUsecase(uc("gone"), "i-g");
  routes["GET /api/issues/i-g"] = () => ({ issue: { id: "i-g", sprint: { id: "s1", status: "ACTIVE" } }, children: [{ id: "c1" }] });
  routes["GET /api/issues/c1"] = () => ({ issue: { id: "c1" } });
  routes["DELETE /api/issues/:id"] = () => ({});
  routes["DELETE /api/sprints/s1/issues/i-g"] = () => ({});
  const r = await engine.sync(input([]));
  assert.equal(r.deleted, 1);
  const order = calls.filter((c) => c.method === "DELETE").map((c) => c.path);
  assert.deepEqual(order, ["/api/issues/c1", "/api/sprints/s1/issues/i-g", "/api/issues/i-g"]);
  assert.equal(store.entity("p1", "usecase", "gone"), undefined);
});

test("WorkHub từ chối xoá: giữ task, bình luận cảnh báo và đánh dấu removed", async () => {
  linkProject();
  trackUsecase(uc("gone"), "i-g");
  routes["GET /api/issues/i-g"] = () => ({ issue: { id: "i-g" } });
  routes["DELETE /api/issues/i-g"] = () => new WorkHubError(403, "FORBIDDEN", "no");
  routes["POST /api/issues/i-g/comments"] = () => ({});
  const r = await engine.sync(input([]));
  assert.equal(r.flagged, 1);
  assert.equal(store.entity("p1", "usecase", "gone")?.removed, 1);
  assert.match(made("POST", /comments$/)[0].body.body, /không còn trong đặc tả/);
});

test("thành viên: mời người mới (người đã liên kết tự nhận), đổi vai trò, gỡ người đã rời", async () => {
  linkProject();
  linkUser("u-linked", "linked@example.test");
  // lần đầu: chưa ai trong dự án WorkHub
  let members: any[] = [];
  routes["GET /api/projects/whp1/members"] = () => members;
  routes["POST /api/projects/whp1/invitations"] = (b) => ({ invitation: { id: `inv-${b.email}` } });
  routes["POST /api/me/invitations/:id/accept"] = (_b, [id]) => {
    if (id === "inv-linked@example.test") members = [...members, { userId: "wh-linked", email: "linked@example.test", roles: ["DEVELOPER"] }];
    return {};
  };
  await engine.sync(
    input([], {
      members: [
        { ssUserId: "u-owner", email: "owner@example.test", role: "owner" },
        { ssUserId: "u-linked", email: "linked@example.test", role: "editor" },
        { ssUserId: "u-pending", email: "Pending@Example.test", role: "viewer" },
      ],
    }),
  );
  const invited = made("POST", /invitations$/).map((c) => [c.body.email, c.body.role]);
  assert.deepEqual(invited, [
    ["linked@example.test", "DEVELOPER"],
    ["pending@example.test", "STAKEHOLDER"],
  ]);
  const accepted = calls.filter((c) => /accept$/.test(c.path));
  assert.equal(accepted.length, 1);
  assert.equal(accepted[0].pat, "pat-linked@example.test", "người được mời tự nhận bằng token của chính họ");

  // lần hai: linked thành viewer, pending rời dự án SmartSpec
  calls = [];
  routes["PUT /api/projects/whp1/members/:id"] = () => ({});
  routes["DELETE /api/invitations/:id"] = () => ({});
  await engine.sync(input([], { members: [{ ssUserId: "u-linked", email: "linked@example.test", role: "viewer" }] }));
  assert.deepEqual(made("PUT", /members/).map((c) => [c.path, c.body.roles]), [["/api/projects/whp1/members/wh-linked", ["STAKEHOLDER"]]]);
  assert.deepEqual(made("DELETE", /invitations/).map((c) => c.path), ["/api/invitations/inv-pending@example.test"]);
  assert.deepEqual(store.memberLinks("p1").map((r) => r.email), ["linked@example.test"]);
});

test("không gỡ thành viên WorkHub mà Bridge không thêm vào", async () => {
  linkProject();
  routes["GET /api/projects/whp1/members"] = () => [{ userId: "wh-x", email: "tu-them@example.test", roles: ["QA"] }];
  await engine.sync(input([], { members: [] }));
  assert.equal(calls.filter((c) => c.method === "DELETE" || c.method === "PUT").length, 0);
});

test("hai lần đồng bộ cùng dự án chạy lần lượt, không chồng nhau", async () => {
  linkProject();
  let active = 0;
  let maxActive = 0;
  routes["GET /api/projects/whp1"] = () => {
    active++;
    maxActive = Math.max(maxActive, active);
    return new Promise((r) => setTimeout(() => (active--, r({ id: "whp1", name: "Dự án thử", status: "ACTIVE" })), 20));
  };
  await Promise.all([engine.sync(input([])), engine.sync(input([])), engine.sync(input([]))]);
  assert.equal(maxActive, 1);
});

test("WorkHub từ chối token tích hợp → quên liên kết của đúng người đó (lần đăng nhập sau sẽ liên kết lại)", () => {
  linkUser("u-a", "a@x.vn");
  linkUser("u-b", "b@x.vn");
  engine.forgetRevoked("pat-a@x.vn");
  assert.deepEqual(engine.userStatus("u-a"), { linked: false });
  assert.equal(engine.userStatus("u-b").linked, true);
});
