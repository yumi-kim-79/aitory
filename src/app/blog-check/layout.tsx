"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";

const MENU = [
  { href: "/blog-check", label: "블로그 분석" },
  { href: "/blog-check/keyword", label: "키워드 분석" },
  { href: "/blog-check/trend", label: "트렌드 분석" },
  { href: "/blog-check/mate", label: "메이트 분석" },
  { href: "/blog-check/draft", label: "글 진단" },
  { href: "/blog-check/citation", label: "인용 추적" },
];

export default function BlogCheckLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, loading } = useAuth();

  let body: React.ReactNode = children;
  if (loading) body = <p className="py-20 text-center text-sm text-[#8a99ad]">불러오는 중</p>;
  else if (!user) body = <p className="py-20 text-center text-[#8a99ad]">로그인이 필요합니다. <Link href="/auth/signin" className="text-[#22d3ee] underline">로그인</Link></p>;
  else if (user.role !== "admin") body = <p className="py-20 text-center text-[#8a99ad]">아직 준비 중인 도구입니다.</p>;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-20">
      <nav className="-mx-4 flex gap-1 overflow-x-auto border-b border-[rgba(138,153,173,0.14)] px-4" aria-label="블로그 진단 메뉴">
        {MENU.map((m) => {
          const on = m.href === "/blog-check" ? pathname === m.href : pathname.startsWith(m.href);
          return (
            <Link key={m.href} href={m.href} aria-current={on ? "page" : undefined}
              className={`flex-none border-b-2 px-4 py-3.5 text-[15px] font-semibold transition-colors ${on ? "border-[#22d3ee] text-[#22d3ee]" : "border-transparent text-[#8a99ad] hover:text-[#eef4fb]"}`}>
              {m.label}
            </Link>
          );
        })}
      </nav>
      {body}
    </div>
  );
}
