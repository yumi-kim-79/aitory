import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuideArticleView } from "@/components/blog-check/GuideArticle";
import { pageMeta } from "@/lib/blog-check/seo";
import { guideBySlug } from "@/lib/blog-check/guide";

const article = guideBySlug("optimize");
export const metadata: Metadata = pageMeta(article?.title || "가이드", article?.summary || "", "/guide/optimize");

export default function Page() {
  if (!article) notFound();
  return <GuideArticleView article={article} />;
}
