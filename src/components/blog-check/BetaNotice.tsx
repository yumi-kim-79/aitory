"use client";

import { useEffect, useState } from "react";
import { BETA_PREMIUM_PER_MONTH, BENEFIT_MONTHS, BETA_APPLY_FROM, BETA_APPLY_TO, BETA_CAP, BETA_PLAN, BETA_TEST_FROM, BETA_TEST_TO, LAUNCH_DAY, mdLabel, type BetaStatus } from "@/lib/blog-check/beta";
import { PLANS } from "@/lib/blog-check/plans";

const KAKAO = process.env.NEXT_PUBLIC_BLOGCHECK_KAKAO_URL || "https://pf.kakao.com/_SqLmX/chat";
const yLabel = (d: string) => `${d.slice(0, 4)}년 ${mdLabel(d)}`;

/** 모집 상태를 서버에서 읽는다. 읽기 전에는 null. */
export function useBetaStatus(): BetaStatus | null {
  const [st, setSt] = useState<BetaStatus | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/blog-check/beta/open").then((r) => r.json()).then((j) => { if (alive && typeof j?.cap === "number") setSt(j); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  return st;
}

export const BETA_PERKS = [
  `유료 기능(${PLANS[BETA_PLAN].name} 요금제) ${BENEFIT_MONTHS}개월 이용권: 정식 오픈일인 ${mdLabel(LAUNCH_DAY)}부터 셉니다. 그 전에는 모든 기능이 무료입니다.`,
  ...(BETA_PREMIUM_PER_MONTH > 0 ? [`테스터에게만 울트라 요금제의 고급 글 만들기를 월 ${BETA_PREMIUM_PER_MONTH}건 따로 드립니다(테스트 기간과 이용권 기간 동안).`] : []),
  "이용권이 끝나면 자동으로 결제되지 않고 무료 요금제로 바뀝니다. 카드 등록도 없습니다.",
  "이용권으로 쌓은 블로그 자료와 점수는 그대로 남습니다.",
  "후기 글은 조건이 아닙니다. 써 보고 불편한 점만 알려 주시면 됩니다.",
];

/**
 * 베타 테스터 모집 안내(로그인 전 첫 화면, 요금제 화면, 베타 전용 안내 화면).
 * 남은 자리와 마감 여부는 명단 인원으로 자동으로 바뀐다. 정식 오픈 뒤에는 나오지 않는다.
 */
