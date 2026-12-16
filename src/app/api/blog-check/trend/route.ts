import { requireAccess, takeQuota } from "@/lib/blog-check/guard";
import { searchTrend } from "@/lib/blog-check/naver";

export const maxDuration = 30;

/** 검색어(최대 5개)의 네이버 검색 추이 */
export async function POST(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const { keywords, days } = (await request.json()) as { keywords: string[]; days?: number };
    const list = [...new Set((keywords || []).map((k) => k.trim()).filter(Boolean))].slice(0, 5);
    if (!list.length) return Response.json({ error: "검색어를 넣어 주세요." }, { status: 400 });
    const over = await takeQuota(auth, "trend");
    if (over) return over;
    return Response.json({ series: await searchTrend(list, [30, 90, 365].includes(days || 0) ? days : 90) });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 502 });
  }
}
