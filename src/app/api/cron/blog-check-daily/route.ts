import { allPrefs } from "@/lib/blog-check/prefs";
import { recordDailyStats } from "@/lib/blog-check/daily-auto";

export const maxDuration = 60;

/**
 * 매일 한국 시간 0시 10분(UTC 15:10)에 Vercel Cron이 부른다.
 * 내 블로그를 정해 둔 사람마다 전날의 확정 수치(방문자 수, 글 수, 이웃 수, 메이트는 인용수)를 일별 기록에 남긴다.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const ok = secret ? request.headers.get("authorization") === `Bearer ${secret}` : (request.headers.get("user-agent") || "").includes("vercel-cron");
  if (!ok) return Response.json({ error: "권한이 없습니다." }, { status: 401 });
  const started = Date.now();
  try {
    const prefs = await allPrefs();
    const result = await recordDailyStats(prefs, { deadline: started + 50000 });
    return Response.json({ success: true, users: prefs.length, ...result, ms: Date.now() - started });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "알 수 없는 오류";
    console.error("[cron/blog-check-daily] 에러:", msg);
    return Response.json({ error: msg }, { status: 500 });
  }
}
