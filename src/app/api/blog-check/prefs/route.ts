import { requireAccess } from "@/lib/blog-check/guard";
import { getPrefs, savePrefs, Prefs } from "@/lib/blog-check/prefs";
import { parseBlogId } from "@/lib/blog-check/rss";
import { mailReady } from "@/lib/blog-check/mail";
import { detectBlog } from "@/lib/blog-check/platforms";

export const maxDuration = 15;

/** 내 설정: 내 블로그, 주간 리포트 메일, 새 글 자동 노출 확인, 주간 목표 편수. */
export async function GET(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  const p = await getPrefs(auth);
  return Response.json({ prefs: { ...p, email: p.email || auth.email }, accountEmail: auth.email, mailReady: mailReady() });
}

export async function POST(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const b = (await request.json()) as Partial<Prefs> & { blog?: string };
    const patch: Partial<Prefs> = {};
    if (b.blog != null || b.blogId != null) {
      const id = parseBlogId(String(b.blog ?? b.blogId ?? ""));
      if (!id) return Response.json({ error: "블로그 아이디 또는 주소를 확인하세요." }, { status: 400 });
      patch.blogId = id;
    }
    if (b.email != null) {
      const e = String(b.email).trim().toLowerCase();
      if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return Response.json({ error: "메일 주소를 확인하세요." }, { status: 400 });
      patch.email = e || auth.email;
    }
    // 진단에서 넣은 값: 다른 화면(키워드·글쓰기 추천)이 이어서 쓴다. 블로그로 읽을 수 있는 값만 받는다.
    if (typeof b.lastBlog === "string" && detectBlog(b.lastBlog)) patch.lastBlog = b.lastBlog.trim().slice(0, 300);
    if (typeof b.lastPost === "string" && detectBlog(b.lastPost)) patch.lastPost = b.lastPost.trim().slice(0, 500);
    if (typeof b.weeklyMail === "boolean") patch.weeklyMail = b.weeklyMail;
    if (typeof b.autoWatch === "boolean") patch.autoWatch = b.autoWatch;
    if (b.weeklyGoal != null) patch.weeklyGoal = Math.max(1, Math.min(14, Math.round(Number(b.weeklyGoal)) || 3));
    if (b.citationsMonth !== undefined) patch.citationsMonth = b.citationsMonth == null || !isFinite(Number(b.citationsMonth)) ? null : Math.max(0, Math.round(Number(b.citationsMonth)));
    const prefs = await savePrefs(auth, patch);
    return Response.json({ prefs: { ...prefs, email: prefs.email || auth.email } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}
