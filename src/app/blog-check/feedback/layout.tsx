import type { Metadata } from "next";
import { pageMeta } from "@/lib/blog-check/seo";

export const metadata: Metadata = {
  ...pageMeta("의견 모음", "관리자 화면", "/feedback"),
  // 관리자만 보는 화면이라 검색 결과에는 내보내지 않는다
  robots: { index: false, follow: true },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
