"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { AccessContext, AccessInfo, btnCls, btnGhostCls, Skeleton, useApi } from "@/components/blog-check/ui";
import { BcLink, useBcPathname } from "@/components/blog-check/site";
import { planLabel } from "@/lib/blog-check/plans";

interface Item { href: string; label: string }
// 메뉴는 하는 일에 따라 다섯 묶음으로 나눈다. 위 줄에서 묶음을, 아래 줄에서 그 안의 화면을 고른다.
const GROUPS: { label: string; items: Item[] }[] = [
  { label: "블로그 진단", items: [{ href: "/blog-check", label: "블로그 분석" }, { href: "/blog-check/draft", label: "글 진단" }] },
  { label: "키워드", items: [{ href: "/blog-check/keyword", label: "키워드 분석" }, { href: "/blog-check/trend", label: "트렌드 분석" }] },
  { label: "글쓰기", items: [{ href: "/blog-check/write", label: "글쓰기 준비" }, { href: "/blog-check/posts", label: "내 글 관리" }, { href: "/blog-check/report", label: "주간 리포트" }] },
  { label: "메이트", items: [{ href: "/blog-check/mate", label: "메이트 분석" }, { href: "/blog-check/ready", label: "메이트 준비도" }, { href: "/blog-check/citation", label: "인용 추적" }] },
  { label: "안내", items: [{ href: "/blog-check/guide", label: "가이드" }, { href: "/blog-check/plan", label: "요금제" }] },
];
const isOn = (pathname: string, href: string) => (href === "/blog-check" ? pathname === href : pathname === href || pathname.startsWith(href + "/"));

const INTRO = [
  { label: "올리기 전에", desc: "초안을 붙여 넣으면 점수와 깎인 문장, 고친 예시, 제목 대안을 알려 줍니다." },
  { label: "올린 뒤에", desc: "블로그 아이디만 넣으면 등급과 발행 현황, 글마다 고칠 곳, 검색 노출 여부를 보여 줍니다." },
  { label: "메이트까지", desc: "선정된 블로그들과 견줘 무엇이 얼마나 남았는지 숫자로 보여 줍니다." },
];

