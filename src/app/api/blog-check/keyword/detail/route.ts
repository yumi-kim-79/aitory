import { requireAccess, takeQuota } from "@/lib/blog-check/guard";
import { keywordDetail, naverSearchReady } from "@/lib/blog-check/naver";

export const maxDuration = 30;

/** 검색어 하나의 자세한 분석: 등급, 포화율, 성장률, PC·모바일 검색량, 월별 추이, 연관 검색어 */
export async function POST(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const { keyword } = (await request.json()) as { keyword?: string };
    const k = (keyword || "").trim();
    if (!k) return Response.json({ error: "검색어를 넣어 주세요." }, { status: 400 });
    if (!naverSearchReady()) return Response.json({ error: "네이버 검색 API 키가 설정되지 않았습니다." }, { status: 503 });
    const over = await takeQuota(auth, "keyword");
    if (over) return over;
    return Response.json(await keywordDetail(k));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 502 });
  }
}
