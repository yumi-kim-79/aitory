// 네이버 밖 블로그(티스토리, 워드프레스 등) 분석. 공개 RSS로 글 목록을 읽고, 최근 글 본문을 규칙으로 채점한다.
// 결과 모양은 네이버 블로그 분석(analyze.ts)과 같게 맞춰 같은 화면에서 보여 준다.
// 이웃 수·방문자 수·메이트·AI 브리핑 인용처럼 네이버에서만 얻는 값은 비워 두고, 그 항목은 빼고 점수를 낸다.
import { adminDb } from "@/lib/firebase-admin";
import type { RssPost } from "@/lib/blog-check/rss";
import { diagnoseBlog, ManualStats, quickTitleCheck, ScoredAvg } from "@/lib/blog-check/blog-score";
import { runRules, summarize } from "@/lib/blog-check/rules";
import { AXES, BLOG_B, RUBRIC_VERSION, recencyWeight } from "@/lib/blog-check/rubric";
import { kindForTopic } from "@/lib/blog-check/kinds";
import { scopedDocs, scopedId } from "@/lib/blog-check/guard";
import { buildFixes } from "@/lib/blog-check/fixes";
import { AUTO_V, AutoScore, StoredPost } from "@/lib/blog-check/analyze";
import { BlogRef, PLATFORMS, platformOfStoreId } from "@/lib/blog-check/platforms";
import { FeedPost, readBlogFeed, wordpressList } from "@/lib/blog-check/feed";
import { fetchWebPost, fragmentToText } from "@/lib/blog-check/web-post";

const norm = (s: string) => s.replace(/\s/g, "").toLowerCase();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const AUTO_SCORE_PER_RUN = 15;
const REREAD_NEWEST = 8;
interface ScoreDoc { id: string; stage: string; title: string; url?: string; total: number; grade: string; axes: Record<string, number>; photos?: number; findingCount?: number; ai?: boolean; createdAt: string }

/** 글 한 편을 규칙으로 채점한다. RSS에 본문이 통째로 실려 있으면 그것을 쓰고, 아니면 글 화면을 읽는다. */
export async function scoreWebPost(p: { url: string; title: string; category?: string }, html = ""): Promise<AutoScore> {
  const b = html ? fragmentToText(html) : await fetchWebPost(p.url);
  if (b.chars < 100) throw new Error("본문을 읽지 못했습니다.");
  const kind = kindForTopic(p.category);
  const rule = runRules({ title: p.title, body: b.text, stage: "post", photosManual: b.photos, kind });
  const sum = summarize(rule, null, false);
  return { total: sum.total, grade: sum.grade, axes: sum.axes, photos: b.photos, chars: b.chars, findingCount: rule.findings.length, rubric: RUBRIC_VERSION, heads: rule.metrics.heads, fixes: buildFixes(rule, p.title), v: AUTO_V, list: rule.metrics.hasList || rule.metrics.hasTable, videos: b.videos, fp: rule.metrics.fpTotal, facts: rule.metrics.facts, readAt: new Date().toISOString(), kind, ...(p.category ? { topic: p.category } : {}) };
}

/** 저장해 둔 글과 방금 읽은 글 목록을 합쳐 최신순으로 돌려준다. */
export async function mergeWebPosts(storeId: string, live: FeedPost[]): Promise<{ posts: StoredPost[]; fresh: Set<string>; html: Map<string, string> }> {
  const merged = new Map<string, StoredPost>();
  try {
    const snap = await adminDb.collection("blogcheck_posts").where("blogId", "==", storeId).limit(800).get();
    snap.docs.forEach((d) => { const x = d.data() as StoredPost; if (x.logNo) merged.set(x.logNo, x); });
  } catch (e) { console.error("[blog-check/web] 저장된 글 읽기 실패:", e instanceof Error ? e.message : e); }
  const fresh = new Set<string>();
  const html = new Map<string, string>();
  live.forEach(({ html: h, full, ...p }) => {
    if (!p.logNo) return;
    const old = merged.get(p.logNo);
    merged.set(p.logNo, { ...old, ...p, category: p.category || old?.category || "", tags: p.tags.length ? p.tags : old?.tags || [], summary: p.summary || old?.summary || "", publishedAt: p.publishedAt || old?.publishedAt || "" });
    fresh.add(p.logNo);
    if (full && !html.has(p.logNo)) html.set(p.logNo, h);
  });
  const posts = [...merged.values()].sort((a, b) => (b.publishedAt || "").localeCompare(a.publishedAt || ""));
  return { posts, fresh, html };
}

export async function saveWebPosts(storeId: string, posts: StoredPost[], fresh: Set<string>) {
  try {
    const batch = adminDb.batch();
    posts.filter((p) => fresh.has(p.logNo)).slice(0, 450).forEach((p) => {
      batch.set(adminDb.collection("blogcheck_posts").doc(`${storeId}_${p.logNo}`), JSON.parse(JSON.stringify({ blogId: storeId, ...p, seenAt: new Date().toISOString() })), { merge: true });
    });
    await batch.commit();
  } catch (e) { console.error("[blog-check/web] 글 목록 저장 실패:", e instanceof Error ? e.message : e); }
}

