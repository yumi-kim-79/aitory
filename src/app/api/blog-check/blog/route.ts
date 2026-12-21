import { adminDb } from "@/lib/firebase-admin";
import { owns, requireAccess, scopedDocs, takeQuota } from "@/lib/blog-check/guard";
import { detectBlog } from "@/lib/blog-check/platforms";
import { analyzeWebBlog } from "@/lib/blog-check/analyze-web";
import { analyzeBlog } from "@/lib/blog-check/analyze";
import { fetchRawSample } from "@/lib/blog-check/naver-blog";
import type { ManualStats } from "@/lib/blog-check/blog-score";

export const maxDuration = 60;
const COL = "blogcheck_analyses";
const fail = (error: unknown, status = 500) => Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status });

/** 분석 기록. id 없이 부르면 목록(최근 40건), id를 주면 그때의 분석 결과 전체. */
export async function GET(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const id = new URL(request.url).searchParams.get("id");
    if (id) {
      const d = await adminDb.collection(COL).doc(id).get();
      const x = d.data() as { data: string; createdAt: string; uid?: string } | undefined;
      if (!d.exists || !x || !owns(auth, x)) return Response.json({ error: "분석 기록을 찾지 못했습니다." }, { status: 404 });
      return Response.json({ ...JSON.parse(x.data), analysisId: d.id, analyzedAt: x.createdAt });
    }
    const docs = await scopedDocs(auth, COL, 200, ["blogId", "title", "createdAt", "score", "grade"]);
    const items = docs.map((d) => { const { uid: _u, ...x } = d.data() as { uid?: string; createdAt?: string }; void _u; return { id: d.id, ...x }; }).sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || "")).slice(0, 40);
    return Response.json({ items });
  } catch (error) { return fail(error); }
}

export async function POST(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const body = (await request.json()) as { blog?: string; manual?: ManualStats; debug?: boolean };
    const ref = detectBlog(body.blog || "");
    if (!ref) return Response.json({ error: "블로그 아이디 또는 주소를 확인하세요. 예: blog.naver.com/아이디, 이름.tistory.com" }, { status: 400 });
    const blogId = ref.storeId;
    const over = await takeQuota(auth, "blog");
    if (over) return over;
    // 네이버는 지금까지의 전용 분석, 그 밖의 플랫폼은 공개 RSS로 분석한다
    const result = ref.platform === "naver" ? await analyzeBlog(blogId, body.manual, auth) : await analyzeWebBlog(ref, body.manual, auth);
    // 분석 결과를 기록으로 남겨, 다시 분석하지 않고도 언제든 열어 볼 수 있게 한다
    const createdAt = new Date().toISOString();
    let analysisId: string | null = null;
    try {
      const ref = adminDb.collection(COL).doc(`${blogId}_${createdAt.replace(/[^\d]/g, "").slice(0, 14)}${auth.admin ? "" : `_${auth.userId.slice(0, 6)}`}`);
      await ref.set({ uid: auth.sid, blogId, title: result.blog.title, createdAt, score: result.diagnosis.overall.score, grade: result.diagnosis.overall.grade, data: JSON.stringify(result) });
      analysisId = ref.id;
    } catch (e) { console.error("[blog-check/blog] 분석 기록 저장 실패:", e instanceof Error ? e.message : e); }
    return Response.json({ ...result, analysisId, analyzedAt: createdAt, ...(body.debug && auth.admin && ref.platform === "naver" ? { debug: await fetchRawSample(blogId) } : {}) });
  } catch (error) {
    console.error("[blog-check/blog] 에러:", error instanceof Error ? error.message : error);
    return fail(error);
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const id = new URL(request.url).searchParams.get("id");
    if (!id) return Response.json({ error: "id가 필요합니다." }, { status: 400 });
    const ref = adminDb.collection(COL).doc(id);
    if (!owns(auth, (await ref.get()).data())) return Response.json({ error: "분석 기록을 찾지 못했습니다." }, { status: 404 });
    await ref.delete();
    return Response.json({ success: true });
  } catch (error) { return fail(error); }
}
