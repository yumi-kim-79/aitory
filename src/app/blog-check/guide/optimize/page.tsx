import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuideArticleView } from "@/components/blog-check/GuideArticle";
import { guideBySlug } from "@/lib/blog-check/guide";

const article = guideBySlug("optimize");
export const metadata: Metadata = { title: article ? `${article.title} | Aitory 블로그 진단` : "가이드", description: article?.summary };

export default function Page() {
  if (!article) notFound();
  return <GuideArticleView article={article} />;
}