/** 블로그의 공개 글 목록. 워드프레스는 공개 API로 RSS보다 예전 글까지 더 읽는다. */
export async function webPostList(ref: BlogRef) {
  const feed = await readBlogFeed(ref);
  let live: FeedPost[] = feed.posts;
  if (feed.platform === "wordpress") {
    const more = await wordpressList(feed.link || ref.home);
    const have = new Set(live.map((p) => p.logNo));
    live = [...live, ...more.filter((p) => p.logNo && !have.has(p.logNo))];
  }
  return { feed, live };
}

export async function analyzeWebBlog(ref: BlogRef, manualIn: ManualStats = {}, scope: { admin: boolean; sid: string } = { admin: true, sid: "admin" }) {
  const { feed, live } = await webPostList(ref);
  const platform = feed.platform;
  // 자기 도메인이 워드프레스·티스토리로 밝혀져도 저장 열쇠는 처음 정한 것을 그대로 쓴다(기록이 끊기지 않게)
  const storeId = ref.storeId;
  const { posts, fresh, html } = await mergeWebPosts(storeId, live);
  if (!posts.length) throw new Error("블로그 글을 찾지 못했습니다. 주소를 확인하세요.");

  const autoNotes: string[] = [];
  const top = posts.slice(0, 30);
  const todo = [...top.slice(0, REREAD_NEWEST), ...top.slice(REREAD_NEWEST).filter((p) => p.auto?.rubric !== RUBRIC_VERSION || p.auto.v !== AUTO_V)].slice(0, AUTO_SCORE_PER_RUN);
  let failsInRow = 0;
  for (const p of todo) {
    const inFeed = html.get(p.logNo) || "";
    try {
      p.auto = await scoreWebPost(p, inFeed);
      fresh.add(p.logNo);
      failsInRow = 0;
    } catch (e) {
      autoNotes.push(`${p.title.slice(0, 20) || p.logNo}: ${e instanceof Error ? e.message : String(e)}`);
      if (++failsInRow >= 2) break;
    }
    if (!inFeed) await sleep(200);
  }
  await saveWebPosts(storeId, posts, fresh);

  let scores: ScoreDoc[] = [];
  try {
    const s = (await scopedDocs(scope, "blogcheck_scores", 300)).sort((a, b) => String(b.data().createdAt || "").localeCompare(String(a.data().createdAt || ""))).slice(0, 200);
    scores = s.map((d) => ({ id: d.id, ...(d.data() as Omit<ScoreDoc, "id">) }));
  } catch (e) { console.error("[blog-check/web] 채점 기록 읽기 실패:", e instanceof Error ? e.message : e); }
  const find = (p: StoredPost, stage: string) => scores.find((s) => s.stage === stage && ((!!s.url && !!p.url && s.url.replace(/\/+$/, "") === p.url.replace(/\/+$/, "")) || norm(s.title) === norm(p.title)));

  const recent = top.map((p) => {
    const pre = find(p, "pre"), post = find(p, "post");
    return {
      logNo: p.logNo, url: p.url, title: p.title, category: p.category, publishedAt: p.publishedAt,
      reactions: null as number | null,
      quick: quickTitleCheck(p.title),
      pre: pre ? { total: pre.total, grade: pre.grade } : null,
      signals: p.auto ? { chars: p.auto.chars, photos: p.auto.photos, heads: p.auto.heads ?? null } : null,
      fixes: p.auto?.fixes ?? null,
      post: post ? { total: post.total, grade: post.grade, findings: post.findingCount ?? null, ai: true, axes: post.axes, photos: post.photos ?? 0 }
        : p.auto ? { total: p.auto.total, grade: p.auto.grade, findings: p.auto.findingCount, ai: false, axes: p.auto.axes, photos: p.auto.photos } : null,
    };
  });
  // 지금의 글솜씨를 보려는 평균이므로 최근 글을 더 크게 친다: 최신 10편은 3배, 그다음 10편은 2배, 나머지는 1배
  const done = recent.map((r, i) => ({ ...r, w: recencyWeight(i) })).filter((r) => r.post);
  const wSum = done.reduce((s, r) => s + r.w, 0);
  const wAvg = (f: (r: (typeof done)[number]) => number) => done.reduce((s, r) => s + f(r) * r.w, 0) / wSum;
  const ratio = (k: string) => wAvg((r) => (r.post!.axes?.[k] || 0) / (AXES.find((a) => a.key === k)?.max || 1));
  const scored: ScoredAvg | null = done.length
    ? { count: done.length, total: wAvg((r) => r.post!.total), experience: ratio("experience"), expertise: ratio("expertise"), readability: ratio("readability"), photos: wAvg((r) => r.post!.photos) }
    : null;
  const read = top.filter((p) => p.auto?.v === AUTO_V).map((p) => p.auto!);
  const avg = (f: (a: AutoScore) => number) => read.reduce((sum, a) => sum + f(a), 0) / read.length;
  // 주제 일관성은 네이버 주제 대신 글의 카테고리로 본다
  const cats = top.map((p) => p.category || "").filter(Boolean);
  const catCount = new Map<string, number>();
  cats.forEach((c) => catCount.set(c, (catCount.get(c) || 0) + 1));
  const topCat = [...catCount.entries()].sort((x, y) => y[1] - x[1])[0];
  if (scored) {
    scored.struct = read.length ? { count: read.length, heads: avg((a) => a.heads || 0), listRate: avg((a) => (a.list ? 1 : 0)), textRatio: avg((a) => (a.photos ? Math.min(1, a.chars / (a.photos * BLOG_B.charsPerPhoto)) : 1)), videoRate: avg((a) => (a.videos ? 1 : 0)) } : null;
    scored.topic = topCat ? { count: cats.length, name: topCat[0], share: topCat[1] / cats.length } : null;
  }

  // 방문자·구독자·운영 기간은 공개 자료로 알 수 없다. 직접 넣은 값만 계산에 쓴다.
  const auto: ManualStats = {};
  const manual = Object.fromEntries(Object.entries(manualIn || {}).filter(([, v]) => v != null && v !== "")) as ManualStats;
  const stats: ManualStats = { ...auto, ...manual };
  const diagnosis = diagnoseBlog(posts as RssPost[], stats, scored);
  // 네이버 말로 된 이름을 이 플랫폼에 맞게 바꾼다
  diagnosis.b.label = "콘텐츠 품질 지수";
  [...diagnosis.a.axes, ...diagnosis.b.axes].forEach((ax) => ax.subs.forEach((s) => {
    if (s.label === "이웃 수") { s.label = "구독자 수"; s.note = "직접 넣으면 계산에 들어갑니다"; }
    if (s.note?.startsWith("네이버 주제 분류 기준")) s.note = "글 카테고리 기준, 100%면 만점";
    if (s.value === "글별 네이버 주제를 읽지 못함") s.value = "글 카테고리를 읽지 못함";
  }));

  try {
    const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    await adminDb.collection("blogcheck_daily").doc(scopedId(scope, today)).set({ uid: scope.sid, date: today, blogId: storeId, ourChannelScore: diagnosis.overall.score, ourA: diagnosis.a.score, ourB: diagnosis.b.score, ...(scored ? { ourC: Math.round(scored.total * 10) / 10 } : {}), ...(stats.todayVisitors != null ? { visitors: stats.todayVisitors } : {}), ...(stats.neighbors != null ? { neighbors: stats.neighbors } : {}) }, { merge: true });
  } catch (e) { console.error("[blog-check/web] 일별 기록 저장 실패:", e instanceof Error ? e.message : e); }

  return {
    blog: { blogId: storeId, platform, platformLabel: PLATFORMS[platform].label, home: ref.home, title: feed.title || ref.id, nickname: "", topic: topCat?.[0] || "", mateTopic: "", listCount: live.length, rssCount: feed.posts.length, storedCount: posts.length, mate: null, citations: null, influencer: null },
    info: stats,
    autoKeys: [] as string[],
    failed: [] as string[],
    visitorsByDay: [] as { date: string; count: number }[],
    autoNotes,
    diagnosis,
    scoredAvg: scored ? { count: scored.count, total: Math.round(scored.total * 10) / 10, ai: done.filter((r) => r.post!.ai).length, axes: AXES.map((a) => ({ key: a.key, label: a.label, ratio: Math.round(ratio(a.key) * 1000) / 1000 })) } : null,
    recent: recent.map(({ post, ...r }) => ({ ...r, post: post ? { total: post.total, grade: post.grade, findings: post.findings, ai: post.ai } : null })),
  };
}

