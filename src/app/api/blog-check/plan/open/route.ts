import { paidMode } from "@/lib/blog-check/plan";

export const dynamic = "force-dynamic";

/** 유료 결제를 열었는지. 로그인하지 않은 사람의 요금제 화면도 "지금은 무료" 안내를 정확히 보여 주려고 누구나 읽을 수 있게 둔다. */
export async function GET() {
  return Response.json({ paidMode: paidMode() });
}
