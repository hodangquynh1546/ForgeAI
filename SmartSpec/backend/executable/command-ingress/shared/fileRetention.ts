import { promises as fs } from "fs";
import os from "os";
import path from "path";
import logger from "../../../lib/logger";

/**
 * Dọn file âm thanh cũ: xử lý giọng nói ghi file tạm (bản gốc + `_clean.wav`) vào thư mục `speech-*` của hệ điều hành
 * và xoá ngay khi xong, nhưng tiến trình bị tắt giữa chừng thì còn sót; mã cũ từng ghi vào `uploads_Audio/`.
 * Giữ `AUDIO_RETENTION_DAYS` ngày (mặc định 7, 0 = tắt), chạy lúc khởi động rồi mỗi 6 giờ.
 */
const AUDIO_EXT = new Set([".wav", ".mp3", ".m4a", ".flac", ".ogg", ".webm", ".aac"]);
const EVERY_MS = 6 * 60 * 60 * 1000;

export function retentionDays(raw = process.env.AUDIO_RETENTION_DAYS): number {
  const n = Number(raw ?? 7);
  return Number.isFinite(n) && n >= 0 ? n : 7;
}

/** Xoá file âm thanh (chỉ file thường, đúng đuôi âm thanh) cũ hơn `days` ngày trong `dir`. Trả số file đã xoá. */
export async function pruneAudioDir(dir: string, days: number, now = Date.now()): Promise<number> {
  if (days <= 0) return 0;
  const cutoff = now - days * 86_400_000;
  let entries: import("fs").Dirent[];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return 0; // chưa có thư mục
  }
  let removed = 0;
  for (const e of entries) {
    if (!e.isFile() || !AUDIO_EXT.has(path.extname(e.name).toLowerCase())) continue;
    const p = path.join(dir, e.name);
    try {
      if ((await fs.stat(p)).mtimeMs < cutoff) {
        await fs.unlink(p);
        removed++;
      }
    } catch {
      /* file vừa bị xoá ở nơi khác */
    }
  }
  return removed;
}

/** Thư mục `speech-*` sót lại trong thư mục tạm của hệ điều hành, cũ hơn `days` ngày. */
export async function pruneSpeechTemp(days: number, tmp = os.tmpdir(), now = Date.now()): Promise<number> {
  if (days <= 0) return 0;
  const cutoff = now - days * 86_400_000;
  let removed = 0;
  for (const e of await fs.readdir(tmp, { withFileTypes: true }).catch(() => [])) {
    if (!e.isDirectory() || !/^speech-/.test(e.name)) continue;
    const p = path.join(tmp, e.name);
    try {
      if ((await fs.stat(p)).mtimeMs < cutoff) {
        await fs.rm(p, { recursive: true, force: true });
        removed++;
      }
    } catch {
      /* bỏ qua */
    }
  }
  return removed;
}

export function startAudioRetention(dir = path.join(process.cwd(), "uploads_Audio")) {
  const days = retentionDays();
  if (days <= 0) return;
  const run = async () => {
    const files = await pruneAudioDir(dir, days);
    const temps = await pruneSpeechTemp(days);
    if (files || temps) logger.info(`Dọn âm thanh cũ hơn ${days} ngày: ${files} file, ${temps} thư mục tạm`);
  };
  run().catch((e) => logger.warn(`Dọn âm thanh lỗi: ${e?.message ?? e}`));
  setInterval(() => run().catch((e) => logger.warn(`Dọn âm thanh lỗi: ${e?.message ?? e}`)), EVERY_MS).unref();
}
