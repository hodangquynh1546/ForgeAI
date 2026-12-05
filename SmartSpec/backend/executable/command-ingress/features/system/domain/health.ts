import mongoose from "mongoose";
import env from "../../../utils/env";
import ApiKey from "../../../../../internal/model/api_key";
import { resolveMailConfig } from "../../../services/mailConfig";
import { serverErrors } from "../../../shared/serverErrors";

/**
 * Tình trạng hệ thống cho trang quản trị: từng thành phần sống/chết, độ trễ, kèm lỗi 500 gần đây của bản Lõi này.
 * Không bao giờ ném lỗi: thành phần không kiểm tra được thì báo "down" kèm lý do.
 */
type Status = "up" | "down" | "off";
export interface Check { id: string; label: string; status: Status; ms?: number; detail?: string }

let redis: { isReady?: boolean; ping: () => Promise<string> } | null = null;
/** main.ts đăng ký client Redis (nếu có) để trang tình trạng ping được. */
export const setHealthRedis = (client: any) => { redis = client ?? null; };

const timed = async (fn: () => Promise<unknown>, timeoutMs = 3000): Promise<{ ok: boolean; ms: number; error?: string }> => {
  const started = Date.now();
  try {
    await Promise.race([fn(), new Promise((_, reject) => setTimeout(() => reject(new Error(`quá ${timeoutMs / 1000}s`)), timeoutMs))]);
    return { ok: true, ms: Date.now() - started };
  } catch (e: any) {
    return { ok: false, ms: Date.now() - started, error: String(e?.message ?? e).slice(0, 160) };
  }
};
const httpOk = (url: string) => async () => {
  const r = await fetch(url, { signal: AbortSignal.timeout(3000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
};

export async function systemHealth() {
  const checks: Check[] = [];

  const mongo = await timed(() => mongoose.connection.db!.admin().ping());
  checks.push({ id: "mongo", label: "MongoDB", status: mongo.ok ? "up" : "down", ms: mongo.ms, detail: mongo.error });

  if (!redis) checks.push({ id: "redis", label: "Redis", status: "off", detail: "Chưa cấu hình REDIS_URI: khoá và hiện diện chỉ chạy trong một bản Lõi" });
  else {
    const r = await timed(() => redis!.ping());
    checks.push({ id: "redis", label: "Redis", status: r.ok ? "up" : "down", ms: r.ms, detail: r.error });
  }

  const work = await timed(httpOk(`${env.WORK_API_URL.replace(/\/$/, "")}/actuator/health`));
  checks.push({ id: "work", label: "Công việc (WorkHub)", status: work.ok ? "up" : "down", ms: work.ms, detail: work.error });

  if (!env.WORKHUB_ENABLED) checks.push({ id: "bridge", label: "ForgeBridge", status: "off", detail: "Chế độ Lõi: không dùng Bridge" });
  else {
    const b = await timed(httpOk(`${env.BRIDGE_URL.replace(/\/$/, "")}/health`));
    checks.push({ id: "bridge", label: "ForgeBridge", status: b.ok ? "up" : "down", ms: b.ms, detail: b.error });
  }

  const fake = process.env.AI_GATEWAY_FAKE === "true";
  const keys = await ApiKey.countDocuments({ provider: "claude", is_active: true } as any).catch(() => 0);
  checks.push({
    id: "ai", label: "AI (Claude)", status: fake || keys > 0 ? "up" : "down",
    detail: fake ? "Đang giả lập (AI_GATEWAY_FAKE=true)" : keys > 0 ? `${keys} API key đang bật` : "Không có API key Claude nào đang bật",
  });

  const mail = resolveMailConfig(process.env);
  checks.push({ id: "mail", label: "Gửi email", status: mail.enabled ? "up" : "off", detail: mail.enabled ? undefined : "MAIL_ENABLED=false: thư chỉ ghi vào log" });

  const errors = serverErrors();
  const byPath = new Map<string, { path: string; method: string; count: number; last: string; message: string }>();
  for (const e of errors) {
    const k = `${e.method} ${e.path}`;
    const cur = byPath.get(k);
    if (cur) cur.count += 1;
    else byPath.set(k, { path: e.path, method: e.method, count: 1, last: e.at, message: e.message });
  }
  const mem = process.memoryUsage();
  return {
    checks,
    process: { uptimeSec: Math.round(process.uptime()), rssMb: Math.round(mem.rss / 1048576), heapMb: Math.round(mem.heapUsed / 1048576), node: process.version, mode: env.WORKHUB_ENABLED ? "bridge" : "core" },
    serverErrors: { total24h: errors.length, groups: Array.from(byPath.values()).sort((a, b) => b.count - a.count).slice(0, 20) },
  };
}
