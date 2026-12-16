import { analyzeBlog } from "@/lib/blog-check/analyze";

export const maxDuration = 60;

/**
 * 하루 한 번 내 블로그를 분석해 글 목록과 그날 점수를 쌓는다.
 * Vercel Cron이 부른다. CRON_SECRET 환경변수가 있으면 그 값으로, 없으면 Vercel Cron의 User-Agent로 확인한다.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const ok = secret
    ? request.headers.get("authorization") === `Bearer ${secret}`
    : (request.headers.get("user-agent") || "").includes("vercel-cron");
  if (!ok) return Response.json({ error: "권한이 없습니다." }, { status: 401 });
  const blogId = process.env.BLOGCHECK_BLOG_ID || "app_monster";
  try {
    const r = await analyzeBlog(blogId);
    return Response.json({ success: true, blogId, overall: r.diagnosis.overall.score, a: r.diagnosis.a.score, b: r.diagnosis.b.score, stored: r.blog.storedCount, failed: r.failed });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "알 수 없는 오류";
    console.error("[cron/blog-check] 에러:", msg);
    return Response.json({ error: msg }, { status: 500 });
  }
}
