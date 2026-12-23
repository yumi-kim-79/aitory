"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { AccessContext, AccessInfo, Bar, btnCls, btnGhostCls, Gauge, Skeleton, useApi } from "@/components/blog-check/ui";
import { BcLink, useBcPathname } from "@/components/blog-check/site";
import { planLabel } from "@/lib/blog-check/plans";
import { bizLines, LEGAL_DOCS } from "@/lib/blog-check/legal-docs";
import { BetaNotice, useBetaStatus } from "@/components/blog-check/BetaNotice";
import Feedback from "@/components/blog-check/Feedback";
import { BETA_CAP, LAUNCH_DAY, mdLabel } from "@/lib/blog-check/beta";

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

const TOOLS: [string, string][] = [
  ["블로그 분석", "블로그 아이디만 넣으면 종합 등급, 최적화 지수, 메이트 적합도, 발행 현황을 보여 줍니다."],
  ["글 진단", "초안이나 올린 글을 채점해 깎인 문장과 고친 예시를 알려 줍니다."],
  ["키워드·트렌드 분석", "검색어의 검색량과 경쟁 글 수, 검색 추이를 확인합니다."],
  ["글쓰기 준비", "글감 추천, 제목 비교, 상위 글과의 분량 비교를 해 줍니다."],
  ["내 글 관리", "발행 캘린더, 검색 노출 확인, 손볼 예전 글 목록을 봅니다."],
  ["메이트 준비도", "선정된 블로그들과 견줘 무엇이 얼마나 남았는지 알려 줍니다."],
];
const INTRO = [
  { label: "올리기 전에", desc: "초안을 붙여 넣으면 점수와 깎인 문장, 고친 예시, 제목 대안을 알려 줍니다." },
  { label: "올린 뒤에", desc: "블로그 아이디만 넣으면 등급과 발행 현황, 글마다 고칠 곳, 검색 노출 여부를 보여 줍니다." },
  { label: "메이트까지", desc: "선정된 블로그들과 견줘 무엇이 얼마나 남았는지 숫자로 보여 줍니다." },
];

