import { requireAccess, takeQuota } from "@/lib/blog-check/guard";
import { naverSearch, naverSearchReady } from "@/lib/blog-check/naver";
import { parsePostUrl } from "@/lib/blog-check/naver-blog";

export const maxDuration = 60;

const MAX_POSTS = 8;
export type ExposureState = "found" | "missing" | "wait" | "error";
export interface Exposure { url: string; state: ExposureState; rank?: number; note?: string }

/**
 * 글 누락 확인: 글 제목 그대로 네이버 블로그 검색을 해서 그 글이 결과 100건 안에 있는지 본다.
 * 검색 API 결과는 실제 검색 화면과 순서가 다를 수 있어 "검색에 잡히는지"만 알려 준다.
 */
export async function POST(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const { posts } = (await request.json()) as { posts: { url: string; title: string; publishedAt?: string }[] };
    const list = (posts || []).filter((p) => p && typeof p.url === "string" && typeof p.title === "string" && p.title.trim() && parsePostUrl(p.url)).slice(0, MAX_POSTS);
    if (!list.length) return Response.json({ error: "확인할 글이 없습니다. 먼저 블로그를 분석해 주세요." }, { status: 400 });
    if (!naverSearchReady()) return Response.json({ error: "네이버 검색 API 키가 설정되지 않았습니다." }, { status: 503 });
    const over = await takeQuota(auth, "missing");
    if (over) return over;
    const results: Exposure[] = [];
    for (const p of list) {
      const { blogId, logNo } = parsePostUrl(p.url)!;
      try {
        const items = await naverSearch("blog", p.title.trim().slice(0, 80), "sim", 100);
        const id = blogId.toLowerCase();
        const at = items.findIndex((it) => { const l = (it.link || "").toLowerCase(); return l.includes(logNo) && l.includes(id); });
        if (at >= 0) results.push({ url: p.url, state: "found", rank: at + 1 });
        else {
          const ageH = p.publishedAt ? (Date.now() - new Date(p.publishedAt).getTime()) / 3600000 : NaN;
          // 발행한 지 이틀이 안 된 글은 아직 검색에 반영되지 않았을 수 있다
          results.push(ageH < 48 ? { url: p.url, state: "wait", note: "발행한 지 이틀이 안 되어 아직 반영 전일 수 있습니다." } : { url: p.url, state: "missing", note: "제목 그대로 검색한 결과 100건 안에 없습니다." });
        }
      } catch (e) {
        results.push({ url: p.url, state: "error", note: e instanceof Error ? e.message : String(e) });
      }
    }
    return Response.json({ results, checkedAt: new Date().toISOString() });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}
