import Anthropic from "@anthropic-ai/sdk";
import mongoose from "mongoose";
import Key from "../../../../../internal/model/api_key";
import { decryptSecret } from "../../../../../lib/secrets";

export type KeyCheck = { ok: boolean; code: "OK" | "INVALID_KEY" | "NO_CREDIT" | "RATE_LIMITED" | "PERMISSION" | "UNREACHABLE" | "ERROR"; message: string; ms: number };

type Probe = (apiKey: string) => Promise<void>;
const sdkProbe: Probe = async (apiKey) => {
  const client = new Anthropic({ apiKey, maxRetries: 0, timeout: 20_000 });
  await client.messages.create({ model: process.env.AI_CHECK_MODEL || "claude-haiku-5-5", max_tokens: 1, messages: [{ role: "user", content: "ping" }] });
};
let probe: Probe = sdkProbe;
export const setKeyProbe = (p: Probe | null) => { probe = p ?? sdkProbe; };

/** Phân loại lỗi Anthropic thành thông báo cho quản trị viên (không lộ khoá). */
export function classifyKeyError(e: any): Omit<KeyCheck, "ms"> {
  const status = e?.status as number | undefined;
  const text = String(e?.error?.error?.message ?? e?.message ?? "");
  if (/credit balance is too low/i.test(text)) return { ok: false, code: "NO_CREDIT", message: "Key hợp lệ nhưng tài khoản Anthropic đã hết credit. Nạp thêm ở console.anthropic.com → Billing." };
  if (status === 401) return { ok: false, code: "INVALID_KEY", message: "Key không hợp lệ hoặc đã bị thu hồi." };
  if (status === 403) return { ok: false, code: "PERMISSION", message: "Key không có quyền gọi model này." };
  if (status === 429) return { ok: false, code: "RATE_LIMITED", message: "Key đang bị giới hạn tần suất (429). Thử lại sau ít phút." };
  if (!status) return { ok: false, code: "UNREACHABLE", message: "Không kết nối được tới Anthropic API." };
  return { ok: false, code: "ERROR", message: `Anthropic trả lỗi ${status}: ${text.slice(0, 200)}` };
}

/** Gọi thử Claude bằng key (1 token đầu ra) để biết key còn dùng được không. */
export async function checkApiKey(id: string): Promise<KeyCheck | null> {
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  const key: any = await Key.findById(id).lean();
  if (!key) return null;
  const t = Date.now();
  try {
    await probe(decryptSecret(key.key_value));
    return { ok: true, code: "OK", message: "Key hoạt động bình thường.", ms: Date.now() - t };
  } catch (e) {
    return { ...classifyKeyError(e), ms: Date.now() - t };
  }
}