function Waiting() {
  return (
    <div className="mt-8 space-y-4" role="status" aria-label="불러오는 중">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-16" />
      <div className="grid gap-4 sm:grid-cols-3"><Skeleton className="h-36" /><Skeleton className="h-36" /><Skeleton className="h-36" /></div>
    </div>
  );
}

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
  const groups = acc?.admin ? GROUPS.map((g) => (g.label === "안내" ? { ...g, items: [...g.items, { href: "/blog-check/beta", label: "베타 사용자" }] } : g)) : GROUPS;
  const cur = groups.find((g) => g.items.some((m) => isOn(pathname, m.href)));
  const planNote = !plan ? undefined
    : plan.source === "trial" ? `${plan.trialEnd}까지 모든 유료 기능을 쓸 수 있습니다. 끝나면 결제 없이 무료 요금제로 바뀝니다.`
    : plan.source === "free" ? (plan.trialUsed ? "14일 체험이 끝났습니다. 분석과 추천은 계속 무료입니다." : "분석과 추천은 계속 무료입니다.")
    : plan.until ? `${plan.until}까지` : undefined;
  // 체험 종료 안내는 닫으면 이 화면을 떠날 때까지 다시 띄우지 않는다
  const [trialNoteSeen, setTrialNoteSeen] = useState(false);
  const hideTrialNote = () => setTrialNoteSeen(true);
  let body: React.ReactNode = children;
  if (open) body = children;
  else if (loading) body = <Waiting />;
  else if (!user) body = (
    <div id="bc-intro" className="mx-auto max-w-4xl py-12 sm:py-16">
      <p className="text-sm font-semibold text-[#22d3ee]">네이버 블로그 진단</p>
      <h1 className="mt-2 text-3xl font-bold leading-tight text-[#eef4fb] sm:text-4xl">올리기 전에 점검하고,<br />올린 뒤에 확인하세요</h1>
      <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-[#8a99ad]">블로그와 글을 같은 기준으로 채점해 점수와 고칠 곳을 알려 줍니다. 분석과 추천은 기간 제한 없이 무료입니다.</p>
      <div className="mt-6 flex flex-wrap gap-2.5">
        <Link href="/auth/signin" className={btnCls}>로그인하고 시작하기</Link>
        <BcLink href="/blog-check/plan" className={`${btnGhostCls} !min-h-[44px]`}>요금제 보기</BcLink>
        <BcLink href="/blog-check/guide" className={`${btnGhostCls} !min-h-[44px]`}>점수 계산 방식 보기</BcLink>
      </div>
      <ul className="mt-10 grid gap-4 sm:grid-cols-3">
        {INTRO.map((it) => (
          <li key={it.label} className="rounded-2xl border border-[rgba(138,153,173,0.18)] bg-[#131b28] p-5">
            <p className="text-[15px] font-bold text-[#eef4fb]">{it.label}</p>
            <p className="mt-2 text-sm leading-relaxed text-[#8a99ad]">{it.desc}</p>
          </li>
        ))}
      </ul>
    </div>
  );
  else if (!acc) body = <Waiting />;
  else if (!acc.access) body = (
    <div className="mx-auto max-w-lg py-20 text-center">
      <p className="text-lg font-bold text-[#eef4fb]">지금은 베타 사용자만 쓸 수 있습니다</p>
      <p className="mt-3 text-sm leading-relaxed text-[#8a99ad]">카카오톡 채널로 베타 사용을 신청해 주세요. 신청할 때 <b className="text-[#eef4fb]">{user.email}</b> 이메일을 알려 주시면 이 계정으로 바로 쓸 수 있게 열어 드립니다.</p>
      {kakao && <a href={kakao} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex min-h-[44px] items-center rounded-xl bg-[#fee500] px-6 text-[15px] font-bold text-[#191600]">카카오톡 채널로 신청하기</a>}
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-20">
      <nav aria-label="포스트핏 메뉴">
        <div className="-mx-4 flex items-stretch gap-1 overflow-x-auto border-b border-[rgba(138,153,173,0.14)] px-4">
          {groups.map((g) => {
            const on = g === cur;
            return (
              <BcLink key={g.label} href={g.items[0].href}
                className={`flex flex-none items-center border-b-2 px-3.5 py-3.5 text-[15px] font-bold transition-colors sm:px-5 ${on ? "border-[#22d3ee] text-[#eef4fb]" : "border-transparent text-[#8a99ad] hover:text-[#eef4fb]"}`}>
                {g.label}
              </BcLink>
            );
          })}
          {plan && plan.source !== "open" && (
            <BcLink id="plan-bar" href="/blog-check/plan" title={planNote}
              className="my-2 ml-auto flex flex-none items-center gap-1.5 self-center rounded-full border border-[rgba(138,153,173,0.24)] px-3 py-1.5 text-xs font-semibold text-[#c8d3e0] transition-colors hover:border-[#22d3ee] hover:text-[#22d3ee]">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: plan.source === "free" ? "#8a99ad" : "#22d3ee" }} aria-hidden />
              {planLabel(plan)}
            </BcLink>
          )}
        </div>
        {cur && (
          <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pt-3">
            {cur.items.map((m) => {
              const on = isOn(pathname, m.href);
              return (
                <BcLink key={m.href} href={m.href} aria-current={on ? "page" : undefined}
                  className={`flex min-h-[38px] flex-none items-center rounded-full px-4 text-sm font-semibold transition-colors ${on ? "bg-[rgba(34,211,238,0.14)] text-[#22d3ee]" : "text-[#8a99ad] hover:bg-[#131b28] hover:text-[#eef4fb]"}`}>
                  {m.label}
                </BcLink>
              );
            })}
          </div>
        )}
      </nav>
      {plan && plan.source === "free" && plan.trialUsed && !pathname.startsWith("/blog-check/plan") && !trialNoteSeen && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl border border-[rgba(138,153,173,0.18)] bg-[#131b28] px-4 py-2.5 text-[13px] text-[#c8d3e0]">
          <span>{planNote}</span>
          <span className="flex items-center gap-4">
            <BcLink href="/blog-check/plan" className="font-semibold text-[#22d3ee] underline">요금제 비교</BcLink>
            <button type="button" className="text-[#8a99ad] hover:text-[#eef4fb]" onClick={hideTrialNote}>닫기</button>
          </span>
        </div>
      )}
      <AccessContext.Provider value={acc || { access: false, admin: false }}>{body}</AccessContext.Provider>
    </div>
  );
}
