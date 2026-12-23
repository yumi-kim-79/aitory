// 내 블로그 맞춤 추천: 진단에서 넣은 블로그(네이버·티스토리·워드프레스)나 글 주소를 읽어
// 그 블로그의 주제에 맞는 검색어와 글 주제를 골라 준다.
// 네이버 검색·검색광고·데이터랩 API 결과를 쓰므로 무료 기능이고, 결과를 서버에 저장하지 않는다. AI는 쓰지 않는다.
import { adKeywords, AdKeyword, naverAdReady, naverSearch, searchTrend } from "./naver";
import { fetchNaverPost, fetchPostList, resolvePostUrl } from "./naver-blog";
import { storedPosts } from "./my-posts";
import { detectBlog, platformLabel, PlatformKey } from "./platforms";
import { mergeWebPosts, webPostList } from "./analyze-web";
import { decodeEntities, fetchWebPost } from "./web-post";
import { growthOf, guessKeyword, norm, postDate, seedWords, STOP, tailWord, trimJosa } from "./write-prep";

const DAY = 86400000;
export const MAX_SEEDS = 5;
/** 주제 낱말 후보를 넉넉히 뽑아 둘 때의 수. 앞 MAX_SEEDS개를 쓰고 나머지는 연관 검색어가 없는 낱말을 바꿀 때 쓴다. */
export const SEED_POOL = 12;

export interface SourceInfo {
  /** blog: 블로그 전체를 읽음, post: 글 한 편을 읽음(그 글이 실린 블로그의 글 목록도 함께 읽는다), none: 읽은 것 없음 */
  kind: "blog" | "post" | "none";
  platform: PlatformKey | "";
  /** 화면에 보여 줄 이름: "네이버 블로그 app_monster" */
  label: string;
  /** 읽은 글 수 */
  posts: number;
  postTitle?: string;
}
export interface Source extends SourceInfo {
  titles: string[]; tags: string[]; categories: string[];
  /** 태그가 달린 글 수. 거의 모든 글에 붙은 태그(블로그 이름 등)를 가려낼 때 쓴다 */
  tagged?: number;
  /** 반응(댓글+공감)이 많았던 글 */
  hot: { title: string; url: string; reactions: number }[];
  /** 글 한 편에서 뽑은 낱말(제목 낱말이 먼저) */
  postWords: string[];
  notes: string[];
}

const words = (s: string) => s.split(/[^0-9A-Za-z가-힣+#.]+/).map(trimJosa).filter((w) => w.length >= 2 && w.length <= 12 && !/^\d/.test(w) && !tailWord(w) && !STOP.has(w.toLowerCase()));

/** 제목 맨 앞 말머리("[안내]", "【공지】", "(사전 안내)")를 뗀다. 말머리뿐인 제목은 그대로 둔다. */
export const noHead = (t: string) => t.replace(/^\s*(?:(?:\[[^\]]{0,20}\]|【[^】]{0,20}】|\([^)]{0,20}\))\s*)+/, "").trim() || t.trim();
// 네이버 글 제목에는 &mdash; 같은 HTML 문자가 그대로 올 때가 있어 풀어서 쓴다
const cleanTitle = (t: string) => noHead(decodeEntities(t || ""));
// 서로 포함 관계인 낱말(개인정보유출/정보유출). 두 낱말을 묶은 것("카페24 챗GPT")은 낱말 하나와 견주지 않는다.
const overlap = (a: string, b: string) => { const x = norm(a), y = norm(b); return x === y || (!/\s/.test(a.trim()) && !/\s/.test(b.trim()) && (x.includes(y) || y.includes(x))); };

