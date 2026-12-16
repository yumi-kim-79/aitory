import { adminDb } from "@/lib/firebase-admin";
import { owns, requireAccess, scopedDocs } from "@/lib/blog-check/guard";

export const maxDuration = 30;

export async function GET(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const docs = (await scopedDocs(auth, "blogcheck_scores", 300)).sort((a, b) => String(b.data().createdAt || "").localeCompare(String(a.data().createdAt || ""))).slice(0, 100);
    const items = docs.map((d) => {
      const x = d.data();
      return { id: d.id, stage: x.stage, title: x.title, keyword: x.keyword, url: x.url, total: x.total, grade: x.grade, axes: x.axes, ai: x.ai, rank: x.rank ?? null, findingCount: x.findingCount ?? 0, createdAt: x.createdAt, perf: x.perf || {} };
    });
    return Response.json({ items });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}

/** 성과 수동 입력(경쟁력지수, 인용 여부, 블로그메이트 등급) 또는 삭제 */
export async function PATCH(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const { id, perf, remove } = (await request.json()) as { id: string; perf?: { comp?: string; cited?: string; bm?: string }; remove?: boolean };
    if (!id) return Response.json({ error: "id 필수" }, { status: 400 });
    const ref = adminDb.collection("blogcheck_scores").doc(id);
    if (!owns(auth, (await ref.get()).data())) return Response.json({ error: "기록을 찾지 못했습니다." }, { status: 404 });
    if (remove) await ref.delete();
    else await ref.set({ perf: { comp: perf?.comp ?? "", cited: perf?.cited ?? "", bm: perf?.bm ?? "" } }, { merge: true });
    return Response.json({ success: true });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}
