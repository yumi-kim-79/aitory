import type { Metadata } from "next";
import { pageMeta } from "@/lib/blog-check/seo";

export const metadata: Metadata = {
  ...pageMeta("내 글 관리", "발행 캘린더, 검색 노출 확인, 손볼 예전 글을 한곳에서 봅니다.", "/posts"),
  // 로그인해야 쓰는 화면이라 검색 결과에는 내보내지 않는다
  robots: { index: false, follow: true },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
