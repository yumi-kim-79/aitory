import { adminDb } from "@/lib/firebase-admin";
import { fetchBlogRss, RssBlog, RssPost } from "@/lib/blog-check/rss";
import { fetchNaverBlogInfo, fetchNaverPost } from "@/lib/blog-check/naver-blog";
import { diagnoseBlog, ManualStats, quickTitleCheck, ScoredAvg } from "@/lib/blog-check/blog-score";
import { runRules, summarize } from "@/lib/blog-check/rules";
import { AXES, BLOG_B, RUBRIC_VERSION, recencyWeight } from "@/lib/blog-check/rubric";
import { mateTopicOf } from "@/lib/blog-check/mate-topics";
import { kindForTopic } from "@/lib/blog-check/kinds";
import { scopedDocs, scopedId } from "@/lib/blog-check/guard";
import { buildFixes, PostFix } from "@/lib/blog-check/fixes";

const norm = (s: string) => s.replace(/\s/g, "").toLowerCase();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const AUTO_SCORE_PER_RUN = 15; // 한 번 분석할 때 새로 본문을 읽어 규칙 채점하는 글 수
const REREAD_NEWEST = 8; // 화면에 먼저 보이는 최신 글 수. 발행 뒤 고친 내용이 반영되도록 분석할 때마다 본문을 다시 읽는다.

export interface AutoScore { total: number; grade: string; axes: Record<string, number>; photos: number; chars: number; findingCount: number; rubric: string; heads?: number; fixes?: PostFix[]; v?: number; list?: boolean; videos?: number; fp?: number; facts?: number; topic?: string; readAt?: string; kind?: string }
export interface StoredPost extends RssPost { comments?: number; likes?: number; auto?: AutoScore; topic?: string }
export const AUTO_V = 4; // 자동 채점에 담는 값이 늘면 올린다. 다르면 본문을 다시 읽는다.
interface ScoreDoc { id: string; stage: string; title: string; url?: string; total: number; grade: string; axes: Record<string, number>; photos?: number; findingCount?: number; ai?: boolean; createdAt: string }

/** 글 한 편의 본문을 읽어 규칙으로 채점한다(AI 없음). 블로그 분석과 "오래된 글 손보기"가 함께 쓴다. */
/** 글 종류는 글의 주제(없으면 블로그 주제)로 고른다. */
export async function scorePost(blogId: string, logNo: string, title: string, blogTopic = ""): Promise<AutoScore> {
  const b = await fetchNaverPost(blogId, logNo);
  const kind = kindForTopic(b.topic, blogTopic);
  const rule = runRules({ title, body: b.text, stage: "post", photosManual: b.photos, kind });
  const sum = summarize(rule, null, false);
  return { total: sum.total, grade: sum.grade, axes: sum.axes, photos: b.photos, chars: b.chars, findingCount: rule.findings.length, rubric: RUBRIC_VERSION, heads: rule.metrics.heads, fixes: buildFixes(rule, title), v: AUTO_V, list: rule.metrics.hasList || rule.metrics.hasTable, videos: b.videos, fp: rule.metrics.fpTotal, facts: rule.metrics.facts, readAt: new Date().toISOString(), kind, ...(b.topic ? { topic: b.topic } : {}) };
}