/** 글 한 편의 주제 낱말: 제목의 앞 두 낱말(묶음), 제목 낱말, 본문에 4번 넘게 나온 낱말 순서. */
export function postSeedWords(title: string, text: string, max = MAX_SEEDS): string[] {
  const out: string[] = [];
  const push = (w: string) => { if (w && !out.some((x) => norm(x) === norm(w))) out.push(w); };
  const tw = words(cleanTitle(title));
  if (tw.length >= 2) push(guessKeyword(tw.slice(0, 2).join(" ")));
  const count = new Map<string, number>();
  words(text.slice(0, 20000)).forEach((w) => count.set(w, (count.get(w) || 0) + 1));
  // 제목 낱말은 본문에도 나온 것을 먼저 넣는다
  [...tw].sort((a, b) => (count.get(b) || 0) - (count.get(a) || 0)).forEach(push);
  [...count.entries()].filter(([, n]) => n >= 4).sort((a, b) => b[1] - a[1]).forEach(([w]) => push(w));
  return out.slice(0, max);
}

/** 입력값(블로그 아이디, 블로그 주소, 글 주소)을 읽어 추천에 쓸 재료를 모은다. */
export async function readSource(input: string): Promise<Source> {
  const src: Source = { kind: "none", platform: "", label: "", posts: 0, titles: [], tags: [], categories: [], hot: [], postWords: [], notes: [] };
  const s = input.trim();
  if (!s) return src;
  const isUrl = /[./]/.test(s);
  const naverPost = isUrl ? await resolvePostUrl(s) : null;
  const ref = naverPost ? detectBlog(naverPost.blogId) : detectBlog(s);
  if (!ref) throw new Error("블로그 아이디나 주소, 글 주소를 확인해 주세요.");
  src.platform = ref.platform;
  src.label = `${platformLabel(ref.platform)} ${ref.id}`;

  // 글 한 편
  if (naverPost) {
    try {
      const b = await fetchNaverPost(naverPost.blogId, naverPost.logNo);
      src.kind = "post"; src.postTitle = decodeEntities(b.title); src.postWords = postSeedWords(b.title, b.text);
    } catch (e) { src.notes.push(`글을 읽지 못해 블로그 전체로 추천합니다: ${e instanceof Error ? e.message : String(e)}`); }
  } else if (ref.platform !== "naver") {
    let path = "";
    try { path = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`).pathname.replace(/\/+$/, ""); } catch { /* 주소가 아니면 블로그로 본다 */ }
    const homePath = (() => { try { return new URL(ref.home).pathname.replace(/\/+$/, ""); } catch { return ""; } })();
    if (path && path !== homePath && !/^\/(rss|feed|category|tag|archive)\b/.test(path)) {
      try {
        const b = await fetchWebPost(s);
        if (b.chars >= 200) { src.kind = "post"; src.postTitle = b.title; src.postWords = postSeedWords(b.title, b.text); src.platform = b.platform; src.label = `${platformLabel(b.platform)} ${ref.id}`; }
      } catch (e) { src.notes.push(`글을 읽지 못해 블로그 전체로 추천합니다: ${e instanceof Error ? e.message : String(e)}`); }
    }
  }

  // 그 블로그의 글 목록
  try {
    if (ref.platform === "naver") {
      const stored = (await storedPosts(ref.id).catch(() => [])).sort((x, y) => (y.publishedAt || "").localeCompare(x.publishedAt || "")).slice(0, 200);
      src.titles = stored.map((p) => cleanTitle(p.title)).filter(Boolean);
      src.tags = stored.flatMap((p) => p.tags || []); src.tagged = stored.filter((p) => p.tags?.length).length;
      src.categories = stored.map((p) => p.category).filter((c): c is string => !!c);
      src.hot = stored.map((p) => ({ title: cleanTitle(p.title), url: p.url || `https://blog.naver.com/${ref.id}/${p.logNo}`, reactions: (p.comments || 0) + (p.likes || 0) }));
      if (src.titles.length < 10) {
        const live = await fetchPostList(ref.id, 90, 3).catch(() => []);
        const have = new Set(src.titles);
        live.forEach((p) => {
          const title = cleanTitle(p.title);
          if (!title || have.has(title)) return;
          src.titles.push(title);
          if (p.category) src.categories.push(p.category);
          src.hot.push({ title, url: `https://blog.naver.com/${ref.id}/${p.logNo}`, reactions: p.noReactions ? 0 : (p.comments || 0) + (p.likes || 0) });
        });
      }
    } else {
      const { feed, live } = await webPostList(ref);
      const { posts } = await mergeWebPosts(ref.storeId, live);
      const recent = posts.slice(0, 200);
      src.titles = recent.map((p) => cleanTitle(p.title)).filter(Boolean);
      src.tags = recent.flatMap((p) => p.tags || []); src.tagged = recent.filter((p) => p.tags?.length).length;
      src.categories = recent.map((p) => p.category).filter((c): c is string => !!c);
      if (src.kind !== "post") { src.platform = feed.platform; src.label = `${platformLabel(feed.platform)} ${ref.id}`; }
    }
  } catch (e) {
    if (src.kind !== "post") throw new Error(`블로그 글 목록을 읽지 못했습니다: ${e instanceof Error ? e.message : String(e)}`);
    src.notes.push("블로그의 다른 글 목록은 읽지 못해 이 글 한 편만 보고 추천합니다.");
  }
  if (src.kind !== "post") {
    if (!src.titles.length) throw new Error("블로그 글을 찾지 못했습니다. 아이디나 주소를 확인해 주세요.");
    src.kind = "blog";
  }
  src.posts = src.titles.length;
  src.hot = src.hot.filter((h) => h.reactions > 0 && h.title).sort((a, b) => b.reactions - a.reactions).slice(0, 3);
  return src;
}

