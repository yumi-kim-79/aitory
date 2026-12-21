import type { NextConfig } from "next";

// 포스트핏(postfit.kr)은 같은 코드를 NEXT_PUBLIC_SITE=postfit 으로 빌드해 Firebase App Hosting 에 올린다.
const POSTFIT = process.env.NEXT_PUBLIC_SITE === "postfit";
const POSTFIT_URL = "https://postfit.kr";
// 이 주소로 들어온 /blog-check 는 포스트핏으로 넘긴다(즐겨찾기·메일·북마클릿의 옛 주소가 계속 통하게)
const AITORY_HOST = "aitory.vercel.app";
// postfit.kr 이 열린 것을 확인한 뒤 true 로 바꾼다. false 인 동안은 Aitory 의 /blog-check 가 그대로 열린다.
const SEND_AITORY_TO_POSTFIT = true;

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin-allow-popups",
          },
          {
            key: "Cross-Origin-Embedder-Policy",
            value: "unsafe-none",
          },
        ],
      },
    ];
  },
  async redirects() {
    if (POSTFIT) {
      // 포스트핏에서는 긴 주소(/blog-check/…)를 짧은 주소로 바꿔 준다
      return [
        { source: "/blog-check", destination: "/", permanent: true },
        { source: "/blog-check/:path*", destination: "/:path*", permanent: true },
        // /legal 은 Aitory 의 법률 문서 도구다. 포스트핏에서는 약관으로 보낸다.
        { source: "/legal", destination: "/terms", permanent: false },
        { source: "/legal/:path*", destination: "/terms", permanent: false },
      ];
    }
    if (!SEND_AITORY_TO_POSTFIT) return [];
    const has = [{ type: "host" as const, value: AITORY_HOST }];
    return [
      { source: "/blog-check", has, destination: POSTFIT_URL + "/", permanent: false },
      { source: "/blog-check/:path*", has, destination: POSTFIT_URL + "/:path*", permanent: false },
    ];
  },
  async rewrites() {
    if (!POSTFIT) return [];
    // 포스트핏에서는 블로그 진단 화면만 보여 준다. 로그인(/auth)·API 는 그대로 쓴다. 약관은 /terms, /privacy, /refund (blog-check 아래 화면).
    // beforeFiles 규칙은 맞는 것을 이어서 다 적용하므로, 이미 바꾼 주소(/blog-check…)는 둘째 규칙에서 빠지게 했다.
    return {
      beforeFiles: [
        // 브라우저가 기본으로 찾는 /favicon.ico 에도 포스트핏 로고를 준다
        { source: "/favicon.ico", destination: "/postfit/favicon.ico" },
        { source: "/", destination: "/blog-check" },
        { source: "/:path((?!api/|_next/|auth|blog-check|.*\\.[a-zA-Z0-9]+$).+)", destination: "/blog-check/:path" },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;
