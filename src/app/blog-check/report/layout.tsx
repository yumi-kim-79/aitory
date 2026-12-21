import type { Metadata } from "next";
import { pageMeta } from "@/lib/blog-check/seo";

export const metadata: Metadata = {
  ...pageMeta("주간 리포트", "한 주의 발행, 점수 변화, 검색 노출 결과와 다음 주 할 일을 묶어 드립니다.", "/report"),
  // 로그인해야 쓰는 화면이라 검색 결과에는 내보내지 않는다
  robots: { index: false, follow: true },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
