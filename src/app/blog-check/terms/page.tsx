import type { Metadata } from "next";
import LegalDocView from "@/components/blog-check/LegalDoc";
import { TERMS } from "@/lib/blog-check/legal-docs";
import { pageMeta } from "@/lib/blog-check/seo";

export const metadata: Metadata = pageMeta("이용약관", "포스트핏 이용약관입니다. 무료 기능과 유료 기능, AI가 만든 결과의 책임, 서비스 변경과 해지 조건을 정합니다.", "/terms");

export default function Page() {
  return <LegalDocView doc={TERMS} />;
}
