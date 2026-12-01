/**
 * Giá Claude (USD / 1 triệu token, giá API trực tiếp của Anthropic, bảng ngày 2026-11-03). Ghi cache 5 phút = 1,25 × giá
 * vào. Admin ghi đè bằng AI_PRICING_JSON, ví dụ {"claude-opus-5-5":{"input":4,"output":20,"cacheRead":0.2}} khi giá đổi
 * hoặc dùng qua Bedrock/Vertex (giá khác).
 */
export interface ModelPrice { input: number; output: number; cacheRead: number; cacheWrite: number }

const BASE: Record<string, Omit<ModelPrice, "cacheWrite"> & { cacheWrite?: number }> = {
  "claude-fable-5-2": { input: 8, output: 40, cacheRead: 0.2 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01 },
  "claude-opus-5": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-sonnet-5": { input: 2, output: 10, cacheRead: 0.2 },
};

/** Model dùng cho mọi tính năng khi không chọn gì khác. */
export const DEFAULT_MODEL = process.env.AI_DEFAULT_MODEL || "claude-opus-5-5";

/** Model tính năng xin có thuộc danh sách Claude được hỗ trợ không; tên cũ (gemini, gpt…) rơi về model mặc định. */
export function resolveModel(requested?: string | null, groupDefault?: string | null): string {
  const known = (m?: string | null) => !!m && !!prices()[m];
  if (known(requested)) return requested!;
  if (known(groupDefault)) return groupDefault!;
  return DEFAULT_MODEL;
}

let cache: Record<string, ModelPrice> | null = null;

export function prices(): Record<string, ModelPrice> {
  if (cache) return cache;
  let override: Record<string, Partial<ModelPrice>> = {};
  try { override = process.env.AI_PRICING_JSON ? JSON.parse(process.env.AI_PRICING_JSON) : {}; } catch { override = {}; }
  const out: Record<string, ModelPrice> = {};
  for (const [model, p] of Object.entries({ ...BASE, ...override } as Record<string, Partial<ModelPrice>>)) {
    const base = { ...BASE[model], ...p } as Partial<ModelPrice>;
    const input = Number(base.input ?? 0);
    out[model] = { input, output: Number(base.output ?? 0), cacheRead: Number(base.cacheRead ?? input * 0.1), cacheWrite: Number(base.cacheWrite ?? input * 1.25) };
  }
  cache = out;
  return out;
}

export interface TokenUsage { input: number; output: number; cacheRead: number; cacheWrite: number }

/** Chi phí USD của một lệnh gọi (làm tròn 6 chữ số). Model lạ tính theo giá model mặc định. */
export function costOf(model: string, u: TokenUsage): number {
  const p = prices()[model] ?? prices()[DEFAULT_MODEL];
  const usd = (u.input * p.input + u.output * p.output + u.cacheRead * p.cacheRead + u.cacheWrite * p.cacheWrite) / 1_000_000;
  return Math.round(usd * 1e6) / 1e6;
}

/** Chỉ cho test: đọc lại AI_PRICING_JSON. */
export function resetPricing(): void {
  cache = null;
}
