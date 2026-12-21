import type { Metadata } from "next";
import { pageMeta } from "@/lib/blog-check/seo";

export const metadata: Metadata = {
  ...pageMeta("글쓰기 준비", "글을 쓰기 전에 글감, 제목, 상위 글의 분량을 확인합니다.", "/write"),
  // 로그인해야 쓰는 화면이라 검색 결과에는 내보내지 않는다
  robots: { index: false, follow: true },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
