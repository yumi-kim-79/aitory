// 네이버 블로그의 공개 화면이 쓰는 자료를 읽는다 (로그인 없이 누구에게나 보이는 값만).
// 응답 형식은 네이버가 예고 없이 바꿀 수 있으므로 모든 값은 "없을 수 있음"으로 다루고,
// 실패하면 화면에서 직접 입력으로 대신한다.

const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const M = "https://m.blog.naver.com";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
function pickNum(o: unknown, names: string[]): number | undefined {
  if (!isObj(o)) return undefined;
  for (const n of names) {
    const v = o[n];
    if (typeof v === "number" && isFinite(v)) return v;
    if (typeof v === "string" && /^\d[\d,]*$/.test(v)) return Number(v.replace(/,/g, ""));
  }
  return undefined;
}
function pickStr(o: unknown, names: string[]): string | undefined {
  if (!isObj(o)) return undefined;
  for (const n of names) if (typeof o[n] === "string" && o[n]) return o[n] as string;
  return undefined;
}
const unescape = (s: string) => s.replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&amp;/g, "&").replace(/​/g, "");
const stripTags = (s: string) => unescape(s.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).replace(/[ \t]+/g, " ").trim();

async function getJson(path: string, blogId: string): Promise<Obj> {
  const res = await fetch(`${M}${path}`, { headers: { "User-Agent": UA, Referer: `${M}/${blogId}`, Accept: "application/json" }, cache: "no-store" });
  if (!res.ok) throw new Error(`${res.status}`);
  const j = (await res.json()) as Obj;
  return isObj(j.result) ? j.result : j;
}

export interface NaverPostItem { logNo: string; title: string; publishedAt: string; category: string; comments: number; likes: number; summary: string; topic?: string; /** 보조 목록에서만 찾은 글: 댓글·공감 수를 모른다 */ noReactions?: boolean }
export interface NaverBlogInfo {
  nickname?: string;
  blogName?: string;
  topic?: string;
  neighbors?: number;
  todayVisitors?: number;
  avgVisitors?: number;
  totalVisitors?: number;
  totalPosts?: number;
  firstPostDate?: string;
  avgReactions?: number;
  visitorsByDay: { date: string; count: number }[];
  posts: NaverPostItem[];
  failed: string[];
  /** 네이버가 블로그 정보에 함께 주는 메이트 선정 여부와 선정 주제·달 */
  mate?: { is: boolean; topic?: string; year?: number; month?: number };
  /** AI 브리핑 인용수: 누적, 이번 달, 선정 기준 달 */
  citations?: { total: number; month: number; selection: number; monthNo?: number; selectionMonthNo?: number };
  influencer?: boolean;
}

