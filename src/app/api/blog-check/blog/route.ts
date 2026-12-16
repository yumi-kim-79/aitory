import { adminDb } from "@/lib/firebase-admin";
import { requireAdmin } from "@/lib/blog-check/guard";
import { parseBlogId } from "@/lib/blog-check/rss";
import { analyzeBlog } from "@/lib/blog-check/analyze";
import { fetchRawSample } from "@/lib/blog-check/naver-blog";
import type { ManualStats } from "@/lib/blog-check/blog-score";

export const maxDuration = 60;
const COL = "blogcheck_analyses";
const fail = (error: unknown, status = 500) => Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status });

/** 분석 기록. id 없이 부르면 목록(최근 40건), id를 주면 그때의 분석 결과 전체. */
export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (auth instanceof Response) return auth;
  try {
    const id = new URL(request.url).searchParams.get("id");
    if (id) {
      const d = await adminDb.collection(COL).doc(id).get();
      if (!d.exists) return Response.json({ error: "분석 기록을 찾지 못했습니다." }, { status: 404 });
      const x = d.data() as { data: string; createdAt: string };
      return Response.json({ ...JSON.parse(x.data), analysisId: d.id, analyzedAt: x.createdAt });
    }
    const snap = await adminDb.collection(COL).orderBy("createdAt", "desc").limit(40).select("blogId", "title", "createdAt", "score", "grade").get();
    return Response.json({ items: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
  } catch (error) { return fail(error); }
}

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (auth instanceof Response) return auth;
  try {
    const body = (await request.json()) as { blog?: string; manual?: ManualStats; debug?: boolean };
    const blogId = parseBlogId(body.blog || "");
    if (!blogId) return Response.json({ error: "블로그 아이디 또는 주소를 확인하세요." }, { status: 400 });
    const result = await analyzeBlog(blogId, body.manual);
    // 분석 결과를 기록으로 남겨, 다시 분석하지 않고도 언제든 열어 볼 수 있게 한다
    const createdAt = new Date().toISOString();
    let analysisId: string | null = null;
    try {
      const ref = adminDb.collection(COL).doc(`${blogId}_${createdAt.replace(/[^\d]/g, "").slice(0, 14)}`);
      await ref.set({ blogId, title: result.blog.title, createdAt, score: result.diagnosis.overall.score, grade: result.diagnosis.overall.grade, data: JSON.stringify(result) });
      analysisId = ref.id;
    } catch (e) { console.error("[blog-check/blog] 분석 기록 저장 실패:", e instanceof Error ? e.message : e); }
    return Response.json({ ...result, analysisId, analyzedAt: createdAt, ...(body.debug ? { debug: await fetchRawSample(blogId) } : {}) });
  } catch (error) {
    console.error("[blog-check/blog] 에러:", error instanceof Error ? error.message : error);
    return fail(error);
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAdmin(request);
  if (auth instanceof Response) return auth;
  try {
    const id = new URL(request.url).searchParams.get("id");
    if (!id) return Response.json({ error: "id가 필요합니다." }, { status: 400 });
    await adminDb.collection(COL).doc(id).delete();
    return Response.json({ success: true });
  } catch (error) { return fail(error); }
}
