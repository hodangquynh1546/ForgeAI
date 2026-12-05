import { EventEmitter } from "events";
import type { LiveEvent } from "../liveEvents";

/**
 * Lượt chạy đang thực thi trên máy này: sự kiện trực tiếp (giữ tối đa 2000/lượt trong bộ nhớ, mất khi đóng VS Code)
 * và nút Dừng. Khung theo dõi đọc từ đây; lượt chạy ở máy khác thì khung chỉ có dòng thời gian từ Lõi.
 */
const MAX = 2000;

export interface LiveRun { runId: string; taskKey: string | null; title: string; events: LiveEvent[]; running: boolean; abort: AbortController }

export class LiveRuns {
  private runs = new Map<string, LiveRun>();
  private bus = new EventEmitter();

  begin(runId: string, taskKey: string | null, title: string): LiveRun {
    const r: LiveRun = { runId, taskKey, title, events: [], running: true, abort: new AbortController() };
    const old = this.runs.get(runId);
    if (old) r.events = old.events; // chạy tiếp cùng lượt (sau khi trả lời câu hỏi): nối tiếp dòng sự kiện
    this.runs.set(runId, r);
    this.bus.emit("change", runId);
    return r;
  }

  push(runId: string, e: LiveEvent): void {
    const r = this.runs.get(runId);
    if (!r) return;
    r.events.push(e);
    if (r.events.length > MAX) r.events.splice(0, r.events.length - MAX);
    this.bus.emit("event", runId, e);
  }

  end(runId: string): void {
    const r = this.runs.get(runId);
    if (!r) return;
    r.running = false;
    this.bus.emit("change", runId);
  }

  get(runId: string): LiveRun | undefined { return this.runs.get(runId); }
  running(): LiveRun | undefined { return Array.from(this.runs.values()).find((r) => r.running); }
  stop(runId: string): boolean {
    const r = this.runs.get(runId);
    if (!r?.running) return false;
    r.abort.abort();
    return true;
  }

  onEvent(fn: (runId: string, e: LiveEvent) => void): { dispose(): void } {
    this.bus.on("event", fn);
    return { dispose: () => this.bus.off("event", fn) };
  }
  onChange(fn: (runId: string) => void): { dispose(): void } {
    this.bus.on("change", fn);
    return { dispose: () => this.bus.off("change", fn) };
  }
}
