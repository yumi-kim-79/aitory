import { adminDb } from "@/lib/firebase-admin";
import { requireAccess, scopedDocs, scopedId, takeQuota } from "@/lib/blog-check/guard";
import { computeReadiness } from "@/lib/blog-check/readiness";
import { getPrefs, savePrefs } from "@/lib/blog-check/prefs";
import { parseBlogId } from "@/lib/blog-check/rss";
import { MATE_TOPICS } from "@/lib/blog-check/mate-topics";

export const maxDuration = 60;
const COL = "blogcheck_ready";

/** 이번 달 내 인용수: 인용 추적에 남긴 기록(북마클릿)이 이번 달 것이면 그 값, 아니면 설정에 넣어 둔 값. */
async function myCitations(auth: { admin: boolean; sid: string }, prefValue?: number | null): Promise<{ value: number | null; from: string }> {
  try {
    const month = new Date(Date.now() + 9 * 3600000).getUTCMonth() + 1;
    const docs = await scopedDocs(auth, "blogcheck_ours", 200);
    const latest = docs.map((d) => d.data() as { date?: string; monthly?: { month: number; count: number } | null }).sort((a, b) => (b.date || "").localeCompare(a.date || ""))[0];
    if (latest?.monthly && latest.monthly.month === month) return { value: latest.monthly.count, from: `인용 추적 ${latest.date} 기록` };
  } catch { /* 기록이 없으면 설정 값 */ }
  return { value: prefValue ?? null, from: "직접 입력" };
}

/** 준비도 기록(날짜별 점수). */
export async function GET(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const docs = await scopedDocs(auth, COL, 200);
    const history = docs.map((d) => d.data() as { date?: string }).sort((a, b) => (a.date || "").localeCompare(b.date || "")).slice(-60);
    return Response.json({ history, prefs: await getPrefs(auth) });
  } catch (error) { return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 }); }
}

export async function POST(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const b = (await request.json()) as { blog?: string; topic?: string; citationsMonth?: number | string | null };
    const prefs = await getPrefs(auth);
    const blogId = parseBlogId(b.blog || prefs.blogId || "");
    if (!blogId) return Response.json({ error: "블로그 아이디 또는 주소를 넣어 주세요." }, { status: 400 });
    const topic = (MATE_TOPICS as readonly string[]).includes(b.topic || "") ? (b.topic as string) : "";
    const over = await takeQuota(auth, "blog");
    if (over) return over;
    const typed = b.citationsMonth === "" || b.citationsMonth == null ? undefined : Math.max(0, Math.round(Number(b.citationsMonth)));
    const patch = { ...(prefs.blogId ? {} : { blogId }), ...(typed !== undefined && isFinite(typed) ? { citationsMonth: typed } : {}) };
    if (Object.keys(patch).length) await savePrefs(auth, patch).catch(() => {});
    const cite = typed !== undefined && isFinite(typed) ? { value: typed, from: "직접 입력" } : await myCitations(auth, prefs.citationsMonth);
    const ready = await computeReadiness(blogId, topic, { citationsMonth: cite.value, citationsFrom: cite.from });
    try {
      await adminDb.collection(COL).doc(scopedId(auth, `${ready.date}_${blogId}`)).set({ uid: auth.sid, date: ready.date, blogId, topic: ready.topic, score: ready.score, estimated: ready.estimated, parts: Object.fromEntries(ready.parts.map((p) => [p.key, p.ratio])) });
    } catch (e) { console.error("[blog-check/ready] 기록 저장 실패:", e instanceof Error ? e.message : e); }
    return Response.json({ ready });
  } catch (error) {
    console.error("[blog-check/ready] 에러:", error instanceof Error ? error.message : error);
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}
