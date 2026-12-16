import { adminDb } from "@/lib/firebase-admin";
import { owns, requireAccess, scopedDocs } from "@/lib/blog-check/guard";

export const maxDuration = 30;
const COL = "blogcheck_citations";

/** AI 브리핑 인용 확인 기록 (사람이 검색해서 입력) */
export async function GET(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const docs = await scopedDocs(auth, COL, 400);
    const items = docs.map((d) => ({ id: d.id, ...(d.data() as { checkedAt?: string }) })).sort((a, b) => (b.checkedAt || "").localeCompare(a.checkedAt || "")).slice(0, 300);
    return Response.json({ items });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const b = (await request.json()) as { keyword?: string; checkedAt?: string; briefingShown?: boolean; ourBlog?: string; sources?: { blogName: string; postedAgo?: string }[] };
    const keyword = b.keyword?.trim();
    if (!keyword || !/^\d{4}-\d{2}-\d{2}$/.test(b.checkedAt || "")) return Response.json({ error: "검색어와 확인 날짜가 필요합니다." }, { status: 400 });
    const ourBlog = ["sources", "images", "none"].includes(b.ourBlog || "") ? b.ourBlog : "none";
    const sources = (b.sources || []).map((s) => ({ blogName: String(s.blogName || "").trim().slice(0, 60), postedAgo: String(s.postedAgo || "").trim().slice(0, 30) })).filter((s) => s.blogName).slice(0, 20);
    const ref = await adminDb.collection(COL).add({ uid: auth.sid, keyword, checkedAt: b.checkedAt, briefingShown: b.briefingShown !== false, ourBlog, sources, createdAt: new Date().toISOString() });
    // 갱신 대상 목록에 같은 검색어가 있으면 인용 상태를 맞춰 둔다
    const r = (await adminDb.collection("blogcheck_refresh").where("keyword", "==", keyword).limit(20).get()).docs.filter((d) => owns(auth, d.data()));
    if (r.length) await r[0].ref.set({ citationStatus: ourBlog === "none" ? "없음" : ourBlog === "sources" ? "출처 목록" : "이미지 묶음", citationCheckedAt: b.checkedAt }, { merge: true });
    return Response.json({ success: true, id: ref.id });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return Response.json({ error: "id 필수" }, { status: 400 });
  const ref = adminDb.collection(COL).doc(id);
  if (!owns(auth, (await ref.get()).data())) return Response.json({ error: "기록을 찾지 못했습니다." }, { status: 404 });
  await ref.delete();
  return Response.json({ success: true });
}