/** 글 화면 자료에 인플루언서 홈 연결이 켜져 있으면 인플루언서로 본다. 2026-12 실제 화면에서 확인한 형태. */
export function influencerFromHtml(html: string): boolean {
  return /influencerhome\\?["'][^{}]{0,240}?enable\\?["']\s*:\s*true/.test(html);
}

/**
 * 네이버가 주는 발행 시각을 읽는다. 숫자(밀리초·초), ISO 글자, "2026. 12. 21. 10:30", "3시간 전" 같은 표기를 모두 받는다.
 * 못 읽으면 NaN. 갓 올린 글이 상대 표기로 와도 날짜가 비지 않게 하려는 것이다(날짜가 비면 목록 맨 뒤로 밀린다).
 */
export function parseNaverDate(v: unknown, now = Date.now()): number {
  if (typeof v === "number") return !isFinite(v) || v <= 0 ? NaN : v < 1e11 ? v * 1000 : v;
  if (typeof v !== "string") return NaN;
  const s = v.trim();
  if (!s) return NaN;
  if (/^\d{9,}$/.test(s)) return parseNaverDate(Number(s), now);
  if (/방금/.test(s)) return now;
  const rel = s.match(/(\d+)\s*(초|분|시간|일)\s*전/);
  if (rel) return now - Number(rel[1]) * { 초: 1000, 분: 60000, 시간: 3600000, 일: 86400000 }[rel[2] as "초" | "분" | "시간" | "일"];
  if (/어제/.test(s)) return now - 86400000;
  const kr = s.match(/(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?(?:\s+(\d{1,2}):(\d{2}))?/);
  if (kr) return Date.UTC(Number(kr[1]), Number(kr[2]) - 1, Number(kr[3]), Number(kr[4] ?? 12) - 9, Number(kr[5] ?? 0)); // 한국 시각
  const t = Date.parse(s);
  return isFinite(t) ? t : NaN;
}

function toItem(x: unknown): NaverPostItem | null {
  if (!isObj(x)) return null;
  const logNo = String(x.logNo ?? "");
  if (!/^\d+$/.test(logNo)) return null;
  const t = parseNaverDate(x.addDate);
  return {
    logNo,
    title: stripTags(pickStr(x, ["titleWithInspectMessage", "title"]) || ""),
    publishedAt: isFinite(t) && t > 0 ? new Date(t).toISOString() : "",
    category: pickStr(x, ["categoryName"]) || "",
    comments: pickNum(x, ["commentCnt", "commentCount"]) || 0,
    likes: pickNum(x, ["sympathyCnt", "sympathyCount"]) || 0,
    summary: stripTags(pickStr(x, ["briefContents", "contents"]) || ""),
    // 글의 네이버 주제(디렉터리). 응답에 있을 때만 채운다.
    topic: pickStr(x, ["directoryName", "postDirectoryName", "blogDirectoryName", "topicName"]) || undefined,
  };
}
async function postPage(blogId: string, page: number): Promise<NaverPostItem[]> {
  const r = await getJson(`/api/blogs/${blogId}/post-list?categoryNo=0&itemCount=30&page=${page}`, blogId);
  const arr = Array.isArray(r.items) ? r.items : Array.isArray(r.postList) ? r.postList : [];
  return arr.map(toItem).filter((x): x is NaverPostItem => !!x);
}

/**
 * PC 화면의 글 제목 목록. 모바일 글 목록이 늦게 갱신될 때 갓 올린 글을 놓치지 않으려는 보조 자료다.
 * 응답이 올바른 JSON이 아닐 때가 있어 필요한 값만 글자에서 뽑는다. 실패하면 빈 목록.
 */
async function titleList(blogId: string): Promise<NaverPostItem[]> {
  const res = await fetch(`https://blog.naver.com/PostTitleListAsync.naver?blogId=${blogId}&viewdate=&currentPage=1&categoryNo=0&parentCategoryNo=&countPerPage=30`, {
    headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36", Referer: `https://blog.naver.com/PostList.naver?blogId=${blogId}`, Accept: "*/*" },
    cache: "no-store",
  });
  if (!res.ok) return [];
  const text = await res.text();
  const out: NaverPostItem[] = [];
  for (const m of text.matchAll(/"logNo"\s*:\s*"(\d+)"\s*,\s*"title"\s*:\s*"([^"]*)"([^{}]*)/g)) {
    let title = m[2];
    try { title = decodeURIComponent(title.replace(/\+/g, " ")); } catch { /* 풀 수 없으면 그대로 둔다 */ }
    const t = parseNaverDate(m[3].match(/"addDate"\s*:\s*"([^"]*)"/)?.[1]);
    out.push({ logNo: m[1], title: stripTags(title), publishedAt: isFinite(t) ? new Date(t).toISOString() : "", category: "", comments: 0, likes: 0, summary: "", noReactions: true });
  }
  return out;
}

/** 블로그 아이디만으로 이웃 수, 방문자 수, 게시물 수, 첫 글 날짜, 최근 글 목록을 모은다. */
export async function fetchNaverBlogInfo(blogId: string, days = 37, maxPages = 14): Promise<NaverBlogInfo> {
  const out: NaverBlogInfo = { visitorsByDay: [], posts: [], failed: [] };

  try {
    const r = await getJson(`/api/blogs/${blogId}`, blogId);
    out.nickname = pickStr(r, ["nickName", "nickname"]);
    out.blogName = pickStr(r, ["blogName", "displayNickName"]);
    out.topic = pickStr(r, ["blogDirectoryName", "directoryName"]);
    out.neighbors = pickNum(r, ["subscriberCount", "buddyCount", "neighborCount"]);
    out.todayVisitors = pickNum(r, ["dayVisitorCount", "todayVisitorCount"]);
    out.totalVisitors = pickNum(r, ["totalVisitorCount"]);
    out.totalPosts = pickNum(r, ["postCount", "totalPostCount"]);
    if (typeof r.isNaverMateBlog === "boolean") {
      const mi = isObj(r.mateInfo) ? r.mateInfo : undefined;
      out.mate = { is: r.isNaverMateBlog, topic: pickStr(mi, ["topic"]), year: pickNum(mi, ["year"]), month: pickNum(mi, ["month"]) };
    }
    if (isObj(r.mateCitations)) {
      const c = r.mateCitations;
      const total = pickNum(c, ["cumulativeCount"]);
      if (total != null) out.citations = { total, month: pickNum(c, ["currentMonthCount"]) || 0, selection: pickNum(c, ["selectionPeriodCount"]) || 0, monthNo: pickNum(c, ["currentMonth"]), selectionMonthNo: pickNum(c, ["selectionPeriodMonth"]) };
    }
  } catch (e) { out.failed.push(`블로그 정보(${e instanceof Error ? e.message : e})`); }

  // 일별 방문자(최근 5일). 주소와 속성 순서가 바뀌어도 읽도록 여러 방식으로 시도한다.
  {
    let why = "";
    for (const ext of ["naver", "nhn"]) {
      try {
        const res = await fetch(`https://blog.naver.com/NVisitorgp4Ajax.${ext}?blogId=${blogId}`, {
          headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36", Referer: `https://blog.naver.com/${blogId}`, Accept: "*/*" },
          cache: "no-store",
        });
        const xml = await res.text();
        const days: { date: string; count: number }[] = [];
        for (const tag of xml.match(/<visitorcnt\b[^>]*>/gi) || []) {
          const id = tag.match(/\bid=["'](\d{8})["']/)?.[1];
          const cnt = tag.match(/\bcnt=["'](\d+)["']/)?.[1];
          if (id && cnt) days.push({ date: `${id.slice(0, 4)}-${id.slice(4, 6)}-${id.slice(6)}`, count: Number(cnt) });
        }
        if (days.length) { out.visitorsByDay = days.sort((x, y) => x.date.localeCompare(y.date)); break; }
        why = `${res.status} ${xml.replace(/\s+/g, " ").slice(0, 60)}`;
      } catch (e) { why = e instanceof Error ? e.message : String(e); }
    }
    if (out.visitorsByDay.length) {
      out.todayVisitors ??= out.visitorsByDay[out.visitorsByDay.length - 1].count;
      const full = out.visitorsByDay.slice(0, -1); // 오늘은 아직 진행 중이라 평균에서 뺀다
      if (full.length) out.avgVisitors = Math.round(full.reduce((sum, d) => sum + d.count, 0) / full.length);
    } else out.failed.push(`일별 방문자(${why})`);
  }

  if (out.totalPosts == null) {
    try {
      const r = await getJson(`/api/blogs/${blogId}/category-list`, blogId);
      const list = Array.isArray(r.mylogCategoryList) ? r.mylogCategoryList : [];
      out.totalPosts = pickNum(r, ["mylogPostCount", "postCount"]);
      if (out.totalPosts == null && list.length) {
        const all = list.find((c) => isObj(c) && Number(c.categoryNo) === 0);
        out.totalPosts = pickNum(all, ["postCnt"]) ?? list.reduce((s: number, c) => s + (isObj(c) && !c.parentCategoryNo ? pickNum(c, ["postCnt"]) || 0 : 0), 0);
      }
    } catch { out.failed.push("총 게시물 수"); }
  }

  try {
    const since = Date.now() - days * 86400000;
    for (let page = 1; page <= maxPages; page++) {
      const items = await postPage(blogId, page);
      out.posts.push(...items);
      const oldest = items.length ? Date.parse(items[items.length - 1].publishedAt) : NaN;
      if (items.length < 30 || (isFinite(oldest) && oldest < since)) break;
      await sleep(150);
    }
    // 모바일 글 목록에 아직 없는 새 글이 PC 제목 목록에 있으면 보탠다
    try {
      const have = new Set(out.posts.map((p) => p.logNo));
      // 예약 발행 글은 글 번호가 발행 순서와 다르므로 발행 시각으로 "더 새 글"인지 가린다
      const newest = Math.max(0, ...out.posts.map((p) => Date.parse(p.publishedAt)).filter((t) => isFinite(t)));
      const extra = (await titleList(blogId)).filter((p) => !have.has(p.logNo) && Date.parse(p.publishedAt) > newest);
      if (extra.length) out.posts.unshift(...extra.sort((x, y) => y.publishedAt.localeCompare(x.publishedAt)));
    } catch { /* 보조 자료라 없어도 된다 */ }
    const recent = out.posts.filter((p) => !p.noReactions).slice(0, 30);
    if (recent.length) out.avgReactions = Math.round((recent.reduce((s, p) => s + p.comments + p.likes, 0) / recent.length) * 10) / 10;
    if (!out.posts.length) out.failed.push("글 목록");
    else {
      // 최신 글 화면 한 장으로 인플루언서 여부를 본다. 못 읽으면 표시하지 않는다.
      try {
        const res = await fetch(`${M}/PostView.naver?blogId=${blogId}&logNo=${out.posts[0].logNo}`, { headers: { "User-Agent": UA, Referer: `${M}/${blogId}` }, cache: "no-store" });
        if (res.ok) out.influencer = influencerFromHtml(await res.text());
      } catch { /* 표시만 빠진다 */ }
    }
  } catch (e) { out.failed.push(`글 목록(${e instanceof Error ? e.message : e})`); }

  if (out.totalPosts && out.totalPosts > 0) {
    try {
      const last = out.totalPosts <= out.posts.length ? out.posts : await postPage(blogId, Math.ceil(out.totalPosts / 30));
      const ts = last.map((p) => Date.parse(p.publishedAt)).filter((t) => isFinite(t));
      if (ts.length) out.firstPostDate = new Date(Math.min(...ts) + 9 * 3600000).toISOString().slice(0, 10);
      else out.failed.push("첫 게시물 발행일");
    } catch { out.failed.push("첫 게시물 발행일"); }
  } else if (!out.failed.includes("총 게시물 수")) out.failed.push("총 게시물 수");

  for (const [k, label] of [["neighbors", "이웃 수"], ["totalVisitors", "총 방문자 수"]] as const) if (out[k] == null && !out.failed.some((f) => f.startsWith("블로그 정보"))) out.failed.push(label);
  return out;
}

/** 글 화면에 들어 있는 네이버 주제(예: IT·컴퓨터)를 찾는다. 2026-12 실제 화면에서 확인한 형태 순서대로 본다. */
export function topicFromHtml(html: string): string | undefined {
  const clean = (v: string) => v.replace(/\\+u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\s+/g, " ").trim();
  const a = html.match(/[^_a-zA-Z]directory_name\\?["']\s*:\s*\\?["']((?:[^"'\\<>{}]|\\+u[0-9a-fA-F]{4}){1,40})/)?.[1];
  if (a && clean(a)) return clean(a);
  const b = html.match(/directoryName\s*=\s*\\?["']([^"'\\&<>]{1,90})/)?.[1];
  if (b) { try { const d = clean(decodeURIComponent(b)); if (d) return d; } catch { /* 풀 수 없는 값이면 다음 형태로 넘어간다 */ } }
  const c = html.match(/"(?:directoryName|postDirectoryName|blogDirectoryName)"\s*:\s*"([^"]{1,30})"/)?.[1];
  return c && clean(c) ? clean(c) : undefined;
}

export interface NaverPostBody { title: string; text: string; photos: number; videos: number; chars: number; topic?: string }

/** 글 한 편의 본문을 읽어 채점용 텍스트로 바꾼다. 인용구·소제목은 "## "로, 사진은 개수로 센다. */
export async function fetchNaverPost(blogId: string, logNo: string): Promise<NaverPostBody> {
  const res = await fetch(`${M}/PostView.naver?blogId=${blogId}&logNo=${logNo}`, { headers: { "User-Agent": UA, Referer: `${M}/${blogId}` }, cache: "no-store" });
  if (!res.ok) throw new Error(`글을 가져오지 못했습니다 (${res.status})`);
  const html = await res.text();
  const title = stripTags(html.match(/<meta property="og:title" content="([^"]*)"/)?.[1] || "").replace(/\s*:\s*네이버\s?블로그$/, "");
  const start = html.indexOf("se-main-container");
  let text = "", photos = 0, videos = 0;
  if (start >= 0) {
    const main = html.slice(start);
    const marks = [...main.matchAll(/<div class="se-component se-([a-zA-Z]+)/g)];
    const out: string[] = [];
    marks.forEach((m, i) => {
      const seg = main.slice(m.index!, i + 1 < marks.length ? marks[i + 1].index! : Math.min(main.length, m.index! + 60000));
      const kind = m[1];
      const paras = [...seg.matchAll(/<p class="se-text-paragraph[^>]*>([\s\S]*?)<\/p>/g)].map((p) => stripTags(p[1])).filter(Boolean);
      if (kind === "image" || kind === "imageStrip" || kind === "imageGroup" || kind === "sticker") {
        if (kind !== "sticker") photos += Math.max(1, (seg.match(/<img /g) || []).length);
      } else if (kind === "video" || kind === "oembed") videos++;
      else if (kind === "quotation" || kind === "sectionTitle") { if (paras.length) out.push(`## ${paras.join(" ")}`); }
      else if (kind === "table") {
        const rows = [...seg.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => "| " + [...r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => stripTags(c[1]).replace(/\n/g, " ")).join(" | ") + " |");
        if (rows.length) out.push(rows.join("\n"));
      } else if (kind === "text" || kind === "documentTitle") {
        if (kind === "documentTitle") return;
        // 빈 줄(빈 문단)을 문단 경계로 살린다
        const raw = [...seg.matchAll(/<p class="se-text-paragraph[^>]*>([\s\S]*?)<\/p>/g)].map((p) => stripTags(p[1]));
        out.push(raw.join("\n").replace(/\n{3,}/g, "\n\n").trim());
      } else if (paras.length) out.push(paras.join("\n"));
    });
    text = out.filter(Boolean).join("\n\n");
  } else {
    const old = html.match(/id="postViewArea"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/)?.[1] || html.match(/class="post_ct"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/)?.[1] || "";
    photos = (old.match(/<img /g) || []).length;
    text = stripTags(old.replace(/<\/(p|div)>/gi, "\n"));
  }
  if (!text) throw new Error("글 본문을 읽지 못했습니다. 비공개 글이거나 화면 형식이 바뀌었을 수 있습니다. 본문을 붙여넣어 주세요.");
  // 글의 네이버 주제(디렉터리 이름)가 화면 자료에 들어 있으면 함께 돌려준다
  const topic = topicFromHtml(html);
  return { title, text, photos, videos, chars: text.replace(/\s/g, "").length, topic: topic || undefined };
}

/** 글 주소에서 블로그 아이디와 글 번호를 뽑는다. blog.naver.com/아이디/글번호, m.blog.naver.com, PostView 주소(값 순서 무관)를 받는다. */
export function parsePostUrl(url: string): { blogId: string; logNo: string } | null {
  const u = url.trim();
  const a = u.match(/blog\.naver\.com\/([A-Za-z0-9_-]{3,30})\/(\d{5,})/);
  if (a) return { blogId: a[1], logNo: a[2] };
  const id = u.match(/[?&#]blogId=([A-Za-z0-9_-]{3,30})/)?.[1];
  const no = u.match(/[?&#]logNo=(\d{5,})/)?.[1];
  if (id && no) return { blogId: id, logNo: no };
  // 예전 주소: 아이디.blog.me/글번호
  const c = u.match(/(?:\/\/|^)([A-Za-z0-9_-]{3,30})\.blog\.me\/(\d{5,})/);
  return c ? { blogId: c[1], logNo: c[2] } : null;
}

/** 글 주소를 읽되, naver.me 짧은 주소는 따라가서 실제 주소로 바꾼 뒤 읽는다. */
export async function resolvePostUrl(url: string): Promise<{ blogId: string; logNo: string } | null> {
  const direct = parsePostUrl(url);
  if (direct) return direct;
  const short = url.trim().match(/^(?:https?:\/\/)?(naver\.me\/[A-Za-z0-9]+)/)?.[1];
  if (!short) return null;
  try {
    const res = await fetch(`https://${short}`, { headers: { "User-Agent": UA }, redirect: "follow", cache: "no-store" });
    return parsePostUrl(res.url);
  } catch { return null; }
}

/**
 * 응답 형식 확인용: 최신 글 1건의 목록 자료 원본과, 그 글 화면에서 주제·분류와 관련돼 보이는 조각을 돌려준다.
 * 공개 자료만 담는다. 블로그 분석 화면 주소에 ?debug=1을 붙였을 때만 쓴다.
 */
export async function fetchRawSample(blogId: string): Promise<{ item: string; itemKeys: string[]; hints: string[]; infoKeys: string[]; infoPick: Record<string, string>; influencerHints: string[]; note?: string }> {
  const out = { item: "", itemKeys: [] as string[], hints: [] as string[], infoKeys: [] as string[], infoPick: {} as Record<string, string>, influencerHints: [] as string[], note: undefined as string | undefined };
  const grab = (text: string, from: string) => { for (const m of text.matchAll(/[A-Za-z_"'\\.\/-]{0,40}[Ii]nfluenc[^<>\n]{0,160}/g)) { if (out.influencerHints.length < 30) out.influencerHints.push(`${from}: ${m[0].replace(/\s+/g, " ")}`); } };
  try {
    const info = await getJson(`/api/blogs/${blogId}`, blogId);
    out.infoKeys = Object.keys(info);
    for (const k of ["isNaverMateBlog", "mateInfo", "mateCitations", "powerBlog", "officialBlog", "isYearOfBlog", "lastYearOfBlog", "subscriberCount"]) if (k in info) out.infoPick[k] = JSON.stringify(info[k] ?? null).slice(0, 600);
    grab(JSON.stringify(info), "info");
  } catch (e) { out.note = `블로그 정보: ${e instanceof Error ? e.message : String(e)}`; }
  try {
    const r = await getJson(`/api/blogs/${blogId}/post-list?categoryNo=0&itemCount=1&page=1`, blogId);
    const arr = Array.isArray(r.items) ? r.items : Array.isArray(r.postList) ? r.postList : [];
    const first = arr[0];
    if (isObj(first)) {
      out.itemKeys = Object.keys(first);
      out.item = JSON.stringify(first).slice(0, 2500);
      const logNo = String(first.logNo ?? "");
      if (/^\d+$/.test(logNo)) {
        const res = await fetch(`${M}/PostView.naver?blogId=${blogId}&logNo=${logNo}`, { headers: { "User-Agent": UA, Referer: `${M}/${blogId}` }, cache: "no-store" });
        const html = await res.text();
        grab(html, "post");
        const seen = new Set<string>();
        for (const m of html.matchAll(/[A-Za-z_]*(?:[Dd]irectory|[Tt]opic|[Tt]heme|[Ss]ubject)[A-Za-z_]*["']?\s*[:=]\s*["']?[^,"'<>{}\n]{0,40}/g)) {
          const t = m[0].replace(/\s+/g, " ").trim();
          if (!seen.has(t)) { seen.add(t); out.hints.push(t); }
          if (out.hints.length >= 40) break;
        }
        for (const m of html.matchAll(/<meta[^>]+(?:property|name)="([^"]*(?:section|category|tag|blog)[^"]*)"[^>]*content="([^"]{0,80})"/gi)) out.hints.push(`meta ${m[1]} = ${m[2]}`);
      }
    } else out.note = `글 목록 응답에 글이 없습니다. 키: ${Object.keys(r).join(", ")}`;
  } catch (e) { out.note = e instanceof Error ? e.message : String(e); }
  return out;
}

/** 글 목록만 가볍게 읽는다(최신순). days일 전 글이 나오거나 maxPages에 닿으면 멈춘다. 캘린더·준비도처럼 발행일만 필요한 곳에서 쓴다. */
export async function fetchPostList(blogId: string, days = 30, maxPages = 4): Promise<NaverPostItem[]> {
  const out: NaverPostItem[] = [];
  const since = Date.now() - days * 86400000;
  for (let page = 1; page <= maxPages; page++) {
    const items = await postPage(blogId, page);
    out.push(...items);
    const oldest = items.length ? Date.parse(items[items.length - 1].publishedAt) : NaN;
    if (items.length < 30 || (isFinite(oldest) && oldest < since)) break;
    await sleep(120);
  }
  return out;
}

export interface NaverBlogBasics { nickname?: string; blogName?: string; topic?: string; neighbors?: number; totalPosts?: number; mate?: NaverBlogInfo["mate"]; citations?: NaverBlogInfo["citations"] }

/** 블로그 정보 한 장만 읽는다: 이웃 수, 글 수, 주제, 메이트 여부와 인용수(메이트만 공개된다). */
export async function fetchBlogBasics(blogId: string): Promise<NaverBlogBasics> {
  const r = await getJson(`/api/blogs/${blogId}`, blogId);
  const out: NaverBlogBasics = {
    nickname: pickStr(r, ["nickName", "nickname"]),
    blogName: pickStr(r, ["blogName", "displayNickName"]),
    topic: pickStr(r, ["blogDirectoryName", "directoryName"]),
    neighbors: pickNum(r, ["subscriberCount", "buddyCount", "neighborCount"]),
    totalPosts: pickNum(r, ["postCount", "totalPostCount"]),
  };
  if (typeof r.isNaverMateBlog === "boolean") {
    const mi = isObj(r.mateInfo) ? r.mateInfo : undefined;
    out.mate = { is: r.isNaverMateBlog, topic: pickStr(mi, ["topic"]), year: pickNum(mi, ["year"]), month: pickNum(mi, ["month"]) };
  }
  if (isObj(r.mateCitations)) {
    const c = r.mateCitations;
    const total = pickNum(c, ["cumulativeCount"]);
    if (total != null) out.citations = { total, month: pickNum(c, ["currentMonthCount"]) || 0, selection: pickNum(c, ["selectionPeriodCount"]) || 0, monthNo: pickNum(c, ["currentMonth"]), selectionMonthNo: pickNum(c, ["selectionPeriodMonth"]) };
  }
  return out;
}

/** 최근 며칠의 일별 방문자 수(네이버 블로그 공개 화면의 방문자 그래프). 오늘은 진행 중인 값이고 어제까지는 확정값이다. */
export async function fetchVisitorsByDay(blogId: string): Promise<{ date: string; count: number }[]> {
  for (const ext of ["naver", "nhn"]) {
    try {
      const res = await fetch(`https://blog.naver.com/NVisitorgp4Ajax.${ext}?blogId=${blogId}`, {
        headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36", Referer: `https://blog.naver.com/${blogId}`, Accept: "*/*" },
        cache: "no-store",
      });
      const xml = await res.text();
      const days: { date: string; count: number }[] = [];
      for (const tag of xml.match(/<visitorcnt\b[^>]*>/gi) || []) {
        const id = tag.match(/\bid=["'](\d{8})["']/)?.[1];
        const cnt = tag.match(/\bcnt=["'](\d+)["']/)?.[1];
        if (id && cnt) days.push({ date: `${id.slice(0, 4)}-${id.slice(4, 6)}-${id.slice(6)}`, count: Number(cnt) });
      }
      if (days.length) return days.sort((x, y) => x.date.localeCompare(y.date));
    } catch { /* 다음 주소로 */ }
  }
  return [];
}
