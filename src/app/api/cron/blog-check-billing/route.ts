import { renewDue } from "@/lib/blog-check/billing";
import { payReady } from "@/lib/blog-check/portone";

export const maxDuration = 60;

/** 포스트핏 정기결제: 오늘이 결제일인 사람의 다음 달 요금을 결제한다. 매일 아침(한국 시간 9시 20분) Vercel Cron이 부른다. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const ok = secret ? request.headers.get("authorization") === `Bearer ${secret}` : (request.headers.get("user-agent") || "").includes("vercel-cron");
  if (!ok) return Response.json({ error: "권한이 없습니다." }, { status: 401 });
  if (!payReady()) return Response.json({ skipped: "결제 열쇠 없음" });
  try {
    return Response.json({ success: true, ...(await renewDue(Date.now() + 50000)) });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}
