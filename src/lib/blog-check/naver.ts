import crypto from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase-admin";
import { keywordGrade } from "./rubric";

const HUB = "https://naverapihub.apigw.ntruss.com/search/v1";
export const DAILY_SEARCH_LIMIT = 2000;

export interface NaverItem { title: string; link: string; description: string; bloggername?: string; bloggerlink?: string; postdate?: string; pubDate?: string }

const strip = (s: string) => (s || "").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const kstToday = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);

export function naverSearchReady() {
  return !!(process.env.NAVER_HUB_CLIENT_ID && process.env.NAVER_HUB_CLIENT_SECRET);
}
export function naverAdReady() {
  return !!(process.env.NAVER_AD_ACCESS_LICENSE && process.env.NAVER_AD_SECRET_KEY && process.env.NAVER_AD_CUSTOMER_ID);
}

async function bumpUsage(field: "naverSearch" | "naverAd", n = 1) {
  try {
    await adminDb.collection("blogcheck_usage").doc(kstToday()).set({ [field]: FieldValue.increment(n) }, { merge: true });
  } catch (e) {
    console.error("[blog-check] 사용량 기록 실패:", e instanceof Error ? e.message : e);
  }
}
export async function bumpClaudeUsage(inputTokens = 0, outputTokens = 0) {
  try {
    await adminDb.collection("blogcheck_usage").doc(kstToday()).set(
      { claudeCalls: FieldValue.increment(1), claudeInputTokens: FieldValue.increment(inputTokens), claudeOutputTokens: FieldValue.increment(outputTokens) },
      { merge: true },
    );
  } catch (e) {
    console.error("[blog-check] 사용량 기록 실패:", e instanceof Error ? e.message : e);
  }
}

async function searchUsedToday(): Promise<number> {
  try {
    const d = await adminDb.collection("blogcheck_usage").doc(kstToday()).get();
    return (d.data()?.naverSearch as number) || 0;
  } catch { return 0; }
}

/** 네이버 검색 API (블로그/뉴스). sort: sim=정확도순, date=최신순 */
export async function naverSearch(kind: "blog" | "news", query: string, sort: "sim" | "date", display = 100): Promise<NaverItem[]> {
  if (!naverSearchReady()) throw new Error("네이버 검색 API 키(NAVER_HUB_CLIENT_ID, NAVER_HUB_CLIENT_SECRET)가 설정되지 않았습니다.");
  if ((await searchUsedToday()) >= DAILY_SEARCH_LIMIT) throw new Error(`오늘 네이버 검색 사용량이 ${DAILY_SEARCH_LIMIT}회를 넘어 멈췄습니다.`);
  const url = `${HUB}/${kind}?query=${encodeURIComponent(query)}&display=${display}&sort=${sort}`;
  const res = await fetch(url, {
    headers: {
      "X-NCP-APIGW-API-KEY-ID": process.env.NAVER_HUB_CLIENT_ID!,
      "X-NCP-APIGW-API-KEY": process.env.NAVER_HUB_CLIENT_SECRET!,
    },
    cache: "no-store",
  });
  await bumpUsage("naverSearch");
  if (!res.ok) throw new Error(`네이버 검색 API 오류 (${res.status})`);
  const data = (await res.json()) as { items?: NaverItem[] };
  return (data.items || []).map((it) => ({ ...it, title: strip(it.title), description: strip(it.description) }));
}

export interface AdKeyword { keyword: string; pc: number; mobile: number; total: number }

/** 검색광고 API keywordstool: 넣은 검색어와 연관 검색어의 월간 검색수(PC, 모바일). 값이 "< 10"이면 5로 본다. */
export async function adKeywords(keyword: string): Promise<AdKeyword[]> {
  const ts = String(Date.now());
  const path = "/keywordstool";
  const sig = crypto.createHmac("sha256", process.env.NAVER_AD_SECRET_KEY!).update(`${ts}.GET.${path}`).digest("base64");
  const hint = keyword.replace(/\s/g, "");
  const res = await fetch(`https://api.searchad.naver.com${path}?hintKeywords=${encodeURIComponent(hint)}&showDetail=1`, {
    headers: {
      "X-Timestamp": ts,
      "X-API-KEY": process.env.NAVER_AD_ACCESS_LICENSE!,
      "X-Customer": process.env.NAVER_AD_CUSTOMER_ID!,
      "X-Signature": sig,
    },
    cache: "no-store",
  });
  await bumpUsage("naverAd");
  if (!res.ok) throw new Error(`검색광고 API 오류 (${res.status})`);
  const data = (await res.json()) as { keywordList?: { relKeyword: string; monthlyPcQcCnt: number | string; monthlyMobileQcCnt: number | string }[] };
  const n = (v: number | string) => (typeof v === "number" ? v : /</.test(v) ? 5 : Number(String(v).replace(/[^0-9]/g, "")) || 0);
  return (data.keywordList || []).map((k) => ({ keyword: k.relKeyword, pc: n(k.monthlyPcQcCnt), mobile: n(k.monthlyMobileQcCnt), total: n(k.monthlyPcQcCnt) + n(k.monthlyMobileQcCnt) }));
}

