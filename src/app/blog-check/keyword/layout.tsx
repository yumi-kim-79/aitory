import type { Metadata } from "next";
import { pageMeta } from "@/lib/blog-check/seo";

export const metadata: Metadata = {
  ...pageMeta("키워드 분석", "검색어가 쓸 만한지 판정합니다. 최근 30일 경쟁 글 수, 월간 검색수, 24시간 뉴스를 함께 봅니다.", "/keyword"),
  // 로그인해야 쓰는 화면이라 검색 결과에는 내보내지 않는다
  robots: { index: false, follow: true },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
