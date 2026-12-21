import type { Metadata } from "next";
import Shell from "@/components/blog-check/Shell";
import { IS_POSTFIT, POSTFIT_URL } from "@/lib/blog-check/site";
import { OG_IMAGE } from "@/lib/blog-check/seo";
import { PLANS } from "@/lib/blog-check/plans";

const DESC = "네이버 블로그와 글을 발행 전후로 진단해 점수와 고칠 곳을 알려 줍니다. 블로그 분석, 글 진단, 키워드 분석, 메이트 준비도까지 한곳에서 확인하세요.";
const TITLE = "포스트핏 - 네이버 블로그 진단";

export const metadata: Metadata = IS_POSTFIT
  ? {
      metadataBase: new URL(POSTFIT_URL),
      title: { absolute: TITLE, template: "%s | 포스트핏" },
      description: DESC,
      keywords: ["네이버 블로그 진단", "블로그 분석", "블로그 글 진단", "블로그 지수", "키워드 분석", "네이버 블로그 메이트", "AI 브리핑 인용"],
      alternates: { canonical: POSTFIT_URL },
      openGraph: { siteName: "포스트핏", title: TITLE, description: DESC, url: POSTFIT_URL, locale: "ko_KR", type: "website", images: [OG_IMAGE] },
      twitter: { card: "summary_large_image", title: TITLE, description: DESC, images: [OG_IMAGE.url] },
    }
  : { title: "네이버 블로그 진단 | Aitory", description: DESC };

// 검색 엔진에 알려 주는 서비스 정보. 가격은 요금제 정의(plans.ts)에서 그대로 가져온다.
const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebSite", "@id": `${POSTFIT_URL}/#site`, url: POSTFIT_URL, name: "포스트핏", inLanguage: "ko-KR", description: DESC },
    {
      "@type": "SoftwareApplication", name: "포스트핏", url: POSTFIT_URL, applicationCategory: "BusinessApplication", operatingSystem: "Web", inLanguage: "ko-KR", description: DESC,
      image: `${POSTFIT_URL}${OG_IMAGE.url}`,
      offers: (["free", "plus", "pro"] as const).map((p) => ({ "@type": "Offer", name: PLANS[p].name, price: PLANS[p].price, priceCurrency: "KRW" })),
    },
  ],
};
// 전에 로그인한 브라우저면 첫 화면에 소개 대신 뼈대 화면을 보여 주도록 표시해 둔다(Shell.tsx, globals.css 의 pf-wait-*)
const HINT = `try{if(localStorage.getItem("postfit-in"))document.documentElement.setAttribute("data-pf-in","1")}catch(e){}`;

export default function BlogCheckLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: HINT }} />
      {IS_POSTFIT && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }} />}
      <Shell>{children}</Shell>
    </>
  );
}