/** 월간 검색수(PC+모바일). 검색광고 키가 없으면 null. */
export async function monthlyVolume(keyword: string): Promise<number | null> {
  if (!naverAdReady()) return null;
  const hint = keyword.replace(/\s/g, "").toLowerCase();
  return (await adKeywords(keyword)).find((k) => k.keyword.replace(/\s/g, "").toLowerCase() === hint)?.total ?? 0;
}

export interface KeywordGap {
  keyword: string;
  titleMatch100: number;
  match30d: number;
  match7d: number;
  newPostsPerDay: number | null;
  news24h: number;
  monthlyVolume: number | null;
  topPostAgesDays: number[];
  verdict: string;
  refreshNote: string;
}

const postDate = (s?: string) => (s && /^\d{8}$/.test(s) ? new Date(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T00:00:00+09:00`).getTime() : NaN);

/** 키워드 빈틈 분석. 검색 API 3회 + 검색광고 API 1회. */
export async function keywordGap(keyword: string, now = Date.now()): Promise<KeywordGap> {
  const DAY = 86400000;
  const words = keyword.toLowerCase().split(/\s+/).filter(Boolean);
  const match = (t: string) => { const x = t.toLowerCase(); return words.every((w) => x.includes(w)); };
  const [sim, recent, news, vol] = await Promise.all([
    naverSearch("blog", keyword, "sim", 100),
    naverSearch("blog", keyword, "date", 100),
    naverSearch("news", keyword, "date", 100),
    monthlyVolume(keyword).catch(() => null),
  ]);
  const matched = sim.filter((i) => match(i.title));
  const age = (i: NaverItem) => (now - postDate(i.postdate)) / DAY;
  const match30d = matched.filter((i) => age(i) <= 30).length;
  const match7d = matched.filter((i) => age(i) <= 7).length;
  const rTimes = recent.map((i) => postDate(i.postdate)).filter((t) => !isNaN(t));
  const span = rTimes.length ? Math.max(1, (now - Math.min(...rTimes)) / DAY) : 0;
  const newPostsPerDay = span ? Math.round((rTimes.length / span) * 10) / 10 : null;
  const news24h = news.filter((i) => match(i.title) && i.pubDate && now - new Date(i.pubDate).getTime() <= DAY).length;
  const topPostAgesDays = sim.slice(0, 10).map((i) => Math.max(0, Math.round(age(i)))).filter((n) => !isNaN(n));

  const gap = match30d <= 3;
  const crowded = match30d >= 10 || match7d >= 10;
  const demand = (vol != null && vol >= 500) || news24h >= 5;
  const verdict = crowded ? "경쟁 셈 — 더 구체적으로 좁히기" : gap && demand ? "1순위(빈틈+수요)" : gap ? "빈틈이지만 수요 확인 필요" : demand ? "보통(수요 있음)" : "보통";
  const refreshNote = topPostAgesDays.length >= 5 && topPostAgesDays.every((d) => d <= 7) ? "최신 글 경쟁, 1~2주마다 갱신 필요" : "";
  return { keyword, titleMatch100: matched.length, match30d, match7d, newPostsPerDay, news24h, monthlyVolume: vol, topPostAgesDays, verdict, refreshNote };
}

export interface TrendSeries { title: string; data: { period: string; ratio: number }[] }

/** 데이터랩 검색어트렌드 (API HUB). 검색어는 최대 5개, 각 검색어의 상대 검색량(최고 100)을 돌려준다. */
export async function searchTrend(keywords: string[], days = 90, unit?: "date" | "week" | "month"): Promise<TrendSeries[]> {
  if (!naverSearchReady()) throw new Error("네이버 검색 API 키가 설정되지 않았습니다.");
  const end = new Date(Date.now() + 9 * 3600000 - 86400000);
  const start = new Date(end.getTime() - days * 86400000);
  const res = await fetch("https://naverapihub.apigw.ntruss.com/search-trend/v1/search", {
    method: "POST",
    headers: {
      "X-NCP-APIGW-API-KEY-ID": process.env.NAVER_HUB_CLIENT_ID!,
      "X-NCP-APIGW-API-KEY": process.env.NAVER_HUB_CLIENT_SECRET!,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      startDate: start.toISOString().slice(0, 10),
      endDate: end.toISOString().slice(0, 10),
      timeUnit: unit || (days > 120 ? "week" : "date"),
      keywordGroups: keywords.slice(0, 5).map((k) => ({ groupName: k, keywords: [k] })),
    }),
    cache: "no-store",
  });
  await bumpUsage("naverSearch");
  if (!res.ok) {
    const body = (await res.text()).replace(/\s+/g, " ").slice(0, 160);
    if ([401, 403, 404].includes(res.status)) throw new Error(`검색어트렌드 API를 쓸 수 없습니다 (${res.status}). NAVER API HUB의 Application에 Data Lab(검색어 트렌드)이 추가돼 있는지 확인하세요. 응답: ${body}`);
    throw new Error(`검색어트렌드 API 오류 (${res.status}): ${body}`);
  }
  const data = (await res.json()) as { results?: { title: string; data: { period: string; ratio: number }[] }[] };
  return (data.results || []).map((r) => ({ title: r.title, data: r.data || [] }));
}

export interface KeywordDetail {
  keyword: string;
  pc: number | null; mobile: number | null; total: number | null;
  /** 최근 30일 블로그 발행량. 최신 글 100건이 30일을 채우지 못하면 하루 평균으로 어림한다. */
  monthlyPosts: number | null; postsEstimated: boolean;
  /** 포화율(%) = 월 발행량 / 월 검색량 */
  saturation: number | null;
  /** 지난달 검색량이 그 전달보다 얼마나 늘었나(%) */
  growth: number | null;
  grade: string; nature: string;
  monthly: { period: string; ratio: number }[];
  related: AdKeyword[];
  notes: string[];
}

/** 검색어 하나를 자세히 본다. 검색광고 1회 + 블로그 검색 1회 + 검색어트렌드 1회. */
export async function keywordDetail(keyword: string, now = Date.now()): Promise<KeywordDetail> {
  const DAY = 86400000;
  const notes: string[] = [];
  const hint = keyword.replace(/\s/g, "").toLowerCase();
  const [ads, recent, trend] = await Promise.all([
    naverAdReady() ? adKeywords(keyword).catch((e) => { notes.push(e instanceof Error ? e.message : String(e)); return null; }) : Promise.resolve(null),
    naverSearch("blog", keyword, "date", 100).catch((e) => { notes.push(e instanceof Error ? e.message : String(e)); return null; }),
    searchTrend([keyword], 730, "month").catch((e) => { notes.push(e instanceof Error ? e.message : String(e)); return null; }),
  ]);
  const me = ads?.find((k) => k.keyword.replace(/\s/g, "").toLowerCase() === hint) || null;
  if (!ads) notes.push("검색광고 API 키가 없거나 응답이 없어 검색량을 비웠습니다.");

  let monthlyPosts: number | null = null, postsEstimated = false;
  if (recent) {
    const times = recent.map((i) => postDate(i.postdate)).filter((t) => !isNaN(t));
    const in30 = times.filter((t) => now - t <= 30 * DAY).length;
    if (times.length >= 100 && in30 === times.length) {
      const span = Math.max(1, (now - Math.min(...times)) / DAY);
      monthlyPosts = Math.round((times.length / span) * 30); postsEstimated = true;
    } else monthlyPosts = in30;
  }
  const total = me ? me.total : ads ? 0 : null;
  const saturation = total && monthlyPosts != null ? Math.round((monthlyPosts / total) * 1000) / 10 : null;

  const thisMonth = new Date(now + 9 * 3600000).toISOString().slice(0, 7);
  const monthly = (trend?.[0]?.data || []).filter((d) => d.period.slice(0, 7) !== thisMonth);
  const last = monthly[monthly.length - 1]?.ratio, prev = monthly[monthly.length - 2]?.ratio;
  const growth = last != null && prev ? Math.round(((last - prev) / prev) * 1000) / 10 : null;

  const { grade, nature } = keywordGrade(total, saturation);
  const related = (ads || []).filter((k) => k.keyword.replace(/\s/g, "").toLowerCase() !== hint).sort((a, b) => b.total - a.total).slice(0, 20);
  return { keyword, pc: me?.pc ?? null, mobile: me?.mobile ?? null, total, monthlyPosts, postsEstimated, saturation, growth, grade, nature, monthly, related, notes };
}
