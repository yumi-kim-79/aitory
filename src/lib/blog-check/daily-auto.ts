// 일별 기록 자동 저장: 자정이 지난 뒤(한국 시간 0시 10분) 전날의 확정 수치를 사용자별 일별 기록(blogcheck_daily)에 남긴다.
// 자동으로 읽을 수 있는 값만 남긴다: 방문자 수(전날 확정), 글 수, 이웃 수, 그리고 메이트 블로그는 네이버가 공개하는 인용수.
// 메이트가 아닌 블로그의 인용수와 조회수는 로그인한 본인 통계에만 있어 읽지 못한다(화면에서 직접 입력).
import { adminDb } from "@/lib/firebase-admin";
import { scopedId } from "./guard";
import { fetchBlogBasics, fetchVisitorsByDay } from "./naver-blog";
import type { Prefs } from "./prefs";

export const DAILY_AUTO_KST = "0시 10분";
const kstDay = (t: number) => new Date(t + 9 * 3600000).toISOString().slice(0, 10);

export async function recordDailyStats(prefs: Prefs[], opts: { deadline?: number; now?: number } = {}) {
  const now = opts.now ?? Date.now();
  const deadline = opts.deadline ?? Date.now() + 45000;
  const yesterday = kstDay(now - 86400000);
  const out = { date: yesterday, saved: 0, failed: 0, skipped: 0 };
  // 같은 블로그를 여러 사람이 쓰면 한 번만 읽는다
  const cache = new Map<string, Promise<Record<string, number>>>();
  const read = (blogId: string) => {
    if (!cache.has(blogId)) cache.set(blogId, (async () => {
      const [basics, days] = await Promise.all([fetchBlogBasics(blogId).catch(() => null), fetchVisitorsByDay(blogId)]);
      const v: Record<string, number> = {};
      const y = days.find((d) => d.date === yesterday);
      if (y) v.visitors = y.count;
      if (basics?.totalPosts != null) v.postCount = basics.totalPosts;
      if (basics?.neighbors != null) v.neighbors = basics.neighbors;
      const c = basics?.citations;
      if (c) {
        v.citationsTotal = c.total;
        // 달이 막 바뀐 날에는 "이번 달" 값이 새 달 것이므로 전날 기록에는 넣지 않는다
        if (!c.monthNo || c.monthNo === Number(yesterday.slice(5, 7))) v.citationsMonth = c.month;
      }
      return v;
    })());
    return cache.get(blogId)!;
  };
  for (const p of prefs) {
    if (!p.blogId) continue;
    if (Date.now() > deadline) { out.skipped++; continue; }
    try {
      const v = await read(p.blogId);
      if (!Object.keys(v).length) { out.failed++; continue; }
      const scope = { admin: p.uid === "admin", sid: p.uid };
      await adminDb.collection("blogcheck_daily").doc(scopedId(scope, yesterday)).set({ uid: p.uid, date: yesterday, blogId: p.blogId, ...v, autoAt: new Date().toISOString() }, { merge: true });
      out.saved++;
    } catch (e) { out.failed++; console.error("[blog-check/daily-auto] 실패:", p.uid, e instanceof Error ? e.message : e); }
  }
  return out;
}
