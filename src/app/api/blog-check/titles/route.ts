import { requireAccess, takeQuota } from "@/lib/blog-check/guard";
import { naverSearchReady } from "@/lib/blog-check/naver";
import { compareTitles, guessKeyword } from "@/lib/blog-check/write-prep";

export const maxDuration = 60;

/** 제목 후보 2~3개 비교. 결과는 저장하지 않는다. */
export async function POST(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const { titles } = (await request.json()) as { titles: { title: string; keyword?: string }[] };
    const list = (titles || []).filter((t) => t && typeof t.title === "string" && t.title.trim()).map((t) => ({ title: t.title.slice(0, 80), keyword: typeof t.keyword === "string" ? t.keyword.slice(0, 40) : "" })).slice(0, 3);
    if (list.length < 2) return Response.json({ error: "비교할 제목을 두 개 이상 넣어 주세요." }, { status: 400 });
    if (!naverSearchReady()) return Response.json({ error: "네이버 검색 API 키가 설정되지 않았습니다." }, { status: 503 });
    const over = await takeQuota(auth, "keyword", new Set(list.map((t) => t.keyword.trim() || guessKeyword(t.title))).size);
    if (over) return over;
    return Response.json(await compareTitles(list));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}
