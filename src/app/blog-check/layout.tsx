import type { Metadata } from "next";
import Shell from "@/components/blog-check/Shell";
import { IS_POSTFIT, POSTFIT_URL } from "@/lib/blog-check/site";

const DESC = "네이버 블로그와 글을 발행 전후로 진단해 점수와 고칠 곳을 알려 줍니다";
const TITLE = "포스트핏 - 네이버 블로그 진단";

export const metadata: Metadata = IS_POSTFIT
  ? {
      metadataBase: new URL(POSTFIT_URL),
      title: TITLE,
      description: DESC,
      openGraph: { siteName: "포스트핏", title: TITLE, description: DESC, url: POSTFIT_URL, locale: "ko_KR", type: "website" },
    }
  : { title: "네이버 블로그 진단 | Aitory", description: DESC };

export default function BlogCheckLayout({ children }: { children: React.ReactNode }) {
  return <Shell>{children}</Shell>;
}
