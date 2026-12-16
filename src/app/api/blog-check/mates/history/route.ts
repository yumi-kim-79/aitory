import { adminDb } from "@/lib/firebase-admin";
import { requireAdmin } from "@/lib/blog-check/guard";
import { MATE_TOPICS } from "@/lib/blog-check/mate-topics";

export const maxDuration = 30;

/**
 * 지난 달 선정 이력과 인플루언서 여부를 손으로 넣는다. 네이버 명단은 이번 달 것만 내주기 때문에,
 * 우리가 모으기 전의 달은 여기 넣은 참고 자료로 채운다.
 * 형식: "아이디:6,7,12" 또는 "아이디:6,7,12:I" (I는 인플루언서)를 공백이나 줄바꿈으로 구분.
 * covered는 이 자료가 다루는 달 범위(예: 6~12)다.
 */
export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (auth instanceof Response) return auth;
  try {
    const { topic, text, from, to, year } = (await request.json()) as { topic: string; text: string; from: number; to: number; year: number };
    if (!(MATE_TOPICS as readonly string[]).includes(topic)) return Response.json({ error: "주제가 필요합니다." }, { status: 400 });
    if (!(from >= 1 && to <= 12 && from <= to) || !(year >= 2026 && year <= 2100)) return Response.json({ error: "달 범위와 연도가 필요합니다." }, { status: 400 });
    const ym = (m: number) => `${year}-${String(m).padStart(2, "0")}`;
    const sel: Record<string, string[]> = {};
    const influencers: string[] = [];
    for (const tok of String(text || "").split(/\s+/)) {
      const m = tok.match(/^([a-z0-9_-]{3,30}):([\d,]*)(:I)?$/i);
      if (!m) continue;
      const months = m[2].split(",").map(Number).filter((n) => n >= from && n <= to);
      sel[m[1]] = [...new Set(months)].sort((a, b) => a - b).map(ym);
      if (m[3]) influencers.push(m[1]);
    }
    const count = Object.keys(sel).length;
    if (!count) return Response.json({ error: "읽을 수 있는 줄이 없습니다." }, { status: 400 });
    const covered = Array.from({ length: to - from + 1 }, (_, i) => ym(from + i));
    await adminDb.collection("blogcheck_mate_history").doc(topic.replace(/[\/\s]+/g, "-")).set({ topic, covered, sel, influencers, source: "manual", notedAt: new Date().toISOString() });
    return Response.json({ success: true, count, influencers: influencers.length });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}
