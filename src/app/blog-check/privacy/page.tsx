import type { Metadata } from "next";
import LegalDocView from "@/components/blog-check/LegalDoc";
import { PRIVACY } from "@/lib/blog-check/legal-docs";
import { pageMeta } from "@/lib/blog-check/seo";

export const metadata: Metadata = pageMeta("개인정보처리방침", "포스트핏이 모으는 개인정보와 쓰는 곳, 보관 기간, 처리를 맡기는 곳을 안내합니다.", "/privacy");

export default function Page() {
  return <LegalDocView doc={PRIVACY} />;
}
