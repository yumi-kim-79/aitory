import type { MetadataRoute } from "next";
import { IS_POSTFIT, POSTFIT_URL } from "@/lib/blog-check/site";
import { GUIDES } from "@/lib/blog-check/guide";

// 포스트핏에서 로그인 없이 읽을 수 있는 화면만 넣는다.
export default function sitemap(): MetadataRoute.Sitemap {
  if (!IS_POSTFIT) return [];
  const now = new Date();
  return [
    { url: `${POSTFIT_URL}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${POSTFIT_URL}/plan`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${POSTFIT_URL}/guide`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    ...["terms", "privacy", "refund"].map((p) => ({ url: `${POSTFIT_URL}/${p}`, lastModified: now, changeFrequency: "yearly" as const, priority: 0.3 })),
    ...GUIDES.map((g) => ({ url: `${POSTFIT_URL}/guide/${g.slug}`, lastModified: now, changeFrequency: "monthly" as const, priority: 0.7 })),
  ];
}