/** 글 한 편의 낱말(postWords)과 같은 제목에 함께 나온 적이 있는 낱말인지 알려 주는 함수를 만든다. */
const alongside = (src: Pick<Source, "titles" | "postWords">) => {
  const pw = src.postWords.flatMap((w) => w.split(/\s+/)).map(norm).filter((w) => w.length >= 2), mine = src.titles.map(norm);
  return (w: string) => { const k = norm(w); return mine.some((t) => t.includes(k) && pw.some((p) => p !== k && t.includes(p))); };
};

/**
 * 재료에서 주제 낱말을 고른다. 글 주소를 넣었으면 그 글의 낱말이 먼저고, 남는 자리를 블로그 전체의 낱말로 채운다.
 * max를 SEED_POOL로 주면 바꿔 쓸 후보까지 넉넉히 돌려준다.
 */
export function sourceSeeds(src: Source, max = MAX_SEEDS): string[] {
  const out: string[] = [];
  const push = (w: string) => { if (w && out.length < max && !out.some((x) => overlap(x, w))) out.push(w); };
  // 태그를 단 글의 절반 넘게 붙은 태그(블로그 이름 등)는 주제를 알려 주지 못해 뺀다(태그 단 글이 10편 이상일 때)
  const tagKey = (t: string) => norm(t.replace(/^#/, ""));
  const tagCount = new Map<string, number>();
  src.tags.forEach((t) => tagCount.set(tagKey(t), (tagCount.get(tagKey(t)) || 0) + 1));
  const base = src.tagged ?? src.titles.length;
  const tags = base >= 10 ? src.tags.filter((t) => (tagCount.get(tagKey(t)) || 0) <= base * 0.5) : src.tags;
  let blog = seedWords(src.titles.slice(0, 60), tags, src.categories, max * 2 + 6);
  if (src.kind === "post") {
    src.postWords.slice(0, 3).forEach(push);
    // 그 글의 낱말과 같은 제목에 함께 나온 적이 있는 블로그 낱말을 먼저 쓴다
    const together = alongside(src);
    blog = [...blog.filter(together), ...blog.filter((w) => !together(w))];
  }
  blog.forEach(push);
  src.postWords.forEach(push);
  return out;
}
/**
 * 연관 검색어가 없는 주제 낱말을 대신할 후보(pool의 MAX_SEEDS번째 뒤).
 * 글 주소를 넣었을 때는 그 글의 낱말이거나 같은 제목에 함께 나온 낱말만 남긴다. 무관한 블로그 낱말로 바꾸느니 빈 채로 두는 편이 낫다.
 */
export function sourceSpare(src: Source, pool: string[]): string[] {
  const rest = pool.slice(MAX_SEEDS);
  if (src.kind !== "post") return rest;
  const together = alongside(src);
  return rest.filter((w) => src.postWords.some((p) => norm(p) === norm(w)) || together(w));
}
export const sourceInfo = (s: Source): SourceInfo => ({ kind: s.kind, platform: s.platform, label: s.label, posts: s.posts, ...(s.postTitle ? { postTitle: s.postTitle } : {}) });

export interface RecKeyword {
  keyword: string; seed: string; volume: number;
  /** 최근 30일 동안 이 검색어를 제목에 쓴 글 수(블로그 검색 정확도순 100건 기준). 못 구하면 null */
  match30d: number | null;
  /** 최근 2주 검색 흐름이 그 앞 4주보다 얼마나 올랐나(%). 못 구하면 null */
  growth: number | null;
  /** 추천 점수(0~100): 검색량 35 + 경쟁 40 + 검색 흐름 25, 내 글과 겹치는 검색어는 +8(최대 100) */
  score: number;
  level: "빈틈" | "보통" | "경쟁 많음" | "확인 못 함";
  why: string;
}
export interface RecTopic { topic: string; keyword: string; angle: string; why: string; followUp?: string }
export interface SeedStat { seed: string; volume: number | null; myPosts: number; found: number }
export interface Recommendation { seeds: string[]; seedStats: SeedStat[]; keywords: RecKeyword[]; topics: RecTopic[]; skipped: number; notes: string[] }

/** 붙여 쓴 검색어("아이폰배터리교체")를 블로그 글 제목에 실제로 쓰인 띄어쓰기로 되돌린다. 못 찾으면 그대로 둔다. */
export function spacedLike(keyword: string, titles: string[]): string {
  const chars = [...keyword.replace(/\s/g, "")];
  if (chars.length < 3 || chars.length > 25) return keyword;
  const re = new RegExp(chars.map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s?"), "i");
  const seen = new Map<string, number>();
  titles.forEach((t) => { const m = t.match(re)?.[0].replace(/\s+/g, " ").trim(); if (m) seen.set(m, (seen.get(m) || 0) + 1); });
  const rank = [...seen.entries()].sort((a, b) => b[1] - a[1]);
  const spaced = rank.find(([f]) => f.includes(" ")), tight = rank.find(([f]) => !f.includes(" "));
  // 띄어 쓴 표기가 하나라도 있으면, 붙여 쓴 표기가 그 2배 이상 많을 때만 붙여 쓴 쪽을 고른다
  if (!spaced) return tight ? tight[0] : keyword;
  return tight && tight[1] >= spaced[1] * 2 ? tight[0] : spaced[0];
}

const ANGLES: { re: RegExp; angle: string; make: (k: string) => string; tip: string }[] = [
  { re: /(오류|에러|안됨|안될때|안돼|해결|문제|고장|먹통|느려)/, angle: "문제 해결", make: (k) => `${k}, 원인별 해결 방법`, tip: "내가 겪은 증상과 해결한 순서를 화면 캡처와 함께 적으세요." },
  { re: /(비교|차이|vs|대신)/i, angle: "비교", make: (k) => `${k}, 표로 정리한 비교`, tip: "기준 3~4개를 정해 표로 나란히 보여 주세요." },
  { re: /(가격|비용|요금|수수료|견적|얼마|할인|무료)/, angle: "비용 정리", make: (k) => `${k}, 실제로 든 돈 정리`, tip: "날짜와 금액을 숫자로 적고, 확인한 곳을 밝혀 주세요." },
  { re: /(추천|순위|종류|베스트|top)/i, angle: "골라 주기", make: (k) => `${k}, 상황별로 고르는 기준`, tip: "누구에게 어떤 것이 맞는지 상황별로 나눠 주세요." },
  { re: /(후기|리뷰|장단점|단점|장점|사용기|내돈내산)/, angle: "직접 써 본 후기", make: (k) => `${k}, 직접 써 보고 느낀 장단점`, tip: "쓴 기간과 좋았던 점·아쉬운 점을 사진과 함께 적으세요." },
  { re: /(방법|하는법|설정|사용법|신청|가입|설치|해지|변경|연결|등록|만들기|다운로드|업데이트)/, angle: "따라 하기", make: (k) => `${k}, 순서대로 따라 하기`, tip: "직접 한 화면을 단계마다 캡처해 번호를 붙여 주세요." },
  { re: /(뜻|의미|이란|개념|정의)/, angle: "쉬운 설명", make: (k) => `${k}, 처음 듣는 사람을 위한 설명`, tip: "한 문장 요약을 맨 위에 두고 예시를 하나 들어 주세요." },
];
const PLAIN: { angle: string; make: (k: string) => string; tip: string }[] = [
  { angle: "입문 안내", make: (k) => `${k}, 처음 하는 사람이 알아야 할 것`, tip: "시작 전에 알아야 할 것 3~5가지를 소제목으로 나눠 주세요." },
  { angle: "직접 해 본 정리", make: (k) => `${k}, 직접 해 보고 정리한 핵심`, tip: "해 본 날짜와 결과를 먼저 적고 과정을 풀어 주세요." },
  { angle: "자주 묻는 질문", make: (k) => `${k}, 자주 묻는 질문 정리`, tip: "질문을 소제목으로, 답은 첫 문장에 적어 주세요." },
];

// 공격·불법·성인·도박·대출 의도의 검색어는 검색량이 있어도 글감으로 권하지 않는다(블로그와 글쓴이에게 해가 될 수 있다).
// 다만 사용자가 고른 주제 낱말 자체에 들어 있는 말(예: 주제가 "대출")이면 거르지 않는다.
const BAD = /해킹(하는|하기|프로그램|툴|의뢰|공부|배우|방법|어플|앱|사이트)|크랙|불법|토렌트|무료보기|다시보기|성인|야동|도박|카지노|토토|바카라|대출/i;
// 사이트를 찾아가려는 검색어. 블로그 글이 필요 없는 검색이라 경쟁 글 0편이 빈틈이 아님. BAD와 같은 예외를 둔다.
const NAVI = /로그인|홈페이지|고객센터|바로가기|사이트|관리자|관리시스템|시스템|센터|전화번호|주소|본사|채용|주가|주식|공식|앱다운|다운로드|설치파일/i;
const unfit = (keyword: string, seed: string) => [BAD, NAVI].some((re) => { const m = norm(keyword).match(re); return !!m && !norm(seed).includes(m[0].toLowerCase()); });
// 영문·숫자로만 된 주제 낱말(AI, IT)은 낱말 경계로 맞춘다: 앞뒤가 영문자가 아니어야 한다(OpenAI, AICE는 아님, "AI 종류"·"생성형AI"는 맞음)
const holds = (keyword: string, key: string) => (/^[a-z0-9+#.]+$/.test(key) ? new RegExp(`(^|[^a-z])${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z])`).test(norm(keyword)) : norm(keyword).includes(key));
// 표기만 다른 같은 검색어("아이폰 16 Pro"/"아이폰16프로")를 한 열쇠로 모은다
const VARIANT: [string, string][] = [["pro", "프로"], ["max", "맥스"], ["plus", "플러스"], ["mini", "미니"], ["air", "에어"], ["ultra", "울트라"]];
const sameKey = (keyword: string) => VARIANT.reduce((k, [en, ko]) => k.split(en).join(ko), norm(keyword));

/** 조사 은/는을 받침에 맞게 고른다. */
const eunNeun = (w: string) => { const c = w.charCodeAt(w.length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 > 0 ? "은" : "는"; };
const levelOf = (m: number | null): RecKeyword["level"] => (m == null ? "확인 못 함" : m <= 3 ? "빈틈" : m <= 9 ? "보통" : "경쟁 많음");
const num = (n: number) => n.toLocaleString("ko-KR");

/**
 * 주제 낱말의 연관 검색어 가운데 아직 내가 쓰지 않은 것을 검색량·경쟁·검색 흐름으로 점수 매겨 추천하고, 그 검색어로 쓸 글 주제를 만든다.
 * 호출 수: 검색광고 주제 낱말 수(최대 5, 낱말을 바꾸면 4회 더) + 블로그 검색 최대 12회 + 검색어트렌드 최대 3회.
 * opts.spare: 연관 검색어가 하나도 없는 주제 낱말을 대신할 후보(자동으로 고른 낱말일 때만 준다).
 */
export async function recommend(seedsIn: string[], src: Pick<Source, "titles" | "hot">, opts: { spare?: string[]; now?: number } = {}): Promise<Recommendation> {
  const now = opts.now ?? Date.now();
  const notes: string[] = [];
  const seeds: string[] = [];
  seedsIn.map((s) => s.trim()).filter(Boolean).forEach((s) => { if (seeds.length < MAX_SEEDS && !seeds.some((x) => norm(x) === norm(s))) seeds.push(s); });
  if (!seeds.length) throw new Error("주제 낱말을 한 개 이상 넣어 주세요.");
  if (!naverAdReady()) throw new Error("검색광고 API 키가 없어 연관 검색어를 가져올 수 없습니다.");
  const mine = src.titles.map(norm);
  const wrote = (k: string) => { const n = norm(k); return mine.some((t) => t.includes(n)); };
  const mineWords = new Set(src.titles.flatMap((t) => t.split(/[^0-9A-Za-z가-힣+#.]+/).map(trimJosa)).map((w) => w.toLowerCase()));

  type Looked = { list: (AdKeyword & { seed: string })[]; stat: SeedStat; skipped: number; error?: string };
  const look = async (seed: string): Promise<Looked> => {
    const key = norm(seed);
    const myPosts = mine.filter((t) => t.includes(key)).length;
    try {
      // 검색광고 API는 잇달아 부르면 429를 줄 때가 있어 잠깐 쉬고 한 번 더 부른다
      const all = await adKeywords(seed).catch(async (e) => { if (!/429/.test(String(e))) throw e; await new Promise((r) => setTimeout(r, 900)); return adKeywords(seed); });
      const rel = all.filter((k) => holds(k.keyword, key) && norm(k.keyword) !== key && k.total >= 50 && k.total <= 300000 && !unfit(k.keyword, seed));
      // 표기만 다른 중복은 검색량이 큰 하나만 둔다
      const once = new Set<string>();
      const unwritten = rel.filter((k) => !wrote(k.keyword));
      const fresh = unwritten.sort((a, b) => b.total - a.total).filter((k) => !once.has(sameKey(k.keyword)) && !!once.add(sameKey(k.keyword)));
      // 월 300~30,000회 검색어가 블로그 글 한 편으로 노리기 좋아 먼저 본다
      const band = (k: AdKeyword) => (k.total >= 300 && k.total <= 30000 ? 0 : 1);
      return { list: fresh.sort((a, b) => band(a) - band(b) || b.total - a.total).slice(0, 8).map((k) => ({ ...k, seed })), stat: { seed, volume: all.find((k) => norm(k.keyword) === key)?.total ?? null, myPosts, found: fresh.length }, skipped: rel.length - unwritten.length };
    } catch (e) {
      return { list: [], stat: { seed, volume: null, myPosts, found: 0 }, skipped: 0, error: e instanceof Error ? e.message : String(e) };
    }
  };
  const looked = await Promise.all(seeds.map(look));
  // 연관 검색어가 하나도 없는 낱말은 남은 후보로 바꿔 다시 찾는다(추가 조회는 4회까지)
  const spare = (opts.spare || []).map((s) => s.trim()).filter(Boolean);
  const swapped: string[] = [];
  let extra = 0;
  for (let i = 0; i < seeds.length; i++) {
    if (looked[i].stat.found || looked[i].error) continue;
    while (spare.length && extra < 4) {
      const next = spare.shift()!;
      if (seeds.some((x) => norm(x) === norm(next))) continue;
      extra++;
      const again = await look(next);
      if (!again.stat.found) continue;
      swapped.push(seeds[i]); seeds[i] = next; looked[i] = again;
      break;
    }
  }
  if (swapped.length) notes.push(`${swapped.map((w) => `「${w}」`).join(", ")}${eunNeun(swapped[swapped.length - 1])} 연관 검색어가 없어 다른 주제 낱말로 바꿨습니다.`);
  looked.forEach((l) => { if (l.error) notes.push(`${l.stat.seed}: ${l.error}`); else if (!l.stat.found) notes.push(`${l.stat.seed}: 아직 쓰지 않은 연관 검색어가 없습니다. 낱말을 바꿔 보세요.`); });
  const seedStats = looked.map((l) => l.stat), perSeed = looked.map((l) => l.list);
  const skipped = looked.reduce((n, l) => n + l.skipped, 0);
  // 주제 낱말마다 돌아가며 하나씩 뽑아 한 낱말에 쏠리지 않게 한다
  const cands: (AdKeyword & { seed: string })[] = [];
  const seenKey = new Set<string>();
  for (let r = 0; r < 8 && cands.length < 12; r++) {
    for (const list of perSeed) {
      const k = list?.[r];
      if (!k || cands.length >= 12 || seenKey.has(sameKey(k.keyword))) continue;
      seenKey.add(sameKey(k.keyword)); cands.push(k);
    }
  }
  if (!cands.length) return { seeds, seedStats, keywords: [], topics: [], skipped, notes };

  const match = new Map<string, number | null>(), shown = new Map<string, string>(), growth = new Map<string, number | null>();
  const searchJob = (async () => {
    for (let i = 0; i < cands.length; i += 6) {
      await Promise.all(cands.slice(i, i + 6).map(async (k) => {
        try {
          const key = norm(k.keyword);
          const items = await naverSearch("blog", k.keyword, "sim", 100);
          match.set(k.keyword, items.filter((it) => norm(it.title).includes(key) && now - postDate(it.postdate) <= 30 * DAY).length);
          shown.set(k.keyword, spacedLike(k.keyword, items.map((it) => it.title)));
        } catch (e) {
          match.set(k.keyword, null);
          if (!notes.some((n) => n.startsWith("경쟁 글 수"))) notes.push(`경쟁 글 수를 읽지 못한 검색어가 있습니다: ${e instanceof Error ? e.message : String(e)}`);
        }
      }));
    }
  })();
  const trendJob = (async () => {
    // 한 번에 조회한 검색어끼리 상대값으로 나오므로, 검색량이 비슷한 것끼리 묶어야 작은 검색어가 0으로 눌리지 않는다
    const bySize = [...cands].sort((a, b) => b.total - a.total);
    for (let i = 0; i < bySize.length; i += 5) {
      const group = bySize.slice(i, i + 5);
      try {
        const series = await searchTrend(group.map((k) => k.keyword), 60, "date");
        group.forEach((k) => growth.set(k.keyword, growthOf(series.find((s) => norm(s.title) === norm(k.keyword))?.data || [])));
      } catch (e) { if (!notes.some((n) => n.startsWith("검색 흐름"))) notes.push(`검색 흐름을 읽지 못했습니다: ${e instanceof Error ? e.message : String(e)}`); }
    }
  })();
  await Promise.all([searchJob, trendJob]);

  const keywords = cands.map((k): RecKeyword => {
    const m = match.get(k.keyword) ?? null, g = growth.get(k.keyword) ?? null, v = k.total;
    const demand = v >= 5000 ? 35 : v >= 1000 ? 30 : v >= 300 ? 22 : v >= 100 ? 14 : 6;
    const rivals = m == null ? null : m <= 3 ? 40 : m <= 6 ? 28 : m <= 10 ? 15 : 5;
    const flow = g == null ? null : g >= 10 ? 25 : g > -10 ? 15 : 5;
    // 경쟁 글 수나 검색 흐름을 읽지 못했으면 그 항목은 빼고, 읽은 항목만으로 100점에 맞춘다
    const base = Math.round(((demand + (rivals ?? 0) + (flow ?? 0)) / (35 + (rivals == null ? 0 : 40) + (flow == null ? 0 : 25))) * 100);
    const why = [
      `월 ${num(v)}회 검색`,
      m == null ? "" : `최근 30일 같은 제목 글 ${m}편`,
      g == null ? "" : g >= 10 ? `최근 2주 검색 ${g}% 증가` : g <= -10 ? `최근 2주 검색 ${Math.abs(g)}% 감소` : "검색 흐름 비슷",
    ].filter(Boolean).join(" · ");
    // 검색어에서 주제 낱말을 뺀 나머지 낱말이 내 글 제목의 낱말과 정확히 같으면 내 블로그와 가까운 검색어로 보고 8점을 더한다(부분 문자열은 치지 않는다)
    const name = shown.get(k.keyword) || k.keyword, key = norm(k.seed);
    const close = name.split(/\s+/).flatMap((w) => norm(w).split(key)).some((w) => w.length >= 2 && !/^\d+$/.test(w) && !STOP.has(w) && mineWords.has(w));
    return { keyword: name, seed: k.seed, volume: v, match30d: m, growth: g, score: Math.min(100, base + (close ? 8 : 0)), level: levelOf(m), why: close ? `${why} · 내 글에서 다룬 낱말과 겹쳐요` : why };
  }).sort((a, b) => b.score - a.score || b.volume - a.volume);

  // 글 주제: 점수 높은 검색어부터, 검색어의 성격(방법·비교·가격 …)에 맞는 글 형태를 붙인다
  const topics: RecTopic[] = [];
  const perSeedCount = new Map<string, number>();
  let plain = 0;
  for (const k of keywords) {
    if (topics.length >= 6) break;
    if ((perSeedCount.get(k.seed) || 0) >= 3) continue;
    perSeedCount.set(k.seed, (perSeedCount.get(k.seed) || 0) + 1);
    const a = ANGLES.find((x) => x.re.test(norm(k.keyword))) || PLAIN[plain++ % PLAIN.length];
    const st = seedStats.find((s) => s.seed === k.seed);
    const link = st && st.myPosts >= 3 ? `"${k.seed}" 글을 이미 ${st.myPosts}편 써서 이어 쓰기 좋아요.` : st && st.myPosts === 0 ? `"${k.seed}" 주제의 첫 글이 됩니다.` : "";
    topics.push({ topic: a.make(k.keyword), keyword: k.keyword, angle: a.angle, why: [k.why, link].filter(Boolean).join(" · "), followUp: a.tip });
  }
  src.hot.slice(0, 2).forEach((h) => {
    const kw = guessKeyword(h.title);
    if (!kw) return;
    topics.push({ topic: `"${h.title.length > 28 ? `${h.title.slice(0, 28)}…` : h.title}" 후속 글`, keyword: kw, angle: "반응 좋았던 글 이어 쓰기", why: `댓글과 공감이 ${num(h.reactions)}개로 내 블로그에서 반응이 좋았던 글입니다.`, followUp: "그 뒤 달라진 점이나 댓글로 받은 질문을 다뤄 보세요." });
  });
  return { seeds, seedStats, keywords, topics, skipped, notes };
}
