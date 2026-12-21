import { adminDb } from "@/lib/firebase-admin";
import { requireAccess, scopedDocs, scopedId } from "@/lib/blog-check/guard";
import { historyDaysOf } from "@/lib/blog-check/plans";

export const maxDuration = 30;
const COL = "blogcheck_daily";
const DAILY_FIELDS = ["citationsTotal", "citationsMonth", "views", "postCount", "blogmateTotal", "blogmateA", "blogmateB", "blogmateC"] as const;

/** 일별 기록: 인용수, 조회수, 글 수, 블로그메이트 점수(직접 입력) + 우리 채널 점수(블로그 분석 때 자동 저장) */
export async function GET(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const docs = await scopedDocs(auth, COL, 400);
    const all = docs.map((d) => d.data() as { date?: string }).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
    // 요금제에 따라 보여 주는 기간이 다르다. 기록 자체는 지우지 않으므로 요금제를 올리면 다시 보인다.
    const days = historyDaysOf(auth.plan);
    const since = days == null ? "" : new Date(Date.now() + 9 * 3600000 - days * 86400000).toISOString().slice(0, 10);
    const items = all.filter((x) => (x.date || "") >= since).slice(-400);
    return Response.json({ items, historyDays: days, hidden: all.length - items.length });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}

/** rows: [{date:"YYYY-MM-DD", citationsTotal?, ...}] 한 줄 입력과 CSV 가져오기 모두 이 형식 */
export async function POST(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const { rows } = (await request.json()) as { rows: Record<string, unknown>[] };
    const batch = adminDb.batch();
    let n = 0;
    for (const r of (rows || []).slice(0, 400)) {
      const date = String(r.date || "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const doc: Record<string, unknown> = { date, uid: auth.sid };
      for (const f of DAILY_FIELDS) {
        const v = r[f];
        if (v === "" || v == null) continue;
        const num = Number(String(v).replace(/,/g, ""));
        if (isFinite(num)) doc[f] = num;
      }
      if (Object.keys(doc).length < 3) continue;
      batch.set(adminDb.collection(COL).doc(scopedId(auth, date)), doc, { merge: true });
      n++;
    }
    if (!n) return Response.json({ error: "저장할 값이 없습니다. 날짜(YYYY-MM-DD)와 숫자를 확인하세요." }, { status: 400 });
    await batch.commit();
    return Response.json({ success: true, count: n });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}
