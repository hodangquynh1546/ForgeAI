import { HELP_ARTICLES, HelpArticle } from "./helpArticles";

/**
 * Tìm bài hướng dẫn khớp câu hỏi (hàm thuần, có test). Bỏ dấu tiếng Việt, tách từ, chấm điểm theo:
 * cụm từ khoá xuất hiện nguyên văn (nặng nhất) > từ trong tiêu đề > từ trong từ khoá > từ trong nội dung.
 */
export const fold = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

// từ quá phổ biến trong câu hỏi, không giúp phân biệt bài
const STOP = new Set(
  "la cua va co khong the nao lam sao toi minh ban cho voi o tai thi duoc de mot cac nhung nay do khi neu roi da dang se bi vao ra len xuong gi sao the nhu hay can muon a nhe a oi u ma".split(" "),
);
export const tokens = (s: string) => fold(s).split(/[^a-z0-9+]+/).filter((w) => w.length > 1 && !STOP.has(w));

interface Indexed { a: HelpArticle; title: Set<string>; kw: Set<string>; body: Set<string>; phrases: string[] }
const index: Indexed[] = HELP_ARTICLES.map((a) => ({
  a,
  title: new Set(tokens(a.title)),
  kw: new Set(a.keywords.flatMap(tokens)),
  body: new Set(tokens(a.body)),
  phrases: a.keywords.map(fold).filter((k) => k.includes(" ") || k.length > 3),
}));

export interface HelpHit { article: HelpArticle; score: number }

// độ hiếm của từ: từ có ở nhiều bài (xuất, dự án, use case…) nặng ít hơn từ chỉ có ở một bài (sql, otp, ghim…)
const df = new Map<string, number>();
for (const it of index) for (const w of Array.from(new Set([...Array.from(it.title), ...Array.from(it.kw), ...Array.from(it.body)]))) df.set(w, (df.get(w) ?? 0) + 1);
const idf = (w: string) => Math.log(1 + index.length / (df.get(w) ?? index.length));

export function searchHelp(question: string, limit = 3): HelpHit[] {
  const q = fold(question);
  const words = Array.from(new Set(tokens(question)));
  if (!words.length) return [];
  return index
    .map(({ a, title, kw, body, phrases }) => {
      let score = 0;
      let phrase = false;
      let matched = 0;
      let strong = 0; // từ trùng tiêu đề hoặc từ khoá (không chỉ trùng nội dung)
      for (const p of phrases) if (q.includes(p)) { score += 3 + p.split(" ").length; phrase = true; }
      for (const w of words) {
        const weight = (title.has(w) ? 3 : 0) + (kw.has(w) ? 2 : 0) + (body.has(w) ? 1 : 0);
        if (weight) { matched += 1; score += weight * idf(w); }
        if (title.has(w) || kw.has(w)) strong += 1;
      }
      // vài từ trùng lẻ loi trong nội dung (vd. "tiết" của "chi tiết") không đủ: cần một cụm từ khoá, hoặc ít nhất một từ
      // trùng tiêu đề/từ khoá kèm ≥2 từ trùng (câu một từ thì một là đủ)
      const enough = phrase || (strong >= 1 && (matched >= 2 || words.length === 1));
      return { article: a, score: enough ? score : 0 };
    })
    .filter((h) => h.score >= 3)
    .sort((x, y) => y.score - x.score)
    .slice(0, limit);
}

/** Bài viết dạng chữ để đưa vào lời nhắc của bot. */
export const articleText = (a: HelpArticle) => `### ${a.title} [${a.id}]\n${a.body}`;
