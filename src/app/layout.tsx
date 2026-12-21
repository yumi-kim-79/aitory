import type { Metadata } from "next";
import { Space_Grotesk, Noto_Sans_KR } from "next/font/google";
import "./globals.css";
import Header from "@/components/Header";
import { AuthProvider } from "@/contexts/AuthContext";
import { IS_POSTFIT } from "@/lib/blog-check/site";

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

// 포스트핏(postfit.kr)으로 빌드하면 로그인·약관 화면에도 포스트핏 이름이 붙는다
export const metadata: Metadata = IS_POSTFIT
  ? { title: "포스트핏", description: "네이버 블로그와 글을 발행 전후로 진단해 점수와 고칠 곳을 알려 줍니다", applicationName: "포스트핏" }
  : { title: "Aitory - AI 업무 자동화 플랫폼", description: "AI가 당신의 업무를 대신합니다" };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ko"
      className={`${spaceGrotesk.variable} ${notoSansKr.variable} h-full antialiased`}
    >
      <head>
        {!IS_POSTFIT && <link rel="manifest" href="/manifest.json" />}
        <meta name="theme-color" content="#0a0e14" />
      </head>
      <body className="min-h-full flex flex-col">
        <AuthProvider>
          <Header />
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
