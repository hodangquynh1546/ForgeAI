import crypto from "crypto";
import jwt from "jsonwebtoken";
import env from "../../../utils/env";

/**
 * GitHub App của ForgeAI (sprint 10): JWT của app (RS256, 9 phút), token cài đặt (1 giờ, cache tới 5 phút trước khi
 * hết hạn), gọi REST API, xác minh chữ ký webhook. Token cài đặt chỉ dùng trên máy chủ hoặc trao cho thiết bị theo
 * từng lượt chạy, giới hạn đúng một kho và quyền contents/pull_requests (sprint 12).
 */
export class GithubError extends Error {
  constructor(public status: number, message: string, public body?: unknown) {
    super(message);
    Object.setPrototypeOf(this, GithubError.prototype);
  }
}

export const githubEnabled = () => !!(env.GITHUB_APP_ID && env.GITHUB_APP_PRIVATE_KEY);

/** PEM từ biến môi trường: chấp nhận xuống dòng thật, "\n" viết tắt, hoặc base64 của cả file. */
export function parsePrivateKey(raw: string): string {
  const v = String(raw ?? "").trim();
  if (!v) return "";
  if (v.includes("BEGIN")) return v.replace(/\\n/g, "\n");
  return Buffer.from(v, "base64").toString("utf8");
}

export function appJwt(now = Math.floor(Date.now() / 1000)): string {
  return jwt.sign({ iat: now - 60, exp: now + 540, iss: env.GITHUB_APP_ID }, parsePrivateKey(env.GITHUB_APP_PRIVATE_KEY), { algorithm: "RS256" });
}

export async function gh<T = any>(path: string, opts: { token: string; method?: string; body?: unknown; app?: boolean } ): Promise<T> {
  const res = await fetch(env.GITHUB_API_URL.replace(/\/$/, "") + path, {
    method: opts.method ?? "GET",
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "forgeai-core",
      Authorization: `Bearer ${opts.token}`,
      ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await res.text();
  let body: any;
  try { body = text ? JSON.parse(text) : undefined; } catch { body = text; }
  if (!res.ok) throw new GithubError(res.status, body?.message ?? `GitHub HTTP ${res.status}`, body);
  return body as T;
}

const tokens = new Map<number, { token: string; expiresAt: number }>();

/** Token cài đặt; `repositoryIds` + `permissions` thu hẹp token (trao cho thiết bị theo lượt chạy). */
export async function installationToken(installationId: number, scope?: { repositoryIds?: number[]; permissions?: Record<string, string> }): Promise<{ token: string; expiresAt: string }> {
  if (!scope) {
    const hit = tokens.get(installationId);
    if (hit && hit.expiresAt - Date.now() > 5 * 60_000) return { token: hit.token, expiresAt: new Date(hit.expiresAt).toISOString() };
  }
  const body = scope ? { repository_ids: scope.repositoryIds, permissions: scope.permissions } : undefined;
  const r = await gh<{ token: string; expires_at: string }>(`/app/installations/${installationId}/access_tokens`, { token: appJwt(), method: "POST", body });
  if (!scope) tokens.set(installationId, { token: r.token, expiresAt: Date.parse(r.expires_at) });
  return { token: r.token, expiresAt: r.expires_at };
}

export function forgetInstallationToken(installationId: number): void {
  tokens.delete(installationId);
}

/** `X-Hub-Signature-256: sha256=<hex>` trên đúng byte thân yêu cầu. */
export function verifyWebhookSignature(rawBody: Buffer | undefined, header: string | undefined, secret: string): boolean {
  if (!rawBody || !header || !secret || !header.startsWith("sha256=")) return false;
  const expected = Buffer.from("sha256=" + crypto.createHmac("sha256", secret).update(rawBody).digest("hex"));
  const got = Buffer.from(header);
  return got.length === expected.length && crypto.timingSafeEqual(got, expected);
}
