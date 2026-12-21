// 글쓰기 준비: 주제 추천(1번), 제목 비교(2번), 경쟁 글 비교(3번).
// 모두 네이버 검색·검색광고·데이터랩 API 결과를 쓰므로 무료 기능이고, 결과를 서버에 저장하지 않는다. AI는 쓰지 않는다.
import { adKeywords, AdKeyword, monthlyVolume, naverAdReady, naverSearch, searchTrend } from "./naver";
import { fetchNaverPost, parsePostUrl } from "./naver-blog";
import { quickTitleCheck } from "./blog-score";
import { runRules } from "./rules";

const DAY = 86400000;
export const norm = (s: string) => s.replace(/\s/g, "").toLowerCase();
export const postDate = (s?: string) => (s && /^\d{8}$/.test(s) ? Date.parse(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T00:00:00+09:00`) : NaN);

// ── 1. 주제 추천 ─────────────────────────────────────────────

export const STOP = new Set(["방법", "하는법", "하는", "하기", "정리", "총정리", "후기", "리뷰", "추천", "비교", "이유", "정보", "소개", "사용법", "사용", "가이드", "완벽", "최신", "무료", "유료", "기준", "차이", "이란", "무엇", "어떻게", "그리고", "에서", "으로", "까지", "부터", "오늘", "이번", "내가", "직접", "가지", "있는", "없는", "위한", "대한", "관련", "때", "것", "수", "지금", "진짜", "정말", "모든", "같은", "많은", "좋은", "쉽게", "바로", "우리", "제가", "소식", "하나", "뭐가", "해야", "안내", "사전", "공지", "이벤트", "신청", "일정", "결과", "확인", "feat", "the", "and", "for", "with"]);
export const trimJosa = (w: string) => (w.length >= 3 ? w.replace(/(으로|에서|에게|까지|부터|이란|이나|이랑|하고|이라|은|는|이|가|을|를|의|에|로|와|과|도|만)$/, "") : w);
// 말끝(할까, 3가지, 사장님 …)으로 끝나는 한글 낱말은 검색어가 되기 어려워 뺀다. 영문·숫자만으로 된 낱말에는 쓰지 않는다.
const TAIL = /(까|요|죠|세요|하는|되는|하기|되기|가지|님|해야|뭐가)$/;
export const tailWord = (w: string) => /[가-힣]/.test(w) && TAIL.test(w);
/** 조사 이/가를 받침에 맞게 고른다. */
const iGa = (w: string) => { const c = w.charCodeAt(w.length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 > 0 ? "이" : "가"; };
// 주제를 알려 주지 못하는 카테고리 이름
const DULL_CATEGORY = new Set(["전체", "전체보기", "일상", "기타", "공지", "공지사항", "잡담", "메모", "게시판", "미분류"]);
/**
 * 내 블로그 주제 낱말을 뽑는다. 글쓴이가 직접 단 태그와 카테고리 이름을 먼저 믿고, 제목 낱말은 3번 넘게 나온 것만 보탠다.
 * 형태소 분석 없이 띄어쓰기 단위로 세므로 사람이 고쳐 쓸 수 있게 화면에 보여 준다.
 */
export function seedWords(titles: string[], tags: string[], categories: string[] = [], max = 5): string[] {
  const labeled = new Map<string, number>(), titled = new Map<string, number>(), fromCategory = new Map<string, number>();
  const bump = (m: Map<string, number>, w: string, n: number) => m.set(w, (m.get(w) || 0) + n);
  const sized = (w: string) => w.length >= 2 && w.length <= 12;
  tags.forEach((t) => { const w = t.replace(/^#/, "").trim(); if (sized(w)) bump(labeled, w, 3); });
  categories.forEach((c) => {
    // "보안 (해킹)", "IT.AI 소식", "IT 트렌드-제품"처럼 묶인 이름은 낱말로 나눠서 센다.
    new Set(c.split(/[\/,·&().\-\s]+/).filter((w) => sized(w) && !DULL_CATEGORY.has(w) && !tailWord(w) && !STOP.has(w.toLowerCase()))).forEach((w) => bump(fromCategory, w, 1));
  });
  // 카테고리는 글 수만큼 쌓이므로 낱말당 4점까지만 준다. 그래야 태그와 제목 낱말이 묻히지 않는다.
  fromCategory.forEach((n, w) => bump(labeled, w, Math.min(4, n)));
  titles.forEach((t) => {
    const seen = new Set<string>();
    t.split(/[^0-9A-Za-z가-힣+#.]+/).map(trimJosa).forEach((w) => {
      if (!sized(w) || /^\d/.test(w) || tailWord(w) || STOP.has(w.toLowerCase()) || seen.has(w)) return;
      seen.add(w); bump(titled, w, 1);
    });
  });
  const score = new Map<string, number>();
  labeled.forEach((n, w) => { if (n >= 2) score.set(w, n + (titled.get(w) || 0)); });
  titled.forEach((n, w) => { if (n >= 3 && !score.has(w)) score.set(w, n + (labeled.get(w) || 0)); });
  return [...score.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map(([w]) => w);
}

export interface Idea {
  keyword: string; seed: string; volume: number;
  /** 최근 2주 검색 흐름이 그 앞 4주보다 얼마나 올랐나(%). 못 구하면 null */
  growth: number | null;
  /** 최근 30일 블로그 발행량(최신 100건 기준, 100건이 30일을 못 채우면 어림) */
  monthlyPosts: number | null; saturation: number | null;
  /** 경쟁이 적은 검색어 추천에서만: 블로그 검색 상위 100건 중 최근 30일 안에 이 검색어를 제목에 쓴 글 수 */
  match30d?: number | null;
  why: string;
}

export function growthOf(data: { period: string; ratio: number }[]): number | null {
  if (data.length < 28) return null;
  const avg = (a: { ratio: number }[]) => a.reduce((s, d) => s + d.ratio, 0) / Math.max(1, a.length);
  const late = avg(data.slice(-14)), early = avg(data.slice(-42, -14));
  return early > 0.5 ? Math.round(((late - early) / early) * 1000) / 10 : null;
}

/**
 * 경쟁이 적은 검색어: 후보마다 블로그 검색(정확도순 100건)을 한 번 하고, 최근 30일 안에 그 검색어를 제목에 쓴 글이 적은 순서로 5개 고른다.
 * 키워드 분석의 "빈틈" 기준(30일 제목 일치 3편 이하)과 같은 잣대다. 호출 수: 블로그 검색 후보 수만큼(최대 20).
 */
async function gapIdeas(cands: (AdKeyword & { seed: string })[], now: number): Promise<Idea[]> {
  const rows: { k: AdKeyword & { seed: string }; m: number }[] = [];
  for (let i = 0; i < cands.length; i += 5) {
    await Promise.all(cands.slice(i, i + 5).map(async (k) => {
      try {
        const key = norm(k.keyword);
        const items = await naverSearch("blog", k.keyword, "sim", 100);
        rows.push({ k, m: items.filter((it) => norm(it.title).includes(key) && now - postDate(it.postdate) <= 30 * DAY).length });
      } catch { /* 못 읽은 후보는 뺀다 */ }
    }));
  }
  return rows.sort((a, b) => a.m - b.m || b.k.total - a.k.total).slice(0, 5).map(({ k, m }): Idea => ({
    keyword: k.keyword, seed: k.seed, volume: k.total, growth: null, monthlyPosts: null, saturation: null, match30d: m,
    why: `월 ${k.total.toLocaleString("ko-KR")}회 검색 · 최근 30일 동안 이 검색어를 제목에 쓴 글 ${m}편 · ${m <= 3 ? "경쟁이 적은 빈틈이에요" : m <= 9 ? "경쟁이 보통이에요" : "경쟁이 있는 편이에요"}`,
  }));
}

/**
 * 내 블로그 주제 낱말(seeds)의 연관 검색어 가운데, 아직 내가 쓰지 않았고 검색 흐름이 오르는 것을 5개 고른다.
 * 호출 수: 검색광고 seeds개(최대 3) + 검색어트렌드 최대 3회 + 블로그 검색 5회.
 */
export async function suggestIdeas(seedsIn: string[], myTitles: string[], mode: "trend" | "gap" = "trend", now = Date.now()): Promise<{ ideas: Idea[]; seeds: string[]; notes: string[] }> {
  const notes: string[] = [];
  const seeds = [...new Set(seedsIn.map((s) => s.trim()).filter(Boolean))].slice(0, 3);
  if (!seeds.length) throw new Error("내 블로그 주제를 나타내는 낱말을 한 개 이상 넣어 주세요.");
  if (!naverAdReady()) throw new Error("검색광고 API 키가 없어 연관 검색어를 가져올 수 없습니다.");
  const mine = myTitles.map(norm);
  const wrote = (k: string) => { const n = norm(k); return mine.some((t) => t.includes(n)); };
  const pool = new Map<string, AdKeyword & { seed: string }>();
  for (const seed of seeds) {
    try {
      // 씨앗 낱말이 들어간 연관 검색어만 쓴다(응답 전체에서 검색량 순). 씨앗이 없는 검색어는 주제에서 벗어나기 쉬워 뺀다.
      const has = (k: AdKeyword) => norm(k.keyword).includes(norm(seed)) && norm(k.keyword) !== norm(seed);
      const picked = (await adKeywords(seed)).filter((k) => k.total >= 100 && k.total <= 200000 && has(k) && !wrote(k.keyword)).sort((x, y) => y.total - x.total).slice(0, mode === "gap" ? 10 : 7);
      if (!picked.length) notes.push(`${seed}: 맞는 연관 검색어가 없습니다`);
      picked.forEach((k) => { if (!pool.has(norm(k.keyword))) pool.set(norm(k.keyword), { ...k, seed }); });
    } catch (e) { notes.push(`${seed}: ${e instanceof Error ? e.message : String(e)}`); }
  }
  const cands = [...pool.values()].slice(0, mode === "gap" ? 20 : 15);
  if (!cands.length) return { ideas: [], seeds, notes: [...notes, "아직 쓰지 않은 연관 검색어를 찾지 못했습니다. 주제 낱말을 바꿔 보세요."] };
  if (mode === "gap") return { ideas: await gapIdeas(cands, now), seeds, notes };
  const growth = new Map<string, number | null>();
  for (let i = 0; i < cands.length; i += 5) {
    const group = cands.slice(i, i + 5);
    try {
      const series = await searchTrend(group.map((k) => k.keyword), 60, "date");
      group.forEach((k) => growth.set(k.keyword, growthOf(series.find((s) => norm(s.title) === norm(k.keyword))?.data || [])));
    } catch (e) { if (!notes.some((n) => n.startsWith("검색 흐름"))) notes.push(`검색 흐름을 읽지 못했습니다: ${e instanceof Error ? e.message : String(e)}`); }
  }
  // 씨앗 낱말이 들어간 검색어는 내 주제와 가까우므로 6점을 더 준다.
  const rankOf = (x: { k: AdKeyword & { seed: string }; g: number | null }) => (x.g ?? -5) + Math.log10(x.k.total) * 4 + (norm(x.k.keyword).includes(norm(x.k.seed)) ? 6 : 0);
  const ranked = cands.map((k) => ({ k, g: growth.get(k.keyword) ?? null })).sort((a, b) => rankOf(b) - rankOf(a)).slice(0, 5);
  const ideas: Idea[] = [];
  for (const { k, g } of ranked) {
    let monthlyPosts: number | null = null;
    try {
      const times = (await naverSearch("blog", k.keyword, "date", 100)).map((i) => postDate(i.postdate)).filter((t) => !isNaN(t));
      const in30 = times.filter((t) => now - t <= 30 * DAY).length;
      monthlyPosts = times.length >= 100 && in30 === times.length ? Math.round((times.length / Math.max(1, (now - Math.min(...times)) / DAY)) * 30) : in30;
    } catch { /* 발행량 없이 보여 준다 */ }
    const saturation = monthlyPosts != null && k.total ? Math.round((monthlyPosts / k.total) * 1000) / 10 : null;
    const why = [
      `월 ${k.total.toLocaleString("ko-KR")}회 검색`,
      g == null ? "" : g >= 10 ? `최근 2주 검색이 ${g}% 늘었어요` : g <= -10 ? `최근 2주 검색이 ${Math.abs(g)}% 줄었어요` : "검색 흐름은 비슷해요",
      saturation == null ? "" : saturation < 3 ? "쓴 글이 적은 빈틈이에요" : saturation >= 30 ? "이미 글이 많아요. 더 좁혀 쓰세요" : "",
    ].filter(Boolean).join(" · ");
    ideas.push({ keyword: k.keyword, seed: k.seed, volume: k.total, growth: g, monthlyPosts, saturation, why });
  }
  return { ideas, seeds, notes };
}

// ── 2. 제목 비교 ─────────────────────────────────────────────

export interface TitleResult {
  title: string; keyword: string; length: number;
  volume: number | null; match30d: number | null;
  checks: { label: string; ok: boolean; note: string }[];
  parts: { rule: number; demand: number | null; rivals: number | null };
  score: number;
}
/** 제목에서 중심 검색어를 어림한다: 앞에서부터 뜻 있는 낱말 두 개. 사람이 고칠 수 있다. */
export function guessKeyword(title: string): string {
  return title.split(/[^0-9A-Za-z가-힣+#.]+/).map(trimJosa).filter((w) => w.length >= 2 && !/^\d+$/.test(w)).slice(0, 2).join(" ");
}

/** 제목 후보를 검색량(검색광고), 최근 30일 같은 검색어 제목 글 수(블로그 검색), 제목 규칙으로 견준다. 검색어 하나에 검색 1회 + 검색광고 1회. */
export async function compareTitles(input: { title: string; keyword?: string }[], now = Date.now()): Promise<{ results: TitleResult[]; best: number; notes: string[] }> {
  const notes: string[] = [];
  const rows = input.map((x) => ({ title: x.title.trim(), keyword: (x.keyword || "").trim() || guessKeyword(x.title) })).filter((x) => x.title).slice(0, 3);
  if (rows.length < 2) throw new Error("비교할 제목을 두 개 이상 넣어 주세요.");
  const cache = new Map<string, { volume: number | null; match30d: number | null }>();
  for (const k of new Set(rows.map((r) => r.keyword).filter(Boolean))) {
    const words = k.toLowerCase().split(/\s+/).filter(Boolean);
    const [items, volume] = await Promise.all([
      naverSearch("blog", k, "sim", 100).catch((e) => { notes.push(`${k}: ${e instanceof Error ? e.message : String(e)}`); return null; }),
      monthlyVolume(k).catch(() => null),
    ]);
    const match30d = items ? items.filter((i) => words.every((w) => i.title.toLowerCase().includes(w)) && now - postDate(i.postdate) <= 30 * DAY).length : null;
    cache.set(k, { volume, match30d });
  }
  if (!naverAdReady()) notes.push("검색광고 API 키가 없어 검색량 없이 비교했습니다.");
  const results = rows.map((r): TitleResult => {
    const c = cache.get(r.keyword) || { volume: null, match30d: null };
    const q = quickTitleCheck(r.title);
    const len = [...r.title].length;
    const at = r.keyword ? norm(r.title).indexOf(norm(r.keyword)) : -1;
    const checks = [
      { label: "길이", ok: len <= 20 && len >= 8, note: len > 20 ? `${len}자예요. 검색 결과에서 잘리지 않게 20자 안으로 줄여 보세요.` : len < 8 ? `${len}자로 짧아요. 무엇을 알려 주는 글인지 한 낱말 더 넣어 보세요.` : `${len}자로 알맞아요.` },
      { label: "검색어 위치", ok: at >= 0 && at <= 4, note: !r.keyword ? "검색어를 정하지 않았어요." : at < 0 ? `"${r.keyword}"${iGa(r.keyword)} 제목에 그대로 들어 있지 않아요.` : at <= 4 ? "검색어가 제목 앞쪽에 있어요." : "검색어를 제목 맨 앞으로 옮겨 보세요." },
      { label: "기호", ok: !q.issues.includes("특수문자"), note: q.issues.includes("특수문자") ? "특수문자나 이모지가 있어요. 꼭 필요하지 않으면 빼 주세요." : "불필요한 기호가 없어요." },
      { label: "과장 표현", ok: !q.issues.includes("과장 표현"), note: q.issues.includes("과장 표현") ? "과장 표현이 있어요. 수치나 조건으로 바꿔 보세요." : "과장 표현이 없어요." },
    ];
    const rule = (checks[0].ok ? 15 : len <= 26 && len >= 6 ? 8 : 0) + (checks[1].ok ? 12 : at >= 0 ? 6 : 0) + (checks[2].ok ? 8 : 0) + (checks[3].ok ? 5 : 0);
    const v = c.volume;
    const demand = v == null ? null : v >= 5000 ? 30 : v >= 1000 ? 25 : v >= 300 ? 18 : v >= 50 ? 10 : 4;
    const m = c.match30d;
    const rivals = m == null ? null : m <= 3 ? 30 : m <= 6 ? 22 : m <= 10 ? 13 : 5;
    const known = [[rule, 40], ...(demand != null ? [[demand, 30]] : []), ...(rivals != null ? [[rivals, 30]] : [])];
    const score = Math.round((known.reduce((s, x) => s + x[0], 0) / known.reduce((s, x) => s + x[1], 0)) * 100);
    return { title: r.title, keyword: r.keyword, length: len, volume: v, match30d: m, checks, parts: { rule, demand, rivals }, score };
  });
  const best = results.reduce((bi, r, i) => (r.score > results[bi].score ? i : bi), 0);
  return { results, best, notes };
}

// ── 3. 경쟁 글 비교 ───────────────────────────────────────────

export interface PostShape { chars: number; photos: number; heads: number; videos: number; list: boolean }
export interface RivalRow extends PostShape { rank: number; title: string; url: string; blogger: string; ageDays: number | null }
export interface RivalResult { keyword: string; rivals: RivalRow[]; avg: PostShape | null; mine: (PostShape & { title: string }) | null; tips: string[]; notes: string[] }

function shapeOf(title: string, text: string, photos: number, videos: number): PostShape {
  const m = runRules({ title, body: text, stage: "post", photosManual: photos }).metrics;
  return { chars: text.replace(/\s/g, "").length, photos, heads: m.heads, videos, list: m.hasList || m.hasTable };
}

/** 검색어 상위 네이버 블로그 글 5편의 글자 수·사진 수·소제목 수를 읽어 내 초안과 견준다. 검색 1회 + 글 화면 5장. */
export async function compareRivals(keyword: string, mineIn: { url?: string; title?: string; body?: string; photos?: number | null } | null, now = Date.now()): Promise<RivalResult> {
  const notes: string[] = [];
  const items = await naverSearch("blog", keyword, "sim", 30);
  const mineAt = mineIn?.url ? parsePostUrl(mineIn.url) : null;
  const targets = items.map((it, i) => ({ it, rank: i + 1, at: parsePostUrl(it.link) })).filter((x) => x.at && !(mineAt && x.at.logNo === mineAt.logNo)).slice(0, 5);
  if (!targets.length) throw new Error("이 검색어의 상위에서 네이버 블로그 글을 찾지 못했습니다.");
  const rows = await Promise.all(targets.map(async ({ it, rank, at }): Promise<RivalRow | null> => {
    try {
      const b = await fetchNaverPost(at!.blogId, at!.logNo);
      const t = postDate(it.postdate);
      return { rank, title: it.title, url: `https://blog.naver.com/${at!.blogId}/${at!.logNo}`, blogger: it.bloggername || at!.blogId, ageDays: isNaN(t) ? null : Math.max(0, Math.round((now - t) / DAY)), ...shapeOf(it.title, b.text, b.photos, b.videos) };
    } catch { return null; }
  }));
  const rivals = rows.filter((r): r is RivalRow => !!r);
  if (rivals.length < targets.length) notes.push(`상위 글 ${targets.length}편 중 ${targets.length - rivals.length}편은 본문을 읽지 못해 뺐습니다.`);
  const mean = (f: (r: RivalRow) => number) => Math.round(rivals.reduce((s, r) => s + f(r), 0) / rivals.length);
  const avg: PostShape | null = rivals.length ? { chars: mean((r) => r.chars), photos: mean((r) => r.photos), heads: mean((r) => r.heads), videos: mean((r) => r.videos), list: rivals.filter((r) => r.list).length * 2 >= rivals.length } : null;

  let mine: RivalResult["mine"] = null;
  try {
    if (mineAt) { const b = await fetchNaverPost(mineAt.blogId, mineAt.logNo); mine = { title: b.title, ...shapeOf(b.title, b.text, b.photos, b.videos) }; }
    else if (mineIn?.body?.trim()) {
      const m = runRules({ title: mineIn.title || "", body: mineIn.body, stage: "pre", photosManual: mineIn.photos ?? null }).metrics;
      mine = { title: mineIn.title || "내 초안", chars: m.chars, photos: mineIn.photos ?? m.imgN, heads: m.heads, videos: 0, list: m.hasList || m.hasTable };
    }
  } catch (e) { notes.push(`내 글을 읽지 못했습니다: ${e instanceof Error ? e.message : String(e)}`); }

  const tips: string[] = [];
  if (mine && avg) {
    if (mine.chars < avg.chars * 0.8) tips.push(`글자 수가 상위 글 평균 ${avg.chars.toLocaleString("ko-KR")}자보다 ${(avg.chars - mine.chars).toLocaleString("ko-KR")}자 적어요. 빠진 단계나 직접 해 본 내용을 더 넣어 보세요.`);
    else if (mine.chars > avg.chars * 1.8) tips.push(`글자 수가 상위 글 평균의 ${(mine.chars / avg.chars).toFixed(1)}배예요. 핵심이 묻히지 않게 요약을 맨 위에 두세요.`);
    if (mine.photos < avg.photos * 0.7) tips.push(`사진이 상위 글 평균 ${avg.photos}장보다 ${avg.photos - mine.photos}장 적어요. 단계마다 직접 찍은 사진이나 캡처를 넣어 보세요.`);
    if (mine.heads < Math.max(2, avg.heads - 1)) tips.push(`소제목이 ${mine.heads}개로 상위 글 평균 ${avg.heads}개보다 적어요. 내용을 소제목으로 나눠 주세요.`);
    if (avg.list && !mine.list) tips.push("상위 글 절반 이상이 목록이나 표를 씁니다. 순서나 비교는 목록·표로 정리해 보세요.");
    if (!tips.length) tips.push("글자 수, 사진 수, 소제목 수가 상위 글과 비슷하거나 더 넉넉해요. 내용의 정확함과 직접 해 본 경험으로 차이를 내세요.");
  }
  return { keyword, rivals, avg, mine, tips, notes };
}
