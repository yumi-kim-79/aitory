import type { Metadata } from "next";
import { pageMeta } from "@/lib/blog-check/seo";

export const metadata: Metadata = {
  ...pageMeta("메이트 준비도", "내 블로그를 이번 달 메이트 블로그들과 견줘 선정까지 남은 양을 보여 줍니다.", "/ready"),
  // 로그인해야 쓰는 화면이라 검색 결과에는 내보내지 않는다
  robots: { index: false, follow: true },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
