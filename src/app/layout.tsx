import type { Metadata } from "next";
import { Space_Grotesk, Noto_Sans_KR } from "next/font/google";
import "./globals.css";
import Header from "@/components/Header";
import { Splash } from "@/components/blog-check/Splash";
import { AuthProvider } from "@/contexts/AuthContext";
import { IS_POSTFIT, POSTFIT_URL } from "@/lib/blog-check/site";

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const notoSansKr = Noto_Sans_KR({
  variable: "--font-noto",
  subsets: ["latin"],
  weight: ["400", "500", "700", "900"],
});

// 네이버 서치어드바이저가 postfit.kr 소유 확인용으로 준 값(공개되는 값이라 코드에 둔다)
const NAVER_VERIFY = "48bf998d1b9162e7afba56ba0bc1c45b59a0349c";

// 포스트핏(postfit.kr)으로 빌드하면 로그인·약관 화면에도 포스트핏 이름이 붙는다
export const metadata: Metadata = IS_POSTFIT
  ? {
      metadataBase: new URL(POSTFIT_URL),
      title: { default: "포스트핏", template: "%s | 포스트핏" },
      description: "네이버 블로그와 글을 발행 전후로 진단해 점수와 고칠 곳을 알려 줍니다",
      applicationName: "포스트핏",
      icons: {
        icon: [{ url: "/postfit/icon.svg", type: "image/svg+xml" }, { url: "/postfit/icon-32.png", sizes: "32x32", type: "image/png" }],
        apple: [{ url: "/postfit/apple-icon.png", sizes: "180x180" }],
      },
      manifest: "/postfit/manifest.json",
      // 구글 서치 콘솔 확인 값은 환경변수에 넣으면 태그가 붙는다
      verification: {
        ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } : {}),
        other: { "naver-site-verification": process.env.NEXT_PUBLIC_NAVER_SITE_VERIFICATION || NAVER_VERIFY },
      },
    }
  : { title: "Aitory - AI 업무 자동화 플랫폼", description: "AI가 당신의 업무를 대신합니다" };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ko"
      suppressHydrationWarning
      className={`${spaceGrotesk.variable} ${notoSansKr.variable} h-full antialiased`}
    >
      <head>
        {!IS_POSTFIT && <link rel="manifest" href="/manifest.json" />}
        <meta name="theme-color" content="#0a0e14" />
      </head>
      <body className="min-h-full flex flex-col">
        <AuthProvider>
          {IS_POSTFIT && <Splash />}
          <Header />
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
