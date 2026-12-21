"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { AccessContext, AccessInfo, useApi } from "@/components/blog-check/ui";
import { BcLink, useBcPathname } from "@/components/blog-check/site";
import { planLabel } from "@/lib/blog-check/plans";

const MENU = [
  { href: "/blog-check", label: "블로그 분석" },
  { href: "/blog-check/keyword", label: "키워드 분석" },
  { href: "/blog-check/trend", label: "트렌드 분석" },
  { href: "/blog-check/write", label: "글쓰기 준비" },
  { href: "/blog-check/draft", label: "글 진단" },
  { href: "/blog-check/posts", label: "내 글 관리" },
  { href: "/blog-check/mate", label: "메이트 분석" },
  { href: "/blog-check/ready", label: "메이트 준비도" },
  { href: "/blog-check/citation", label: "인용 추적" },
  { href: "/blog-check/report", label: "주간 리포트" },
  { href: "/blog-check/guide", label: "가이드" },
  { href: "/blog-check/plan", label: "요금제" },
];

/** 블로그 진단 화면의 틀(메뉴와 권한 확인). */
export default function Shell({ children }: { children: React.ReactNode }) {
  const pathname = useBcPathname();
  const { user, loading } = useAuth();
  const api = useApi();
  // 권한은 서버에 물어본다: 관리자이거나 베타 사용자 명단에 있는 계정만 쓸 수 있다
  const [acc, setAcc] = useState<AccessInfo | null>(null);
  // 서버가 주는 회원 정보에는 uid 대신 id가 오므로 이메일로 로그인 여부를 본다
  const uid = user?.email;
  useEffect(() => {
    if (!uid) return;
    let alive = true;
    api("/api/blog-check/me").then((r) => r.json()).then((j) => { if (alive) setAcc({ access: !!j.access, admin: !!j.admin, limits: j.limits ?? null, used: j.used ?? null, plan: j.plan ?? null }); }).catch(() => { if (alive) setAcc({ access: false, admin: false }); });
    return () => { alive = false; };
  }, [uid, api]);
  const kakao = process.env.NEXT_PUBLIC_BLOGCHECK_KAKAO_URL || "https://pf.kakao.com/_SqLmX/chat";

  // 가이드 글과 요금제 안내는 로그인 없이 누구나 읽는다
  const open = pathname.startsWith("/blog-check/guide") || pathname.startsWith("/blog-check/plan");
  const plan = acc?.access && !acc.admin ? acc.plan : null;
  let body: React.ReactNode = children;
  if (open) body = children;
  else if (loading) body = <p className="py-20 text-center text-sm text-[#8a99ad]">불러오는 중</p>;
  else if (!user) body = <p className="py-20 text-center text-[#8a99ad]">로그인이 필요합니다. <Link href="/auth/signin" className="text-[#22d3ee] underline">로그인</Link></p>;
  else if (!acc) body = <p className="py-20 text-center text-sm text-[#8a99ad]">불러오는 중</p>;
  else if (!acc.access) body = (
    <div className="mx-auto max-w-lg py-20 text-center">
      <p className="text-lg font-bold text-[#eef4fb]">지금은 베타 사용자만 쓸 수 있습니다</p>
      <p className="mt-3 text-sm leading-relaxed text-[#8a99ad]">카카오톡 채널로 베타 사용을 신청해 주세요. 신청할 때 <b className="text-[#eef4fb]">{user.email}</b> 이메일을 알려 주시면 이 계정으로 바로 쓸 수 있게 열어 드립니다.</p>
      {kakao && <a href={kakao} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex min-h-[44px] items-center rounded-xl bg-[#fee500] px-6 text-[15px] font-bold text-[#191600]">카카오톡 채널로 신청하기</a>}
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-20">
      <nav className="-mx-4 flex gap-1 overflow-x-auto border-b border-[rgba(138,153,173,0.14)] px-4" aria-label="블로그 진단 메뉴">
        {[...MENU, ...(acc?.admin ? [{ href: "/blog-check/beta", label: "베타 사용자" }] : [])].map((m) => {
          const on = m.href === "/blog-check" ? pathname === m.href : pathname === m.href || pathname.startsWith(m.href + "/");
          return (
            <BcLink key={m.href} href={m.href} aria-current={on ? "page" : undefined}
              className={`flex-none border-b-2 px-4 py-3.5 text-[15px] font-semibold transition-colors ${on ? "border-[#22d3ee] text-[#22d3ee]" : "border-transparent text-[#8a99ad] hover:text-[#eef4fb]"}`}>
              {m.label}
            </BcLink>
          );
        })}
      </nav>
      {plan && plan.source !== "open" && !pathname.startsWith("/blog-check/plan") && (
        <div id="plan-bar" className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl border border-[rgba(138,153,173,0.18)] bg-[#131b28] px-4 py-2.5 text-[13px] text-[#c8d3e0]">
          <span>
            <b className="text-[#eef4fb]">{planLabel(plan)}</b>
            {plan.source === "trial" && ` · ${plan.trialEnd}까지 모든 유료 기능을 쓸 수 있습니다. 끝나면 결제 없이 무료 요금제로 바뀝니다.`}
            {plan.source === "free" && (plan.trialUsed ? " · 14일 체험이 끝났습니다. 분석과 추천은 계속 무료입니다." : "")}
            {(plan.source === "paid" || plan.source === "beta") && plan.until && ` · ${plan.until}까지`}
          </span>
          <BcLink href="/blog-check/plan" className="font-semibold text-[#22d3ee] underline">{plan.source === "paid" ? "요금제 보기" : "요금제 비교"}</BcLink>
        </div>
      )}
      <AccessContext.Provider value={acc || { access: false, admin: false }}>{body}</AccessContext.Provider>
    </div>
  );
}
