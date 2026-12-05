import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { pruneAudioDir, pruneSpeechTemp, retentionDays } from "./fileRetention";

const DAY = 86_400_000;

async function touch(p: string, ageDays: number) {
  await fs.writeFile(p, "x");
  const t = new Date(Date.now() - ageDays * DAY);
  await fs.utimes(p, t, t);
}

describe("fileRetention", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "retention-test-"));
  });
  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("đọc AUDIO_RETENTION_DAYS, mặc định 7, giá trị sai về 7", () => {
    expect(retentionDays(undefined)).toBe(7);
    expect(retentionDays("3")).toBe(3);
    expect(retentionDays("0")).toBe(0);
    expect(retentionDays("abc")).toBe(7);
    expect(retentionDays("-1")).toBe(7);
  });

  it("chỉ xoá file âm thanh cũ hơn N ngày, giữ file mới, file khác loại và thư mục con", async () => {
    await touch(path.join(dir, "old_clean.wav"), 10);
    await touch(path.join(dir, "old.MP3"), 8);
    await touch(path.join(dir, "new.wav"), 1);
    await touch(path.join(dir, "old.txt"), 30);
    await fs.mkdir(path.join(dir, "sub.wav"));
    expect(await pruneAudioDir(dir, 7)).toBe(2);
    expect((await fs.readdir(dir)).sort()).toEqual(["new.wav", "old.txt", "sub.wav"]);
  });

  it("N = 0 thì tắt, thư mục không tồn tại thì bỏ qua", async () => {
    await touch(path.join(dir, "old.wav"), 100);
    expect(await pruneAudioDir(dir, 0)).toBe(0);
    expect(await pruneAudioDir(path.join(dir, "khong-co"), 7)).toBe(0);
    expect(await fs.readdir(dir)).toEqual(["old.wav"]);
  });

  it("xoá thư mục tạm speech-* cũ, giữ thư mục khác", async () => {
    const oldSpeech = path.join(dir, "speech-abc");
    const other = path.join(dir, "khac-abc");
    await fs.mkdir(oldSpeech);
    await fs.mkdir(other);
    await touch(path.join(oldSpeech, "a.wav"), 9);
    const t = new Date(Date.now() - 9 * DAY);
    await fs.utimes(oldSpeech, t, t);
    await fs.utimes(other, t, t);
    expect(await pruneSpeechTemp(7, dir)).toBe(1);
    expect(await fs.readdir(dir)).toEqual(["khac-abc"]);
  });
});
