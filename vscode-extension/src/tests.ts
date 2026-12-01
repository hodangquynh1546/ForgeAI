import { spawn } from "child_process";
import * as fs from "fs";
import * as path from "path";

/**
 * Chạy test độc lập sau khi agent xong (không tin lời agent tự báo): tự nhận lệnh test theo loại dự án, có giới hạn
 * thời gian, đọc số test đạt/hỏng từ đầu ra của các công cụ phổ biến (hàm thuần, có test).
 */
export interface TestResult { command: string; exitCode: number | null; timedOut: boolean; passed: number | null; failed: number | null; skipped: number | null; ok: boolean; output: string }

export function detectTestCommand(dir: string, override?: string | null): string | null {
  if (override?.trim()) return override.trim();
  const has = (f: string) => fs.existsSync(path.join(dir, f));
  if (has("package.json")) {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
      const t = pkg.scripts?.test;
      if (t && !/no test specified/.test(t)) return "npm test";
    } catch { /* package.json hỏng: thử loại khác */ }
  }
  if (has("mvnw")) return process.platform === "win32" ? "mvnw.cmd -q test" : "./mvnw -q test";
  if (has("pom.xml")) return "mvn -q test";
  if (has("gradlew")) return process.platform === "win32" ? "gradlew.bat test" : "./gradlew test";
  if (has("go.mod")) return "go test ./...";
  if (has("Cargo.toml")) return "cargo test";
  if (has("pytest.ini") || has("pyproject.toml") || has("setup.cfg") || has("tests")) return "pytest -q";
  return null;
}

const num = (s: string | undefined) => (s === undefined ? null : Number(s));

/** Đọc số đạt/hỏng/bỏ qua từ đầu ra Jest/Vitest, pytest, Maven Surefire, Go, cargo, mocha. */
export function parseCounts(output: string): { passed: number | null; failed: number | null; skipped: number | null } {
  const o = output.replace(/\x1b\[[0-9;]*m/g, "");
  let m = o.match(/Tests:\s+(?:(\d+) failed,\s+)?(?:(\d+) skipped,\s+)?(?:(\d+) todo,\s+)?(?:(\d+) passed,\s+)?(\d+) total/);
  if (m) return { failed: num(m[1]) ?? 0, skipped: num(m[2]) ?? 0, passed: num(m[4]) ?? 0 };
  m = o.match(/Tests\s+(?:(\d+) failed\s*\|\s*)?(\d+) passed(?:\s*\|\s*(\d+) skipped)?/); // vitest
  if (m) return { failed: num(m[1]) ?? 0, passed: num(m[2]), skipped: num(m[3]) ?? 0 };
  const runs = Array.from(o.matchAll(/Tests run:\s*(\d+),\s*Failures:\s*(\d+),\s*Errors:\s*(\d+),\s*Skipped:\s*(\d+)/g));
  if (runs.length) {
    const last = runs[runs.length - 1]; // dòng tổng của Surefire là dòng cuối
    const total = Number(last[1]), bad = Number(last[2]) + Number(last[3]), skipped = Number(last[4]);
    return { passed: total - bad - skipped, failed: bad, skipped };
  }
  m = o.match(/=+ (?:(\d+) failed,?\s*)?(?:(\d+) passed,?\s*)?(?:(\d+) skipped)?.* in [\d.]+s/); // pytest
  if (m && (m[1] || m[2] || m[3])) return { failed: num(m[1]) ?? 0, passed: num(m[2]) ?? 0, skipped: num(m[3]) ?? 0 };
  m = o.match(/test result: \w+\. (\d+) passed; (\d+) failed; (\d+) ignored/); // cargo
  if (m) return { passed: Number(m[1]), failed: Number(m[2]), skipped: Number(m[3]) };
  m = o.match(/(\d+) passing[\s\S]*?(?:(\d+) pending)?[\s\S]*?(?:(\d+) failing)?\s*$/); // mocha
  if (m) return { passed: Number(m[1]), skipped: num(m[2]) ?? 0, failed: num(m[3]) ?? 0 };
  const okPk = (o.match(/^ok\s+\S+/gm) ?? []).length, failPk = (o.match(/^FAIL\s+\S+/gm) ?? []).length; // go (theo gói)
  if (okPk || failPk) return { passed: okPk, failed: failPk, skipped: null };
  return { passed: null, failed: null, skipped: null };
}

export function runTests(command: string, cwd: string, timeoutMs: number): Promise<TestResult> {
  return new Promise((resolve) => {
    const child = spawn(command, { cwd, shell: true, windowsHide: true, env: { ...process.env, CI: "true", FORCE_COLOR: "0" } });
    let out = "";
    let timedOut = false;
    const keep = (d: Buffer) => { out += d.toString(); if (out.length > 400_000) out = out.slice(-200_000); };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    const timer = setTimeout(() => { timedOut = true; child.kill("SIGKILL"); }, timeoutMs);
    child.on("close", (code) => {
      clearTimeout(timer);
      const counts = parseCounts(out);
      resolve({ command, exitCode: code, timedOut, ...counts, ok: !timedOut && code === 0 && (counts.failed ?? 0) === 0, output: out.slice(-8000) });
    });
    child.on("error", (e) => { clearTimeout(timer); resolve({ command, exitCode: null, timedOut: false, passed: null, failed: null, skipped: null, ok: false, output: e.message }); });
  });
}