/** 발행한 지 30일이 넘었고 아직 채점하지 않은 글을 몇 편 읽어 규칙으로 채점한다(내 글 관리의 "손볼 글"). */
export async function scoreOldWebPosts(storeId: string, posts: StoredPost[], html: Map<string, string>, n = 6, now = Date.now()): Promise<{ read: number; failed: string[] }> {
  const DAY = 86400000;
  const todo = posts.filter((p) => p.title && p.url && p.publishedAt && (now - Date.parse(p.publishedAt)) / DAY >= 30 && !(p.auto && p.auto.rubric === RUBRIC_VERSION && p.auto.v === AUTO_V)).slice(0, n);
  const failed: string[] = [];
  let read = 0, failsInRow = 0;
  for (const p of todo) {
    try {
      const auto = await scoreWebPost(p, html.get(p.logNo) || "");
      await adminDb.collection("blogcheck_posts").doc(`${storeId}_${p.logNo}`).set(JSON.parse(JSON.stringify({ blogId: storeId, ...p, auto, seenAt: new Date().toISOString() })), { merge: true });
      read++; failsInRow = 0;
    } catch (e) {
      failed.push(`${p.title.slice(0, 20)}: ${e instanceof Error ? e.message : String(e)}`);
      if (++failsInRow >= 2) break;
    }
    await sleep(200);
  }
  return { read, failed };
}

/** 저장 열쇠로 그 블로그가 어느 플랫폼인지 이름을 돌려준다. */
export const storeLabel = (storeId: string) => PLATFORMS[platformOfStoreId(storeId)].label;
