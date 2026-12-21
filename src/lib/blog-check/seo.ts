import type { Metadata } from "next";
import { IS_POSTFIT, POSTFIT_URL } from "./site";

export const OG_IMAGE = { url: "/postfit/og.png", width: 1200, height: 630, alt: "포스트핏 - 네이버 블로그 진단" };

/** 화면 하나의 제목·설명·대표 주소·공유 미리보기. path 는 포스트핏의 짧은 주소("/plan"). */
export function pageMeta(title: string, description: string, path: string): Metadata {
  if (!IS_POSTFIT) return { title: `${title} | Aitory`, description };
  const url = `${POSTFIT_URL}${path}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { siteName: "포스트핏", title: `${title} | 포스트핏`, description, url, locale: "ko_KR", type: "website", images: [OG_IMAGE] },
    twitter: { card: "summary_large_image", title: `${title} | 포스트핏`, description, images: [OG_IMAGE.url] },
  };
}