/** 로그인 전 첫 화면. 서버에서 그대로 그려져 검색 엔진도 읽는다. */
function Intro() {
  return (
    <div id="bc-intro" className="mx-auto max-w-5xl py-10 sm:py-14">
      <BetaNotice className="mb-10" />
      <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
        <div className="pf-rise">
          <p className="text-sm font-semibold text-[#22d3ee]">네이버 블로그 진단</p>
          <h1 className="mt-2 text-3xl font-bold leading-tight text-[#eef4fb] sm:text-[42px]">올리기 전에 점검하고,<br />올린 뒤에 확인하세요</h1>
          <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-[#8a99ad]">블로그와 글을 같은 기준으로 채점해 점수와 고칠 곳을 알려 줍니다. 분석과 추천은 기간 제한 없이 무료입니다.</p>
          <div className="mt-6 flex flex-wrap gap-2.5">
            <Link href="/auth/signin" className={btnCls}>로그인하고 시작하기</Link>
            <BcLink href="/blog-check/plan" className={`${btnGhostCls} !min-h-[44px]`}>요금제 보기</BcLink>
            <BcLink href="/blog-check/guide" className={`${btnGhostCls} !min-h-[44px]`}>점수 계산 방식 보기</BcLink>
          </div>
        </div>
        {/* 결과 화면이 어떻게 생겼는지 보여 주는 예시 그림. 실제 블로그의 점수가 아니다. */}
        <figure className="pf-rise-2 rounded-3xl border border-[rgba(138,153,173,0.2)] bg-[#131b28] p-6 shadow-xl" aria-label="글 진단 결과 예시">
          <figcaption className="flex items-center justify-between text-sm font-bold text-[#c8d3e0]">글 진단 결과<span className="rounded-md bg-[rgba(138,153,173,0.14)] px-2 py-0.5 text-[11px] font-medium text-[#8a99ad]">예시</span></figcaption>
          <div className="mx-auto mt-2 max-w-[240px]"><Gauge value={92} grade="A" /></div>
          <div className="mt-2">
            <Bar label="경험" got={27} max={30} />
            <Bar label="전문성" got={23} max={25} />
            <Bar label="제목" got={8} max={10} />
          </div>
          <p className="mt-3 rounded-xl bg-[#0f1620] px-3.5 py-2.5 text-[13px] leading-relaxed text-[#c8d3e0]"><b className="text-[#fbbf24]">먼저 고칠 곳</b> · 제목에 검색어를 앞쪽에 두고 28자 안으로 줄여 보세요.</p>
        </figure>
      </div>
      <ul className="pf-rise-3 mt-12 grid gap-4 sm:grid-cols-3">
        {INTRO.map((it) => (
          <li key={it.label} className="rounded-2xl border border-[rgba(138,153,173,0.18)] bg-[#131b28] p-5">
            <h2 className="text-[15px] font-bold text-[#eef4fb]">{it.label}</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#8a99ad]">{it.desc}</p>
          </li>
        ))}
      </ul>
      <h2 className="mt-12 text-xl font-bold text-[#eef4fb]">이런 것을 할 수 있습니다</h2>
      <ul className="mt-4 grid gap-x-8 gap-y-3 text-sm leading-relaxed text-[#8a99ad] sm:grid-cols-2">
        {TOOLS.map(([t, d]) => <li key={t} className="flex gap-2.5"><span className="mt-0.5 flex-none text-[#22d3ee]" aria-hidden>✓</span><span><b className="text-[#eef4fb]">{t}</b> · {d}</span></li>)}
      </ul>
      <p className="mt-8 text-xs leading-relaxed text-[#56657a]">포스트핏의 점수는 네이버 공식 점수가 아니라 공개된 자료를 포스트핏의 기준으로 계산한 참고 값입니다. 포스트핏은 네이버와 관계없는 독립 서비스입니다.</p>
    </div>
  );
}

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
    api("/api/blog-check/me").then((r) => r.json()).then((j) => { if (alive) setAcc({ access: !!j.access, admin: !!j.admin, limits: j.limits ?? null, used: j.used ?? null, plan: j.plan ?? null, beta: j.beta ?? null }); }).catch(() => { if (alive) setAcc({ access: false, admin: false }); });
    return () => { alive = false; };
  }, [uid, api]);
  // 다음에 왔을 때 첫 화면을 고르는 데 쓴다(layout.tsx 의 HINT)
  useEffect(() => {
    if (loading) return;
    try { if (uid) localStorage.setItem("postfit-in", "1"); else localStorage.removeItem("postfit-in"); } catch { /* 무시 */ }
  }, [loading, uid]);
  const kakao = process.env.NEXT_PUBLIC_BLOGCHECK_KAKAO_URL || "https://pf.kakao.com/_SqLmX/chat";

  // 가이드 글, 요금제 안내, 약관 문서는 로그인 없이 누구나 읽는다
  const open = ["guide", "plan", ...LEGAL_DOCS.map((d) => d.slug)].some((p) => pathname === `/blog-check/${p}` || pathname.startsWith(`/blog-check/${p}/`));
  const plan = acc?.access && !acc.admin ? acc.plan : null;
  const groups = acc?.admin ? GROUPS.map((g) => (g.label === "안내" ? { ...g, items: [...g.items, { href: "/blog-check/beta", label: "베타 사용자" }, { href: "/blog-check/feedback", label: "의견 모음" }] } : g)) : GROUPS;
  // 베타 테스터 모집 상태(남은 자리·마감). 아직 쓸 수 없는 계정의 안내 화면에 쓴다.
  const beta = useBetaStatus();
  const betaClosed = !!beta && (beta.phase === "full" || beta.phase === "ended");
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
  // 로그인 확인이 끝나기 전: 처음 온 사람(과 검색 엔진)에게는 소개를 바로 보여 주고, 전에 로그인한 브라우저에는 뼈대 화면을 보여 준다
  else if (loading) body = <><div className="pf-wait-intro"><Intro /></div><div className="pf-wait-skel"><Waiting /></div></>;
  else if (!user) body = <Intro />;
  else if (!acc) body = <Waiting />;
  else if (!acc.access) body = (
    <div className="mx-auto max-w-lg py-20 text-center">
      <p className="text-lg font-bold text-[#eef4fb]">{betaClosed ? "베타 테스터 모집이 마감되었습니다" : "지금은 베타 테스터만 쓸 수 있습니다"}</p>
      {betaClosed ? (
        <p className="mt-3 text-sm leading-relaxed text-[#8a99ad]">{beta?.phase === "full" ? `선착순 ${BETA_CAP}명이 모두 찼습니다.` : "신청 기간이 끝났습니다."} {mdLabel(LAUNCH_DAY)} 정식 오픈부터 가입한 누구나 쓸 수 있습니다. 이미 신청하셨다면 <b className="text-[#eef4fb]">{user.email}</b> 이메일을 카카오톡 채널로 알려 주세요.</p>
      ) : (
        <p className="mt-3 text-sm leading-relaxed text-[#8a99ad]">카카오톡 채널로 베타 테스터를 신청해 주세요. 블로그 주소와 함께 <b className="text-[#eef4fb]">{user.email}</b> 이메일을 알려 주시면 이 계정으로 바로 쓸 수 있게 열어 드립니다.{beta && beta.phase !== "before" && <> 선착순 {BETA_CAP}명 가운데 <b className="text-[#fbbf24]">남은 자리 {beta.left}명</b>입니다.</>}</p>
      )}
      {kakao && <a href={kakao} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex min-h-[44px] items-center rounded-xl bg-[#fee500] px-6 text-[15px] font-bold text-[#191600]">{betaClosed ? "카카오톡 채널로 문의하기" : "카카오톡 채널로 신청하기"}</a>}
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
          {plan && plan.source === "open" && (
            <BcLink id="plan-bar-open" href="/blog-check/plan" title="카드 결제는 준비 중입니다. 지금은 모든 기능을 무료로 쓸 수 있습니다."
              className="my-2 ml-auto flex flex-none items-center gap-1.5 self-center rounded-full border border-[rgba(52,211,153,0.4)] px-3 py-1.5 text-xs font-semibold text-[#34d399] transition-colors hover:border-[#34d399]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#34d399]" aria-hidden />
              {acc?.beta ? "베타 테스터 · 지금은 모두 무료" : "지금은 모두 무료"}
            </BcLink>
          )}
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
      {user && acc?.access && <Feedback />}
      <footer id="pf-footer" className="mt-16 border-t border-[rgba(138,153,173,0.14)] pt-6 text-xs leading-relaxed text-[#8a99ad]">
        <nav aria-label="약관과 안내" className="flex flex-wrap gap-x-5 gap-y-1.5">
          {LEGAL_DOCS.map((d) => <BcLink key={d.slug} href={`/blog-check/${d.slug}`} className={`hover:text-[#eef4fb] ${d.slug === "privacy" ? "font-bold text-[#c8d3e0]" : ""}`}>{d.title}</BcLink>)}
          <BcLink href="/blog-check/plan" className="hover:text-[#eef4fb]">요금제</BcLink>
          <BcLink href="/blog-check/guide" className="hover:text-[#eef4fb]">가이드</BcLink>
          {kakao && <a href={kakao} target="_blank" rel="noopener noreferrer" className="hover:text-[#eef4fb]">문의</a>}
        </nav>
        <p className="mt-3">{bizLines().join(" · ")}</p>
        <p className="mt-1">포스트핏의 점수는 네이버 공식 점수가 아닌 참고 값이며, 포스트핏은 네이버와 관계없는 독립 서비스입니다.</p>
      </footer>
    </div>
  );
}
