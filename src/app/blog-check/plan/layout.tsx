import type { Metadata } from "next";
import { pageMeta } from "@/lib/blog-check/seo";

export const metadata: Metadata = {
  ...pageMeta("요금제", "분석과 추천은 기간 제한 없이 무료입니다. AI 채점과 고쳐 쓰기를 넉넉하게 쓰는 플러스 9,900원, 프로 19,900원.", "/plan"),
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
