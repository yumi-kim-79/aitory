import { collectAndSaveMates, kstMonth } from "@/lib/blog-check/mate-store";
import { MATE_TOPICS } from "@/lib/blog-check/mate-topics";

export const maxDuration = 60;

/**
 * 매일 0시 10분(한국 시간)에 메이트 공개 명단 25개 주제를 읽어 이번 달 명단으로 저장한다. 날마다 쌓여야 순위 등락과 달별 선정 이력이 우리 기록으로 남는다.
 * Vercel Cron이 부른다. CRON_SECRET 환경변수가 있으면 그 값으로, 없으면 Vercel Cron의 User-Agent로 확인한다.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const ok = secret
    ? request.headers.get("authorization") === `Bearer ${secret}`
    : (request.headers.get("user-agent") || "").includes("vercel-cron");
  if (!ok) return Response.json({ error: "권한이 없습니다." }, { status: 401 });
  try {
    const month = kstMonth();
    const rs = await collectAndSaveMates(month, [...MATE_TOPICS]);
    const done = rs.filter((r) => r.ok);
    return Response.json({ success: done.length > 0, month, topics: done.length, mates: done.reduce((n, r) => n + r.count, 0), failed: rs.filter((r) => !r.ok).map((r) => `${r.topic}: ${r.reason}`) });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "알 수 없는 오류";
    console.error("[cron/blog-check-mates] 에러:", msg);
    return Response.json({ error: msg }, { status: 500 });
  }
}