/** 블로그 하나를 분석한다: 공개 자료 수집 → 글 목록 저장 → 새 글 규칙 채점 → 지수 계산 → 일별 기록 저장 */
export async function analyzeBlog(blogId: string, manualIn: ManualStats = {}, scope: { admin: boolean; sid: string } = { admin: true, sid: "admin" }) {
  const [rssR, info] = await Promise.all([
    fetchBlogRss(blogId).catch((e): RssBlog & { error?: string } => ({ blogId, title: "", description: "", posts: [], error: e instanceof Error ? e.message : String(e) })),
    fetchNaverBlogInfo(blogId),
  ]);
  if (!rssR.posts.length && !info.posts.length) {
    throw new Error(("error" in rssR && rssR.error) || "블로그 글을 찾지 못했습니다. 아이디를 확인하세요.");
  }

  // 글 목록 합치기: 쌓아 둔 글 + 공개 글 목록 + RSS(요약·태그)
  const merged = new Map<string, StoredPost>();
  try {
    const snap = await adminDb.collection("blogcheck_posts").where("blogId", "==", blogId).limit(800).get();
    snap.docs.forEach((d) => { const x = d.data() as StoredPost; if (x.logNo) merged.set(x.logNo, x); });
  } catch (e) { console.error("[blog-check/blog] 저장된 글 읽기 실패:", e instanceof Error ? e.message : e); }
  const fresh = new Set<string>();
  info.posts.forEach((p) => {
    const old = merged.get(p.logNo);
    merged.set(p.logNo, { ...old, logNo: p.logNo, url: `https://blog.naver.com/${blogId}/${p.logNo}`, title: p.title || old?.title || "", category: p.category || old?.category || "", publishedAt: p.publishedAt || old?.publishedAt || "", summary: old?.summary || p.summary, tags: old?.tags || [], ...(p.noReactions ? {} : { comments: p.comments, likes: p.likes }), ...(p.topic || old?.topic ? { topic: p.topic || old?.topic } : {}) });
    fresh.add(p.logNo);
  });
  rssR.posts.forEach((p) => {
    if (!p.logNo) return;
    const old = merged.get(p.logNo);
    merged.set(p.logNo, { ...old, ...p, publishedAt: p.publishedAt || old?.publishedAt || "" });
    fresh.add(p.logNo);
  });
  // 최신순 정렬. 발행 시각을 못 읽은 글은 글 번호가 가까운 글의 시각으로 자리를 잡는다
  // (글 번호는 뒤에 쓴 글일수록 크다). 시각이 빈 새 글이 목록 맨 뒤로 밀려 빠지는 일을 막는다.
  const byNo = [...merged.values()].sort((a, b) => (BigInt(a.logNo) < BigInt(b.logNo) ? -1 : 1));
  const when = new Map<string, number>();
  let last = NaN;
  for (const p of byNo) { const t = Date.parse(p.publishedAt || ""); if (isFinite(t)) last = t; if (isFinite(last)) when.set(p.logNo, isFinite(t) ? t : last + 1); }
  last = NaN;
  for (let i = byNo.length - 1; i >= 0; i--) { const p = byNo[i]; const t = Date.parse(p.publishedAt || ""); if (isFinite(t)) last = t; else if (!when.has(p.logNo) && isFinite(last)) when.set(p.logNo, last - 1); }
  const posts = byNo.sort((a, b) => (when.get(b.logNo) ?? 0) - (when.get(a.logNo) ?? 0) || (BigInt(b.logNo) > BigInt(a.logNo) ? 1 : -1));

  // 최근 글 본문을 읽어 규칙 채점(AI 없음). 최신 글 몇 편은 고친 내용이 반영되도록 매번 다시 읽고,
  // 그 밖의 글은 아직 채점하지 않은 것만 읽는다.
  const autoNotes: string[] = [];
  const top = posts.slice(0, 30);
  const todo = [...top.slice(0, REREAD_NEWEST), ...top.slice(REREAD_NEWEST).filter((p) => p.auto?.rubric !== RUBRIC_VERSION || p.auto.v !== AUTO_V)].slice(0, AUTO_SCORE_PER_RUN);
  let failsInRow = 0;
  for (const p of todo) {
    try {
      p.auto = await scorePost(blogId, p.logNo, p.title, info.topic || "");
      fresh.add(p.logNo);
      failsInRow = 0;
    } catch (e) {
      // 한 편만 못 읽은 것이면 건너뛰고(예전 채점은 그대로 둔다), 잇달아 막히면 그만둔다
      autoNotes.push(`${p.title.slice(0, 20) || p.logNo}: ${e instanceof Error ? e.message : String(e)}`);
      if (++failsInRow >= 2) break;
    }
    await sleep(200);
  }

  try {
    const batch = adminDb.batch();
    posts.filter((p) => fresh.has(p.logNo)).slice(0, 450).forEach((p) => {
      batch.set(adminDb.collection("blogcheck_posts").doc(`${blogId}_${p.logNo}`), JSON.parse(JSON.stringify({ blogId, ...p, seenAt: new Date().toISOString() })), { merge: true });
    });
    await batch.commit();
  } catch (e) { console.error("[blog-check/blog] 글 목록 저장 실패:", e instanceof Error ? e.message : e); }

  // 글 진단(AI) 기록
  let scores: ScoreDoc[] = [];
  try {
    const s = (await scopedDocs(scope, "blogcheck_scores", 300)).sort((a, b) => String(b.data().createdAt || "").localeCompare(String(a.data().createdAt || ""))).slice(0, 200);
    scores = s.map((d) => ({ id: d.id, ...(d.data() as Omit<ScoreDoc, "id">) }));
  } catch (e) { console.error("[blog-check/blog] 채점 기록 읽기 실패:", e instanceof Error ? e.message : e); }
  const find = (p: StoredPost, stage: string) => scores.find((s) => s.stage === stage && (!!s.url?.includes(p.logNo) || norm(s.title) === norm(p.title)));

  const recent = posts.slice(0, 30).map((p) => {
    const pre = find(p, "pre"), post = find(p, "post");
    return {
      logNo: p.logNo, url: p.url, title: p.title, category: p.category, publishedAt: p.publishedAt,
      reactions: p.comments != null || p.likes != null ? (p.comments || 0) + (p.likes || 0) : null,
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
  // 가독성(글 구조)과 주제 분포는 본문을 읽은 최근 글에서 낸다
  const read = posts.slice(0, 30).filter((p) => p.auto?.v === AUTO_V).map((p) => p.auto!);
  const avg = (f: (a: AutoScore) => number) => read.reduce((sum, a) => sum + f(a), 0) / read.length;
  const topicOf = posts.slice(0, 30).map((p) => p.auto?.topic || p.topic || "").filter(Boolean);
  const topicCount = new Map<string, number>();
  topicOf.forEach((t) => topicCount.set(t, (topicCount.get(t) || 0) + 1));
  const topTopic = [...topicCount.entries()].sort((x, y) => y[1] - x[1])[0];
  if (scored) {
    scored.struct = read.length ? { count: read.length, heads: avg((a) => a.heads || 0), listRate: avg((a) => (a.list ? 1 : 0)), textRatio: avg((a) => (a.photos ? Math.min(1, a.chars / (a.photos * BLOG_B.charsPerPhoto)) : 1)), videoRate: avg((a) => (a.videos ? 1 : 0)) } : null;
    scored.topic = topTopic ? { count: topicOf.length, name: topTopic[0], share: topTopic[1] / topicOf.length } : null;
  }

  // 자동으로 모은 값 위에 직접 입력한 값을 덮는다
  const auto: ManualStats = { neighbors: info.neighbors, todayVisitors: info.todayVisitors, avgVisitors: info.avgVisitors, totalVisitors: info.totalVisitors, totalPosts: info.totalPosts, firstPostDate: info.firstPostDate, avgReactions: info.avgReactions };
  const manual = Object.fromEntries(Object.entries(manualIn || {}).filter(([, v]) => v != null && v !== "")) as ManualStats;
  const stats: ManualStats = { ...auto, ...manual };
  const diagnosis = diagnoseBlog(posts, stats, scored);

  // 오늘의 우리 점수를 일별 기록에 남긴다 (추이 그래프용)
  try {
    const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    await adminDb.collection("blogcheck_daily").doc(scopedId(scope, today)).set({ uid: scope.sid, date: today, blogId, ourChannelScore: diagnosis.overall.score, ourA: diagnosis.a.score, ourB: diagnosis.b.score, ...(scored ? { ourC: Math.round(scored.total * 10) / 10 } : {}), ...(stats.todayVisitors != null ? { visitors: stats.todayVisitors } : {}), ...(stats.neighbors != null ? { neighbors: stats.neighbors } : {}) }, { merge: true });
  } catch (e) { console.error("[blog-check/blog] 일별 기록 저장 실패:", e instanceof Error ? e.message : e); }

  // 내 블로그(관리자 기준 블로그)의 인용수를 네이버가 주면 날짜별 기록에 자동으로 남긴다
  if (scope.admin && info.citations && blogId === (process.env.BLOGCHECK_BLOG_ID || "app_monster")) {
    try {
      const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
      const c = info.citations;
      await adminDb.collection("blogcheck_ours").doc(scopedId(scope, today)).set({ uid: scope.sid, date: today, citationsTotal: c.total, source: "auto", approx: false, monthly: c.monthNo ? { month: c.monthNo, count: c.month } : null, basis: c.selectionMonthNo ? { month: c.selectionMonthNo, count: c.selection } : null, savedAt: new Date().toISOString() });
    } catch (e) { console.error("[blog-check/blog] 인용수 저장 실패:", e instanceof Error ? e.message : e); }
  }

  return {
    blog: { blogId, title: info.blogName || rssR.title || blogId, nickname: info.nickname || "", topic: info.topic || "", mateTopic: mateTopicOf(info.topic || ""), listCount: info.posts.length, rssCount: rssR.posts.length, storedCount: posts.length, mate: info.mate ?? null, citations: info.citations ?? null, influencer: info.influencer ?? null },
    info: stats,
    autoKeys: Object.entries(auto).filter(([, v]) => v != null).map(([k]) => k),
    failed: info.failed,
    visitorsByDay: info.visitorsByDay,
    autoNotes,
    diagnosis,
    scoredAvg: scored ? { count: scored.count, total: Math.round(scored.total * 10) / 10, ai: done.filter((r) => r.post!.ai).length, axes: AXES.map((a) => ({ key: a.key, label: a.label, ratio: Math.round(ratio(a.key) * 1000) / 1000 })) } : null,
    recent: recent.map(({ post, ...r }) => ({ ...r, post: post ? { total: post.total, grade: post.grade, findings: post.findings, ai: post.ai } : null })),
  };
}
