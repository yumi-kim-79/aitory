import type { Metadata } from "next";
import { BcLink as Link } from "@/components/blog-check/site";
import { pageMeta } from "@/lib/blog-check/seo";
import { GUIDES } from "@/lib/blog-check/guide";

export const metadata: Metadata = pageMeta("블로그 진단 가이드", "블로그 진단 점수가 어떻게 계산되는지, 항목마다 무엇을 하면 만점인지 설명합니다.", "/guide");

export default function GuideIndex() {
  return (
    <div className="mx-auto max-w-3xl pt-8">
      <h1 className="text-3xl font-bold text-[#eef4fb]">블로그 진단 가이드</h1>
      <p className="mt-2 text-sm text-[#8a99ad]">점수가 어떻게 계산되는지, 항목마다 무엇을 하면 만점인지 숫자로 설명합니다. 로그인 없이 읽을 수 있습니다.</p>
      <ul className="mt-6 space-y-3">
        {GUIDES.map((g) => (
          <li key={g.slug}>
            <Link href={`/blog-check/guide/${g.slug}`} className="block rounded-2xl border border-[rgba(138,153,173,0.18)] bg-[#131b28] p-5 transition-colors hover:border-[#22d3ee]">
              <p className="text-lg font-bold text-[#eef4fb]">{g.title}</p>
              <p className="mt-1.5 text-sm leading-relaxed text-[#8a99ad]">{g.summary}</p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