export function BetaNotice({ className = "", status }: { className?: string; status?: BetaStatus | null }) {
  const own = useBetaStatus();
  const st = status === undefined ? own : status;
  if (!st || st.launched) return null;
  const closed = st.phase === "full" || st.phase === "ended";
  const col = closed ? "#8a99ad" : "#fbbf24";
  return (
    <section id="beta-notice" aria-label="베타 테스터 모집" className={`rounded-2xl border px-5 py-4 ${className}`} style={{ borderColor: closed ? "rgba(138,153,173,0.24)" : "rgba(251,191,36,0.4)", background: closed ? "#131b28" : "rgba(251,191,36,0.07)" }}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h2 className="text-[15px] font-bold" style={{ color: col }}>{closed ? "베타 테스터 모집이 마감되었습니다" : `베타 테스터 ${BETA_CAP}명 모집`}</h2>
        {!closed && <span id="beta-left" className="rounded-full bg-[rgba(251,191,36,0.16)] px-2.5 py-0.5 text-xs font-bold text-[#fbbf24]">남은 자리 {st.left}명</span>}
        {st.phase === "before" && <span className="text-xs text-[#8a99ad]">신청은 {mdLabel(BETA_APPLY_FROM)}부터 받습니다</span>}
      </div>
      {closed ? (
        <p className="mt-2 text-sm leading-relaxed text-[#c8d3e0]">
          {st.phase === "full" ? `선착순 ${BETA_CAP}명이 모두 찼습니다.` : `신청 기간(${mdLabel(BETA_APPLY_TO)}까지)이 끝났습니다.`} {yLabel(LAUNCH_DAY)}에 결제가 가능한 정식 서비스로 바뀝니다.
          {st.openToAll && " 베타 테스터가 아니어도 지금 가입하면 바로 쓸 수 있습니다."}
        </p>
      ) : (
        <>
          <p className="mt-2 text-sm leading-relaxed text-[#c8d3e0]">
            신청 {mdLabel(BETA_APPLY_FROM)} ~ {mdLabel(BETA_APPLY_TO)} (선착순, {BETA_CAP}명이 차면 일찍 마감) · 테스트 {mdLabel(BETA_TEST_FROM)} ~ {mdLabel(BETA_TEST_TO)} · 정식 오픈 {mdLabel(LAUNCH_DAY)}
          </p>
          <ul className="mt-2.5 space-y-1 text-[13px] leading-relaxed text-[#c8d3e0]">
            {BETA_PERKS.map((t) => <li key={t} className="flex gap-2"><span aria-hidden className="text-[#fbbf24]">✓</span><span>{t}</span></li>)}
          </ul>
          <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-2">
            <a id="beta-apply" href={KAKAO} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center rounded-xl bg-[#fee500] px-5 text-[15px] font-bold text-[#191600]">카카오톡 채널로 신청하기</a>
            <span className="text-xs leading-relaxed text-[#8a99ad]">채팅창에 내 블로그 주소와 포스트핏에 가입한(가입할) 이메일을 보내 주세요.</span>
          </div>
        </>
      )}
    </section>
  );
}

/** 베타 테스터 본인에게 보여 주는 혜택 안내(요금제 화면). until은 이용권이 끝나는 날. */
export function BetaPerk({ until, className = "" }: { until: string; className?: string }) {
  return (
    <section id="beta-perk" aria-label="베타 테스터 혜택" className={`rounded-2xl border border-[rgba(251,191,36,0.4)] bg-[rgba(251,191,36,0.07)] px-5 py-4 ${className}`}>
      <h2 className="text-[15px] font-bold text-[#fbbf24]">베타 테스터 혜택</h2>
      <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-[#c8d3e0]">
        <li>· {mdLabel(LAUNCH_DAY)} 정식 오픈 전까지는 모든 기능을 무료로 씁니다(테스트 기간 {mdLabel(BETA_TEST_FROM)} ~ {mdLabel(BETA_TEST_TO)}).</li>
        <li>· 정식 오픈 뒤에는 <b className="text-[#eef4fb]">{PLANS[BETA_PLAN].name} 요금제의 유료 기능을 {yLabel(until)}까지</b> 결제 없이 씁니다({BENEFIT_MONTHS}개월 이용권).</li>
        {BETA_PREMIUM_PER_MONTH > 0 && <li>· 테스터에게만 울트라 요금제의 <b className="text-[#eef4fb]">고급 글 만들기를 월 {BETA_PREMIUM_PER_MONTH}건</b> 따로 드립니다. 지금부터 이용권이 끝나는 날까지 쓸 수 있고, 글쓰기 준비 화면 맨 아래에 있습니다.</li>}
        <li>· 이용권이 끝나면 자동으로 결제되지 않고 무료 요금제로 바뀝니다. 계속 쓰고 싶을 때만 이 화면에서 요금제를 고르면 됩니다.</li>
        <li>· 그동안 쌓인 블로그 자료와 점수는 지워지지 않습니다(무료 요금제에서는 일별 기록이 최근 30일까지 보입니다).</li>
        <li>· 불편한 점은 화면 오른쪽 아래 <b className="text-[#eef4fb]">의견 보내기</b>나 <a href={KAKAO} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#22d3ee] underline">카카오톡 채널</a>로 알려 주세요. 후기 글은 조건이 아닙니다.</li>
      </ul>
    </section>
  );
}
