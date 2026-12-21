import { requireAccess, takeQuota } from "@/lib/blog-check/guard";
import { naverAdReady, naverSearchReady } from "@/lib/blog-check/naver";
import { fetchPostList } from "@/lib/blog-check/naver-blog";
import { storedPosts } from "@/lib/blog-check/my-posts";
import { getPrefs } from "@/lib/blog-check/prefs";
import { parseBlogId } from "@/lib/blog-check/rss";
import { seedWords, suggestIdeas } from "@/lib/blog-check/write-prep";

export const maxDuration = 60;

/**
 * 이번 주 쓸 만한 글감 5개. seeds 없이 부르면 내 블로그 태그·카테고리·제목에서 주제 낱말만 뽑아 돌려주고(API 호출 없음),
 * seeds를 주면 연관 검색어와 검색 흐름을 조회해 글감을 고른다. 결과는 저장하지 않는다.
 */
export async function POST(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const b = (await request.json()) as { blog?: string; seeds?: string[]; mode?: string };
    const blogId = parseBlogId(b.blog || (await getPrefs(auth)).blogId || "");
    let titles: string[] = [], tags: string[] = [], categories: string[] = [];
    if (blogId) {
      const stored = await storedPosts(blogId).catch(() => []);
      const recent = stored.sort((x, y) => (y.publishedAt || "").localeCompare(x.publishedAt || "")).slice(0, 200);
      titles = recent.map((p) => p.title).filter(Boolean);
      tags = recent.flatMap((p) => p.tags || []);
      categories = recent.map((p) => p.category).filter((c): c is string => !!c);
      if (titles.length < 10) titles = [...new Set([...titles, ...(await fetchPostList(blogId, 90, 3).catch(() => [])).map((p) => p.title)])];
    }
    const auto = seedWords(titles.slice(0, 60), tags, categories);
    if (!b.seeds?.length) return Response.json({ seeds: auto, titles: titles.length, ready: naverSearchReady() && naverAdReady() });
    if (!naverSearchReady()) return Response.json({ error: "네이버 검색 API 키가 설정되지 않았습니다." }, { status: 503 });
    const over = await takeQuota(auth, "keyword", 5);
    if (over) return over;
    return Response.json({ ...(await suggestIdeas(b.seeds.map(String), titles, b.mode === "gap" ? "gap" : "trend")), mode: b.mode === "gap" ? "gap" : "trend" });
  } catch (error) {
    console.error("[blog-check/ideas] 에러:", error instanceof Error ? error.message : error);
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}
