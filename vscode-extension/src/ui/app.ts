import type * as vscode from "vscode";
import type { CoreClient, RunView } from "../core";
import type { LiveRuns } from "./live";

/** Những gì các khung giao diện cần từ extension (extension.ts cài đặt). */
export interface App {
  core: CoreClient;
  live: LiveRuns;
  extensionUri: vscode.Uri;
  signedIn(): Promise<boolean>;
  /** Nhận lượt chạy đang chờ của tôi và chạy trên máy này (mở khung theo dõi). */
  runNext(): Promise<void>;
  openTask(projectId: string, issueId: string, focus?: "ai"): void;
  openRun(runId: string): void;
  refreshSidebar(): void;
  /** Lượt chạy đổi trạng thái: tải lại thanh bên và các tab task đang mở. */
  runChanged(): void;
  /** Diff nhánh của lượt chạy so với nhánh gốc trong kho đang mở. */
  showDiff(run: RunView, file?: string): Promise<void>;
  openExternal(url: string): void;
}

export const ACTIVE_STATUSES = ["QUEUED", "CLAIMED", "RUNNING", "NEEDS_INFO", "PUSHING"];
export const errorText = (e: unknown) => (e as Error)?.message ?? String(e);
