/**
 * Đọc báo cáo JUnit XML (định dạng chung của Jest-junit, Vitest, Maven Surefire, Gradle, pytest `--junitxml`, Go
 * `go-junit-report`, Playwright…). Hàm thuần, không phụ thuộc thư viện XML: chỉ cần các thẻ `<testcase>` với
 * `<failure>`/`<error>`/`<skipped>` bên trong.
 */
export type CaseStatus = "passed" | "failed" | "error" | "skipped";
export interface JunitCase { name: string; classname: string; file: string | null; time: number; status: CaseStatus; message: string | null }

const ENTITIES: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&amp;": "&", "&quot;": '"', "&apos;": "'" };
export const decode = (s: string) => s.replace(/&(lt|gt|amp|quot|apos);|&#(\d+);|&#x([0-9a-f]+);/gi, (m, _n, dec, hex) =>
  dec ? String.fromCodePoint(Number(dec)) : hex ? String.fromCodePoint(parseInt(hex, 16)) : ENTITIES[m] ?? m);

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of Array.from(tag.matchAll(/([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g))) out[m[1]] = decode(m[3] ?? m[4] ?? "");
  return out;
}

export function parseJunit(xml: string): JunitCase[] {
  const src = String(xml ?? "").replace(/<!--[\s\S]*?-->/g, "");
  const out: JunitCase[] = [];
  const re = /<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g;
  for (const m of Array.from(src.matchAll(re))) {
    const a = attrs(m[1]);
    const inner = m[3] ?? "";
    let status: CaseStatus = "passed";
    let message: string | null = null;
    const bad = inner.match(/<(failure|error)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/);
    if (bad) {
      status = bad[1] === "error" ? "error" : "failed";
      const ba = attrs(bad[2]);
      message = (ba.message || decode((bad[3] ?? "").replace(/<!\[CDATA\[|\]\]>/g, "")).trim()).slice(0, 2000) || null;
    } else if (/<skipped\b/.test(inner)) {
      status = "skipped";
    }
    out.push({ name: a.name ?? "", classname: a.classname ?? "", file: a.file ?? null, time: Number(a.time) || 0, status, message });
  }
  return out;
}

export function summarize(cases: JunitCase[]): { total: number; passed: number; failed: number; skipped: number; durationSec: number } {
  const count = (s: CaseStatus[]) => cases.filter((c) => s.includes(c.status)).length;
  return { total: cases.length, passed: count(["passed"]), failed: count(["failed", "error"]), skipped: count(["skipped"]), durationSec: Math.round(cases.reduce((s, c) => s + c.time, 0) * 1000) / 1000 };
}
