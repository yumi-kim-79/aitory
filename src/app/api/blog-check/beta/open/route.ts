import { betaStatus } from "@/lib/blog-check/beta-store";
import { betaStatusOf } from "@/lib/blog-check/beta";

export const dynamic = "force-dynamic";

/** 베타 테스터 모집 상태(남은 자리, 마감 여부). 로그인 전 첫 화면과 요금제 화면이 읽으므로 누구나 볼 수 있다. 이름·이메일은 주지 않는다. */
export async function GET() {
  try { return Response.json(await betaStatus()); }
  catch { return Response.json({ ...betaStatusOf(0, false), unknown: true }); }
}
