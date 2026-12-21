import type { MetadataRoute } from "next";
import { IS_POSTFIT, POSTFIT_URL } from "@/lib/blog-check/site";

// 포스트핏: 누구나 보는 화면만 검색에 내보내고, 로그인·API·관리 화면은 막는다. Aitory 는 전과 같이 모두 연다.
export default function robots(): MetadataRoute.Robots {
  if (!IS_POSTFIT) return { rules: [{ userAgent: "*", allow: "/" }] };
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/auth/", "/beta"] }],
    sitemap: `${POSTFIT_URL}/sitemap.xml`,
    host: POSTFIT_URL,
  };
}
