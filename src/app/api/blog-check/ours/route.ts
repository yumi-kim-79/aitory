import { adminDb } from "@/lib/firebase-admin";
import { requireAccess, scopedDocs, scopedId } from "@/lib/blog-check/guard";

export const maxDuration = 30;
const kstDate = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);

/** 우리 블로그의 누적 인용수 기록. 네이버가 공개하지 않는 값이라 내 화면에서 읽어 온 숫자를 날짜별로 쌓는다. */
export async function GET(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const docs = await scopedDocs(auth, "blogcheck_ours", 400);
    const history = docs.map((d) => d.data() as { date: string; citationsTotal: number; source?: string; approx?: boolean }).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 90);
    return Response.json({ latest: history[0] || null, history });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    type Pair = { month: number; count: number } | null | undefined;
    const { citationsTotal, source, approx, monthly, basis } = (await request.json()) as { citationsTotal: number; source?: string; approx?: boolean; monthly?: Pair; basis?: Pair };
    const pair = (p: Pair) => (p && Number.isInteger(p.month) && p.month >= 1 && p.month <= 12 && Number.isFinite(p.count) && p.count >= 0 ? { month: p.month, count: Math.round(p.count) } : null);
    const n = Number(citationsTotal);
    if (!Number.isFinite(n) || n < 0 || n > 1e12) return Response.json({ error: "인용수는 0 이상의 숫자여야 합니다." }, { status: 400 });
    const date = kstDate();
    await adminDb.collection("blogcheck_ours").doc(scopedId(auth, date)).set({ uid: auth.sid, date, citationsTotal: Math.round(n), source: source === "button" ? "button" : "manual", approx: !!approx, monthly: pair(monthly), basis: pair(basis), savedAt: new Date().toISOString() });
    return Response.json({ success: true, date });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}
