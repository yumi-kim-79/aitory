import type { Metadata } from "next";
import LegalDocView from "@/components/blog-check/LegalDoc";
import { REFUND } from "@/lib/blog-check/legal-docs";
import { pageMeta } from "@/lib/blog-check/seo";

export const metadata: Metadata = pageMeta("환불 규정", "포스트핏 유료 요금제의 결제 취소와 환불 기준입니다.", "/refund");

export default function Page() {
  return <LegalDocView doc={REFUND} />;
}
