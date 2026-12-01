import { describe, expect, it, jest } from "@jest/globals";
import jwt from "jsonwebtoken";
import {
  CORE_ISSUER,
  allowedWhilePasswordChangeRequired,
  signCoreAccessToken,
  signCoreRefreshToken,
  temporaryPassword,
} from "./coreToken";

jest.mock("../../../../../internal/model/access_token", () => ({ __esModule: true, default: {} }));
jest.mock("../../../../../internal/model/user", () => ({ __esModule: true, default: {} }));
// session "s" is alive, anything else was revoked
jest.mock("../../core/sessions", () => ({ isSessionAlive: async (sid: string) => sid === "s" }));

const user = { _id: "64b000000000000000000001", email: "a@x.vn", name: "An", system_role: "PARTICIPANT" };

describe("Core access token", () => {
  it("carries what the Work module needs to map the user", () => {
    const token = signCoreAccessToken(user, "sid-1", "secret-a");
    const claims = jwt.verify(token, "secret-a") as jwt.JwtPayload;
    expect(claims).toMatchObject({ iss: CORE_ISSUER, sub: user._id, _id: user._id, sid: "sid-1", email: "a@x.vn", name: "An", typ: "access" });
    expect(claims.pwd_change).toBeUndefined();
    expect((claims.exp ?? 0) - (claims.iat ?? 0)).toBe(15 * 60); // default 15 minutes
  });

  it("marks a user who still holds a temporary password", () => {
    const claims = jwt.decode(signCoreAccessToken({ ...user, must_change_password: true }, "s", "k")) as jwt.JwtPayload;
    expect(claims.pwd_change).toBe(true);
  });

  it("refresh tokens are not access tokens", () => {
    const claims = jwt.verify(signCoreRefreshToken(user, "s", "r"), "r") as jwt.JwtPayload;
    expect(claims.typ).toBe("offline");
    expect(claims.email).toBeUndefined();
  });
});

describe("password-change gate", () => {
  it("only lets the change-password flow through", () => {
    expect(allowedWhilePasswordChangeRequired("/api/auth/change-password")).toBe(true);
    expect(allowedWhilePasswordChangeRequired("/api/auth/me?x=1")).toBe(true);
    expect(allowedWhilePasswordChangeRequired("/api/auth/logout")).toBe(true);
    expect(allowedWhilePasswordChangeRequired("/api/projects")).toBe(false);
    expect(allowedWhilePasswordChangeRequired("/api/auth/me/../../projects")).toBe(false);
  });
});

describe("temporary password", () => {
  it("meets the password policy and avoids look-alike characters", () => {
    for (let i = 0; i < 200; i++) {
      const p = temporaryPassword();
      expect(p).toHaveLength(14);
      expect(p).toMatch(/[A-Z]/);
      expect(p).toMatch(/[a-z]/);
      expect(p).toMatch(/[2-9]/);
      expect(p).not.toMatch(/[01OlI]/);
    }
  });
});

describe("requireAuthorizedUser", () => {
  const run = async (token: string, url: string) => {
    const { requireAuthorizedUser } = await import("../../../middlewares/auth");
    const res: any = { statusCode: 200, body: null, status(c: number) { this.statusCode = c; return this; }, json(b: unknown) { this.body = b; return this; } };
    const req: any = { headers: { authorization: `Bearer ${token}` }, originalUrl: url, url };
    let passed = false;
    await requireAuthorizedUser(req, res, () => { passed = true; });
    return { passed, res, req };
  };
  const secret = process.env.JWT_SECRET as string;

  it("refuses a temporary-password token everywhere but the change-password flow", async () => {
    const token = signCoreAccessToken({ ...user, must_change_password: true }, "s", secret);
    const blocked = await run(token, "/api/projects");
    expect(blocked.passed).toBe(false);
    expect(blocked.res.statusCode).toBe(403);
    expect(blocked.res.body.code).toBe("PASSWORD_CHANGE_REQUIRED");
    expect((await run(token, "/api/auth/change-password")).passed).toBe(true);
  });

  it("refuses a token whose session was revoked", async () => {
    const revoked = await run(signCoreAccessToken(user, "gone", secret), "/api/projects");
    expect(revoked.passed).toBe(false);
    expect(revoked.res.statusCode).toBe(401);
    expect(revoked.res.body.code).toBe("SESSION_REVOKED");
  });

  it("accepts a normal token", async () => {
    const ok = await run(signCoreAccessToken(user, "s", secret), "/api/projects");
    expect(ok.passed).toBe(true);
    expect(ok.req.getSubject()).toBe(user._id);
  });
});
