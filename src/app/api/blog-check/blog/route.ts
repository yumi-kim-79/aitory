import { adminDb } from "@/lib/firebase-admin";
import { requireAdmin } from "@/lib/blog-check/guard";
import { fetchBlogRss, parseBlogId, RssBlog, RssPost } from "@/lib/blog-check/rss";
import { fetchNaverBlogInfo, fetchNaverPost } from "@/lib/blog-check/naver-blog";
import { diagnoseBlog, ManualStats, quickTitleCheck, ScoredAvg } from "@/lib/blog-check/blog-score";
import { runRules, summarize } from "@/lib/blog-check/rules";
import { AXES, RUBRIC_VERSION } from "@/lib/blog-check/rubric";

export const maxDuration = 60;

const norm = (s: string) => s.replace(/\s/g, "").toLowerCase();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const AUTO_SCORE_PER_RUN = 12; // 한 번 분석할 때 새로 본문을 읽어 규칙 채점하는 글 수

interface AutoScore { total: number; grade: string; axes: Record<string, number>; photos: number; chars: number; findingCount: number; rubric: string }
interface StoredPost extends RssPost { comments?: number; likes?: number; auto?: AutoScore }
interface ScoreDoc { id: string; stage: string; title: string; url?: string; total: number; grade: string; axes: Record<string, number>; photos?: number; findingCount?: number; ai?: boolean; createdAt: string }

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (auth instanceof Response) return auth;
  try {
    const body = (await request.json()) as { blog?: string; manual?: ManualStats };
    const blogId = parseBlogId(body.blog || "");
    if (!blogId) return Response.json({ error: "블로그 아이디 또는 주소를 확인하세요." }, { status: 400 });

    const [rssR, info] = await Promise.all([
      fetchBlogRss(blogId).catch((e): RssBlog & { error?: string } => ({ blogId, title: "", description: "", posts: [], error: e instanceof Error ? e.message : String(e) })),
      fetchNaverBlogInfo(blogId),
    ]);
    if (!rssR.posts.length && !info.posts.length) {
      return Response.json({ error: ("error" in rssR && rssR.error) || "블로그 글을 찾지 못했습니다. 아이디를 확인하세요." }, { status: 404 });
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
      merged.set(p.logNo, { ...old, logNo: p.logNo, url: `https://blog.naver.com/${blogId}/${p.logNo}`, title: p.title || old?.title || "", category: p.category || old?.category || "", publishedAt: p.publishedAt || old?.publishedAt || "", summary: old?.summary || p.summary, tags: old?.tags || [], comments: p.comments, likes: p.likes });
      fresh.add(p.logNo);
    });
    rssR.posts.forEach((p) => {
      if (!p.logNo) return;
      const old = merged.get(p.logNo);
      merged.set(p.logNo, { ...old, ...p, publishedAt: p.publishedAt || old?.publishedAt || "" });
      fresh.add(p.logNo);
    });
    const posts = [...merged.values()].sort((a, b) => (b.publishedAt || "").localeCompare(a.publishedAt || ""));

    // 최근 글 본문을 읽어 규칙 채점(AI 없음). 이미 채점한 글은 다시 읽지 않는다.
    const autoNotes: string[] = [];
    const todo = posts.slice(0, 30).filter((p) => p.auto?.rubric !== RUBRIC_VERSION).slice(0, AUTO_SCORE_PER_RUN);
    for (const p of todo) {
      try {
        const b = await fetchNaverPost(blogId, p.logNo);
        const rule = runRules({ title: p.title, body: b.text, stage: "post", photosManual: b.photos });
        const sum = summarize(rule, null, false);
        p.auto = { total: sum.total, grade: sum.grade, axes: sum.axes, photos: b.photos, chars: b.chars, findingCount: rule.findings.length, rubric: RUBRIC_VERSION };
        fresh.add(p.logNo);
      } catch (e) {
        autoNotes.push(e instanceof Error ? e.message : String(e));
        break; // 한 편이 막히면 나머지도 막힐 가능성이 높다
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
      const s = await adminDb.collection("blogcheck_scores").orderBy("createdAt", "desc").limit(200).get();
      scores = s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ScoreDoc, "id">) }));
    } catch (e) { console.error("[blog-check/blog] 채점 기록 읽기 실패:", e instanceof Error ? e.message : e); }
    const find = (p: StoredPost, stage: string) => scores.find((s) => s.stage === stage && (!!s.url?.includes(p.logNo) || norm(s.title) === norm(p.title)));

    const recent = posts.slice(0, 30).map((p) => {
      const pre = find(p, "pre"), post = find(p, "post");
      return {
        logNo: p.logNo, url: p.url, title: p.title, category: p.category, publishedAt: p.publishedAt,
        reactions: p.comments != null || p.likes != null ? (p.comments || 0) + (p.likes || 0) : null,
        quick: quickTitleCheck(p.title),
        pre: pre ? { total: pre.total, grade: pre.grade } : null,
        post: post ? { total: post.total, grade: post.grade, findings: post.findingCount ?? null, ai: true, axes: post.axes, photos: post.photos ?? 0 }
          : p.auto ? { total: p.auto.total, grade: p.auto.grade, findings: p.auto.findingCount, ai: false, axes: p.auto.axes, photos: p.auto.photos } : null,
      };
    });
    const done = recent.filter((r) => r.post);
    const ratio = (k: string) => done.reduce((sum, r) => sum + (r.post!.axes?.[k] || 0) / (AXES.find((a) => a.key === k)?.max || 1), 0) / done.length;
    const scored: ScoredAvg | null = done.length
      ? { count: done.length, total: done.reduce((a, r) => a + r.post!.total, 0) / done.length, experience: ratio("experience"), expertise: ratio("expertise"), readability: ratio("readability"), photos: done.reduce((a, r) => a + r.post!.photos, 0) / done.length }
      : null;

    // 자동으로 모은 값 위에 직접 입력한 값을 덮는다
    const auto: ManualStats = { neighbors: info.neighbors, todayVisitors: info.todayVisitors, avgVisitors: info.avgVisitors, totalVisitors: info.totalVisitors, totalPosts: info.totalPosts, firstPostDate: info.firstPostDate, avgReactions: info.avgReactions };
    const manual = Object.fromEntries(Object.entries(body.manual || {}).filter(([, v]) => v != null && v !== "")) as ManualStats;
    const stats: ManualStats = { ...auto, ...manual };
    const diagnosis = diagnoseBlog(posts, stats, scored);

    // 오늘의 우리 점수를 일별 기록에 남긴다 (추이 그래프용)
    try {
      const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
      await adminDb.collection("blogcheck_daily").doc(today).set({ date: today, blogId, ourChannelScore: diagnosis.overall.score, ourA: diagnosis.a.score, ourB: diagnosis.b.score, ...(scored ? { ourC: Math.round(scored.total * 10) / 10 } : {}), ...(stats.todayVisitors != null ? { visitors: stats.todayVisitors } : {}), ...(stats.neighbors != null ? { neighbors: stats.neighbors } : {}) }, { merge: true });
    } catch (e) { console.error("[blog-check/blog] 일별 기록 저장 실패:", e instanceof Error ? e.message : e); }

    return Response.json({
      blog: { blogId, title: info.blogName || rssR.title || blogId, nickname: info.nickname || "", topic: info.topic || "", listCount: info.posts.length, rssCount: rssR.posts.length, storedCount: posts.length },
      info: stats,
      autoKeys: Object.entries(auto).filter(([, v]) => v != null).map(([k]) => k),
      failed: info.failed,
      visitorsByDay: info.visitorsByDay,
      autoNotes,
      diagnosis,
      scoredAvg: scored ? { count: scored.count, total: Math.round(scored.total * 10) / 10, ai: done.filter((r) => r.post!.ai).length } : null,
      recent: recent.map(({ post, ...r }) => ({ ...r, post: post ? { total: post.total, grade: post.grade, findings: post.findings, ai: post.ai } : null })),
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "알 수 없는 오류";
    console.error("[blog-check/blog] 에러:", msg);
    return Response.json({ error: msg }, { status: 500 });
  }
}
