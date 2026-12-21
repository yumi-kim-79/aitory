import { requireAccess, takeQuota } from "@/lib/blog-check/guard";
import { fetchPostList } from "@/lib/blog-check/naver-blog";
import { oldPostList, scoreOldPosts, storedPosts, streakOf } from "@/lib/blog-check/my-posts";
import { getPrefs, savePrefs } from "@/lib/blog-check/prefs";
import { parseBlogId } from "@/lib/blog-check/rss";
import { oldPostsOf } from "@/lib/blog-check/plans";
import type { Access } from "@/lib/blog-check/guard";
import { BlogRef, detectBlog } from "@/lib/blog-check/platforms";
import { mergeWebPosts, saveWebPosts, scoreOldWebPosts, webPostList } from "@/lib/blog-check/analyze-web";

type Old = ReturnType<typeof oldPostList>;
/** 요금제에 따라 손볼 글 목록을 앞에서 몇 편만 보여 준다. 가려진 편수는 locked로 알려 준다. */
const capOld = (a: Access, old: Old) => { const n = oldPostsOf(a.plan); return n == null || old.items.length <= n ? { ...old, locked: 0 } : { ...old, items: old.items.slice(0, n), locked: old.items.length - n }; };

export const maxDuration = 60;
const fail = (error: unknown, status = 500) => Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status });

async function view(blogId: string, goal: number) {
  const [live, stored] = await Promise.all([fetchPostList(blogId, 125, 10), storedPosts(blogId).catch(() => [])]);
  if (!live.length) throw new Error("블로그 글을 찾지 못했습니다. 아이디를 확인하세요.");
  return { live, stored, body: { blogId, streak: streakOf(live.map((p) => p.publishedAt), goal), old: oldPostList(stored), recent: live.slice(0, 8).map((p) => ({ logNo: p.logNo, url: `https://blog.naver.com/${blogId}/${p.logNo}`, title: p.title, publishedAt: p.publishedAt })) } };
}

/** 네이버 밖 블로그(티스토리, 워드프레스 등): 공개 RSS로 읽은 글 목록과 쌓아 둔 글로 같은 모양을 만든다. */
async function webView(ref: BlogRef, goal: number) {
  const { feed, live } = await webPostList(ref);
  const { posts, fresh, html } = await mergeWebPosts(ref.storeId, live);
  if (!posts.length) throw new Error("블로그 글을 찾지 못했습니다. 주소를 확인하세요.");
  await saveWebPosts(ref.storeId, posts, fresh);
  const body = { blogId: ref.home, platform: feed.platform, streak: streakOf(posts.map((p) => p.publishedAt).filter(Boolean), goal), old: oldPostList(posts), recent: posts.slice(0, 8).map((p) => ({ logNo: p.logNo, url: p.url, title: p.title, publishedAt: p.publishedAt })) };
  return { posts, html, body };
}

/** 발행 캘린더·연속 기록과 손볼 글 목록. ?blog=아이디 (없으면 설정의 내 블로그) */
export async function GET(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const prefs = await getPrefs(auth);
    const asked = new URL(request.url).searchParams.get("blog") || prefs.blogId || "";
    const ref = detectBlog(asked);
    if (ref && ref.platform !== "naver") {
      const body = (await webView(ref, prefs.weeklyGoal || 3)).body;
      return Response.json({ ...body, old: capOld(auth, body.old) });
    }
    const blogId = parseBlogId(asked);
    if (!blogId) return Response.json({ error: "블로그 아이디 또는 주소를 넣어 주세요." }, { status: 400 });
    if (!prefs.blogId) await savePrefs(auth, { blogId }).catch(() => {});
    const body = (await view(blogId, prefs.weeklyGoal || 3)).body;
    return Response.json({ ...body, old: capOld(auth, body.old) });
  } catch (e) { return fail(e); }
}

/** 예전 글을 6편 더 읽어 채점한 뒤 목록을 다시 돌려준다. 블로그 분석과 같은 하루 한도를 쓴다. */
export async function POST(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const b = (await request.json()) as { blog?: string };
    const prefs = await getPrefs(auth);
    const ref = detectBlog(b.blog || prefs.blogId || "");
    if (ref && ref.platform !== "naver") {
      const over = await takeQuota(auth, "blog");
      if (over) return over;
      const v = await webView(ref, prefs.weeklyGoal || 3);
      const done = await scoreOldWebPosts(ref.storeId, v.posts, v.html);
      return Response.json({ ...v.body, old: capOld(auth, oldPostList(await storedPosts(ref.storeId))), read: done.read, failed: done.failed });
    }
    const blogId = parseBlogId(b.blog || prefs.blogId || "");
    if (!blogId) return Response.json({ error: "블로그 아이디 또는 주소를 넣어 주세요." }, { status: 400 });
    const over = await takeQuota(auth, "blog");
    if (over) return over;
    const v = await view(blogId, prefs.weeklyGoal || 3);
    const done = await scoreOldPosts(blogId, v.stored, v.live);
    return Response.json({ ...v.body, old: capOld(auth, oldPostList(await storedPosts(blogId))), read: done.read, failed: done.failed });
  } catch (e) {
    console.error("[blog-check/my-posts] 에러:", e instanceof Error ? e.message : e);
    return fail(e);
  }
}
