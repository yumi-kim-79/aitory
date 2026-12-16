import { adminDb } from "@/lib/firebase-admin";
import { requireAccess, requireAdmin } from "@/lib/blog-check/guard";

export const maxDuration = 30;

interface Mate { nickname: string; blogId: string; citationsTotal: number }

/** 붙여넣기로 가져온 메이트 명단. 월·주제별 문서 하나에 목록을 담는다. */
export async function GET(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const snap = await adminDb.collection("blogcheck_mates").limit(60).get();
    const lists = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as { id: string; month?: string }[];
    lists.sort((a, b) => (b.month || "").localeCompare(a.month || ""));
    const hs = await adminDb.collection("blogcheck_mate_history").limit(40).get();
    return Response.json({ lists, histories: hs.docs.map((d) => d.data()) });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (auth instanceof Response) return auth;
  try {
    const { month, topic, mates, ours } = (await request.json()) as { month: string; topic: string; mates: Mate[]; ours?: number };
    if (!/^\d{4}-\d{2}$/.test(month || "") || !topic?.trim() || !Array.isArray(mates) || !mates.length) {
      return Response.json({ error: "월(YYYY-MM), 주제, 명단이 필요합니다." }, { status: 400 });
    }
    const id = `${month}_${topic.trim().replace(/[\/\s]+/g, "-")}`;
    await adminDb.collection("blogcheck_mates").doc(id).set({ month, topic: topic.trim(), mates: mates.slice(0, 500), ours: ours ?? null, source: "paste", collectedAt: new Date().toISOString() });
    return Response.json({ success: true, id });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}
