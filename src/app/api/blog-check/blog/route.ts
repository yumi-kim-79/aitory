import { adminDb } from "@/lib/firebase-admin";
import { requireAdmin } from "@/lib/blog-check/guard";
import { fetchBlogRss, parseBlogId, RssPost } from "@/lib/blog-check/rss";
import { diagnoseBlog, ManualStats, quickTitleCheck, ScoredAvg } from "@/lib/blog-check/blog-score";
import { AXES } from "@/lib/blog-check/rubric";

export const maxDuration = 30;

const norm = (s: string) => s.replace(/\s/g, "").toLowerCase();

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (auth instanceof Response) return auth;
  try {
    const body = (await request.json()) as { blog?: string; manual?: ManualStats };
    const blogId = parseBlogId(body.blog || "");
    if (!blogId) return Response.json({ error: "블로그 아이디 또는 주소를 확인하세요." }, { status: 400 });

    const rss = await fetchBlogRss(blogId);

    // RSS는 최근 50건만 주므로 글 목록을 쌓아 둔다 (저장 실패해도 진단은 계속)
    let posts: RssPost[] = rss.posts;
    try {
      const batch = adminDb.batch();
      rss.posts.filter((p) => p.logNo).forEach((p) => {
        batch.set(adminDb.collection("blogcheck_posts").doc(`${blogId}_${p.logNo}`), { blogId, ...p, seenAt: new Date().toISOString() }, { merge: true });
      });
      await batch.commit();
      const snap = await adminDb.collection("blogcheck_posts").where("blogId", "==", blogId).limit(600).get();
      const merged = new Map<string, RssPost>();
      snap.docs.forEach((d) => { const x = d.data() as RssPost; if (x.logNo) merged.set(x.logNo, x); });
      rss.posts.forEach((p) => merged.set(p.logNo || p.url, p));
      posts = [...merged.values()];
    } catch (e) {
      console.error("[blog-check/blog] 글 목록 저장 실패:", e instanceof Error ? e.message : e);
    }
    posts.sort((a, b) => (b.publishedAt || "").localeCompare(a.publishedAt || ""));

    // 글 진단으로 채점해 둔 기록
    interface ScoreDoc { id: string; stage: string; title: string; url?: string; total: number; grade: string; axes: Record<string, number>; photos?: number; findingCount?: number; createdAt: string }
    let scores: ScoreDoc[] = [];
    try {
      const s = await adminDb.collection("blogcheck_scores").orderBy("createdAt", "desc").limit(200).get();
      scores = s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ScoreDoc, "id">) }));
    } catch (e) {
      console.error("[blog-check/blog] 채점 기록 읽기 실패:", e instanceof Error ? e.message : e);
    }
    const titleSet = new Set(posts.map((p) => norm(p.title)));
    const mine = scores.filter((s) => s.stage === "post" && (s.url?.includes(blogId) || titleSet.has(norm(s.title))));
    const ratio = (k: string) => mine.reduce((sum, s) => sum + (s.axes?.[k] || 0) / (AXES.find((a) => a.key === k)?.max || 1), 0) / mine.length;
    const scored: ScoredAvg | null = mine.length
      ? { count: mine.length, total: mine.reduce((a, s) => a + s.total, 0) / mine.length, experience: ratio("experience"), expertise: ratio("expertise"), readability: ratio("readability"), photos: mine.reduce((a, s) => a + (s.photos || 0), 0) / mine.length }
      : null;

    const diagnosis = diagnoseBlog(posts, body.manual || {}, scored);
    const find = (p: RssPost, stage: string) => scores.find((s) => s.stage === stage && (norm(s.title) === norm(p.title) || (!!p.logNo && !!s.url?.includes(p.logNo))));
    const recent = posts.slice(0, 30).map((p) => {
      const pre = find(p, "pre"), post = find(p, "post");
      return {
        ...p,
        quick: quickTitleCheck(p.title),
        pre: pre ? { total: pre.total, grade: pre.grade } : null,
        post: post ? { total: post.total, grade: post.grade, findings: post.findingCount ?? null } : null,
      };
    });

    return Response.json({
      blog: { blogId, title: rss.title, description: rss.description, rssCount: rss.posts.length, storedCount: posts.length },
      diagnosis,
      scoredAvg: scored ? { count: scored.count, total: Math.round(scored.total * 10) / 10 } : null,
      recent,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "알 수 없는 오류";
    console.error("[blog-check/blog] 에러:", msg);
    return Response.json({ error: msg }, { status: 500 });
  }
}
