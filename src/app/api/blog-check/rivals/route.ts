import { requireAccess, takeQuota } from "@/lib/blog-check/guard";
import { naverSearchReady } from "@/lib/blog-check/naver";
import { resolvePostUrl } from "@/lib/blog-check/naver-blog";
import { compareRivals } from "@/lib/blog-check/write-prep";

export const maxDuration = 60;

/** 검색어 상위 글과 내 초안(붙여넣기 또는 글 주소)의 글자 수·사진 수·소제목 수 비교. 결과는 저장하지 않는다. */
export async function POST(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const b = (await request.json()) as { keyword?: string; url?: string; title?: string; body?: string; photos?: number | string | null };
    const keyword = (b.keyword || "").trim().slice(0, 60);
    if (!keyword) return Response.json({ error: "검색어를 넣어 주세요." }, { status: 400 });
    if (!naverSearchReady()) return Response.json({ error: "네이버 검색 API 키가 설정되지 않았습니다." }, { status: 503 });
    let url = "";
    if (b.url?.trim()) {
      const at = await resolvePostUrl(b.url);
      if (!at) return Response.json({ error: "내 글 주소를 확인해 주세요. 예: https://blog.naver.com/아이디/글번호" }, { status: 400 });
      url = `https://blog.naver.com/${at.blogId}/${at.logNo}`;
    }
    const over = await takeQuota(auth, "keyword");
    if (over) return over;
    const photos = b.photos === "" || b.photos == null ? null : Math.max(0, Math.round(Number(b.photos)) || 0);
    return Response.json(await compareRivals(keyword, url ? { url } : b.body?.trim() ? { title: (b.title || "").slice(0, 100), body: b.body.slice(0, 60000), photos } : null));
  } catch (error) {
    console.error("[blog-check/rivals] 에러:", error instanceof Error ? error.message : error);
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}
