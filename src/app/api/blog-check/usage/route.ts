import { adminDb } from "@/lib/firebase-admin";
import { requireAdmin } from "@/lib/blog-check/guard";
import { COST } from "@/lib/blog-check/rubric";
import { DAILY_SEARCH_LIMIT } from "@/lib/blog-check/naver";

export const maxDuration = 30;

/** 최근 30일 사용량: Claude 호출·토큰, 네이버 검색·검색광고 호출 수와 추정 비용 */
export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (auth instanceof Response) return auth;
  try {
    const snap = await adminDb.collection("blogcheck_usage").limit(400).get();
    const days = snap.docs
      .map((d) => {
        const x = d.data();
        const inTok = Number(x.claudeInputTokens) || 0, outTok = Number(x.claudeOutputTokens) || 0;
        const usd = (inTok * COST.inputPerMTok + outTok * COST.outputPerMTok) / 1e6;
        return { date: d.id, claudeCalls: Number(x.claudeCalls) || 0, inputTokens: inTok, outputTokens: outTok, naverSearch: Number(x.naverSearch) || 0, naverAd: Number(x.naverAd) || 0, usd: Math.round(usd * 1000) / 1000 };
      })
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 30);
    const sum = (k: "claudeCalls" | "inputTokens" | "outputTokens" | "naverSearch" | "naverAd" | "usd") => days.reduce((s, d) => s + d[k], 0);
    const scores = await adminDb.collection("blogcheck_scores").orderBy("createdAt", "desc").limit(200).get();
    const since = days.length ? days[days.length - 1].date : "";
    const aiScored = scores.docs.filter((d) => d.data().ai && String(d.data().createdAt || "").slice(0, 10) >= since).length;
    const usd = sum("usd");
    return Response.json({
      days,
      total: { claudeCalls: sum("claudeCalls"), inputTokens: sum("inputTokens"), outputTokens: sum("outputTokens"), naverSearch: sum("naverSearch"), naverAd: sum("naverAd"), usd: Math.round(usd * 100) / 100, krw: Math.round(usd * COST.krwPerUsd) },
      perScore: aiScored ? { count: aiScored, usd: Math.round((usd / aiScored) * 1000) / 1000, krw: Math.round((usd / aiScored) * COST.krwPerUsd) } : null,
      limits: { naverSearchPerDay: DAILY_SEARCH_LIMIT },
      rates: COST,
    });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}
