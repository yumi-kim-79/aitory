import { giveBackQuota, requireAccess, takeQuota } from "@/lib/blog-check/guard";
import { rewritePost, WRITE_MAX_CHARS } from "@/lib/blog-check/ai-write";
import { fetchNaverPost, resolvePostUrl } from "@/lib/blog-check/naver-blog";

export const maxDuration = 120;

/** AI 수정 완성본(플러스부터): 진단한 글을 고칠 점을 반영해 통째로 다시 쓴다. 결과는 서버에 저장하지 않는다. */
export async function POST(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  const b = (await request.json()) as { title?: string; body?: string; keyword?: string; kind?: string; url?: string; fixes?: string[] };
  let title = (b.title || "").trim(), body = b.body || "";
  if (!body.trim() && b.url) {
    const ref = await resolvePostUrl(b.url);
    if (!ref) return Response.json({ error: "글 하나의 주소를 넣어 주세요. 예: blog.naver.com/아이디/글번호" }, { status: 400 });
    try { const post = await fetchNaverPost(ref.blogId, ref.logNo); body = post.text; if (!title) title = post.title; }
    catch (e) { return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 }); }
  }
  if (!title || body.trim().length < 200) return Response.json({ error: "제목과 200자 이상의 본문이 있어야 고쳐 쓸 수 있습니다." }, { status: 400 });
  const over = await takeQuota(auth, "rewrite");
  if (over) return over;
  try {
    const result = await rewritePost({ title, body, keyword: (b.keyword || "").trim(), kind: b.kind, stage: "pre", photosManual: null }, (b.fixes || []).map((x) => String(x).slice(0, 200)).slice(0, 8));
    return Response.json({ result, cut: body.length > WRITE_MAX_CHARS });
  } catch (e) {
    await giveBackQuota(auth, "rewrite");
    console.error("[blog-check/rewrite] 에러:", e instanceof Error ? e.message : e);
    return Response.json({ error: e instanceof Error ? e.message : "고쳐 쓰지 못했습니다." }, { status: 500 });
  }
}
