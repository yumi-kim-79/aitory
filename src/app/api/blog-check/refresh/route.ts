import { adminDb } from "@/lib/firebase-admin";
import { owns, requireAccess, scopedDocs } from "@/lib/blog-check/guard";

export const maxDuration = 30;
const COL = "blogcheck_refresh";
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (d: string, n: number) => new Date(new Date(d + "T00:00:00Z").getTime() + n * 86400000).toISOString().slice(0, 10);

interface Body { id?: string; keyword?: string; variants?: string[]; lastPublishedAt?: string; askedQuestions?: string[]; nextDueAt?: string; remove?: boolean; items?: Body[] }

function clean(b: Body) {
  const out: Record<string, unknown> = {};
  if (b.keyword != null) out.keyword = b.keyword.trim();
  if (b.variants) out.variants = b.variants.map((v) => v.trim()).filter(Boolean).slice(0, 20);
  if (b.askedQuestions) out.askedQuestions = b.askedQuestions.map((v) => v.trim()).filter(Boolean).slice(0, 50);
  if (b.lastPublishedAt != null && (b.lastPublishedAt === "" || DATE.test(b.lastPublishedAt))) {
    out.lastPublishedAt = b.lastPublishedAt;
    // 다음 갱신 예정일 = 마지막 발행 + 10일 (7~14일의 가운데). 직접 넣으면 그 값을 쓴다.
    if (b.lastPublishedAt && !b.nextDueAt) out.nextDueAt = addDays(b.lastPublishedAt, 10);
  }
  if (b.nextDueAt != null && (b.nextDueAt === "" || DATE.test(b.nextDueAt))) out.nextDueAt = b.nextDueAt;
  return out;
}

/** 갱신 대상 검색어 목록 */
export async function GET(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const docs = await scopedDocs(auth, COL, 300);
    return Response.json({ items: docs.map((d) => ({ id: d.id, ...d.data() })) });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}

/** 한 개 또는 여러 개(items) 추가. 같은 검색어가 있으면 덮어쓴다. */
export async function POST(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const b = (await request.json()) as Body;
    const list = (b.items || [b]).map(clean).filter((x) => x.keyword);
    if (!list.length) return Response.json({ error: "검색어가 필요합니다." }, { status: 400 });
    const existing = await scopedDocs(auth, COL, 300);
    const byKw = new Map(existing.map((d) => [d.data().keyword as string, d.ref]));
    const batch = adminDb.batch();
    list.slice(0, 100).forEach((x) => batch.set(byKw.get(x.keyword as string) || adminDb.collection(COL).doc(), { ...x, uid: auth.sid, updatedAt: new Date().toISOString() }, { merge: true }));
    await batch.commit();
    return Response.json({ success: true, count: list.length });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const b = (await request.json()) as Body;
    if (!b.id) return Response.json({ error: "id 필수" }, { status: 400 });
    const ref = adminDb.collection(COL).doc(b.id);
    if (!owns(auth, (await ref.get()).data())) return Response.json({ error: "항목을 찾지 못했습니다." }, { status: 404 });
    if (b.remove) await ref.delete();
    else await ref.set({ ...clean(b), updatedAt: new Date().toISOString() }, { merge: true });
    return Response.json({ success: true });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}
