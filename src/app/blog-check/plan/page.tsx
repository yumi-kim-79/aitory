"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { C, Card, useAccess, PageHead } from "@/components/blog-check/ui";
import { BillingPanel, PlanButton, useBilling } from "@/components/blog-check/Billing";
import { BetaNotice, BetaPerk } from "@/components/blog-check/BetaNotice";
import { LAUNCH_DAY, mdLabel } from "@/lib/blog-check/beta";
import { FEATURE_GROUPS, Plan, PLAN_ORDER, planLabel, PLANS, PREMIUM_COVERS, PREMIUM_REVISES, QUOTA, QUOTA_KINDS, TRIAL_DAYS } from "@/lib/blog-check/plans";

const COLOR: Record<Plan, string> = { free: C.dim, plus: C.cyan, pro: "#c4b5fd", ultra: "#fbbf24" };
const POINTS: Record<Plan, string[]> = {
  free: ["블로그 분석 하루 3회, 글 진단 규칙 점수 무제한", "AI 정밀 채점 하루 2회", "키워드·트렌드·글감·제목·경쟁 글 비교", "메이트 명단·메이트 준비도 점수", "발행 캘린더, 노출 확인, 검색 순위 추적", "일별 기록 최근 30일, 주간 리포트 메일"],
  plus: ["무료의 모든 기능", "AI 정밀 채점 하루 10회", "AI 수정 완성본 월 30건", "블로그 분석 하루 30회", "일별 기록·추이 최근 1년", "손볼 예전 글 전체 목록"],
  pro: ["플러스의 모든 기능", "AI 초안 쓰기 월 30건", "AI 이미지 만들기 월 25장", "AI 수정 완성본 월 60건", "AI 정밀 채점 하루 15회, 블로그 분석 하루 100회", "일별 기록 전체 기간", "기록 CSV 내려받기"],
  ultra: ["프로의 모든 기능", `고급 글 만들기 월 ${QUOTA.premium.limits.ultra}건: 메모 예시를 고르면 더 좋은 AI가 긴 글을 씁니다`, `글마다 주제에 맞는 표지 만들기 (다시 만들기 ${PREMIUM_COVERS - 1}번)`, `글마다 고쳐 달라고 하기 ${PREMIUM_REVISES}번`, "AI 이미지 월 50장, AI 초안 월 50건", "AI 수정 완성본 월 80건, AI 정밀 채점 하루 20회"],
};
/** 처음 유료로 넘어갈 때 권하는 요금제 */
const PICK: Plan = "plus";
const won = (n: number) => (n ? `${n.toLocaleString()}원` : "0원");
const cellColor = (v: string) => (v === "–" ? C.faint : "#eef4fb");

export default function PlanPage() {
  const { user } = useAuth();
  const acc = useAccess();
  const st = acc.access ? acc.plan : null;
  const kakao = process.env.NEXT_PUBLIC_BLOGCHECK_KAKAO_URL || "https://pf.kakao.com/_SqLmX/chat";
  const open = !st || st.source === "open" || !st.paidMode;
  const mine: Plan | null = st && st.paidMode && st.source !== "admin" ? st.plan : null;
  // 카드 정기결제(포트원 열쇠가 있을 때만). 유료 결제를 열기 전에는 관리자에게만 보여서 시험 결제를 해 볼 수 있다.
  const bill = useBilling(!!acc.access);
  const paidPlan: Plan | null = st?.source === "paid" ? st.plan : null;
  const payOn = bill.ready && !!st && (st.paidMode || acc.admin);
  // 카드 결제를 아직 열지 않은 동안(카드사 심사 중): 결제 없이 모든 기능을 무료로 쓴다고 맨 위에서 알린다
  const [pubPaid, setPubPaid] = useState<boolean | null>(null);
  useEffect(() => { fetch("/api/blog-check/plan/open").then((r) => r.json()).then((j) => setPubPaid(!!j.paidMode)).catch(() => {}); }, []);
  const preLaunch = st ? !st.paidMode : pubPaid === false;

  return (
    <div>
      <PageHead title="요금제" desc="분석과 추천은 기간 제한 없이 무료입니다. 돈을 받는 것은 AI가 글을 채점하고 쓰고 이미지를 만드는 기능과 오래된 기록 보관뿐입니다. 가입할 때 요금제를 고르지 않아도 됩니다." />

      {preLaunch && (
        <div id="plan-prelaunch" role="status" className="mt-5 rounded-2xl border border-[rgba(52,211,153,0.4)] bg-[rgba(52,211,153,0.08)] px-5 py-4">
          <p className="text-[15px] font-bold text-[#34d399]">지금은 모든 기능이 무료입니다</p>
          <p className="mt-1.5 text-sm leading-relaxed text-[#c8d3e0]">카드 결제는 준비 중이라 아직 결제를 받지 않습니다. {LAUNCH_DAY.slice(0, 4)}년 {mdLabel(LAUNCH_DAY)} 정식 오픈 때 결제가 열릴 예정입니다. 그때까지 아래 유료 기능도 그대로 무료로 쓸 수 있고, 카드 등록이나 신청은 필요 없습니다. 결제가 열리면 이 화면에서 먼저 알려 드리며, 동의 없이 결제되는 일은 없습니다.</p>
          {acc.admin && payOn && <p className="mt-1.5 text-xs text-[#8a99ad]">관리자 계정이라 아래에 시험용 결제 화면이 보입니다. 일반 회원에게는 보이지 않습니다.</p>}
        </div>
      )}

      {acc.beta ? <BetaPerk until={acc.beta.until} className="mt-5" /> : !acc.admin && <BetaNotice className="mt-5" />}

      {st && (
        <div id="plan-now" className="mt-5 rounded-2xl border border-[rgba(34,211,238,0.35)] bg-[rgba(34,211,238,0.08)] px-5 py-4 text-sm leading-relaxed text-[#c8d3e0]">
          <p>지금 내 요금제: <b className="text-[#eef4fb]">{planLabel(st)}</b>
            {st.source === "trial" && ` · ${st.trialEnd}까지 프로의 모든 기능을 쓸 수 있습니다. 끝나면 결제 없이 무료 요금제로 바뀌고, 그동안 쌓인 기록은 지워지지 않습니다.`}
            {st.source === "open" && " · 지금은 공개 기간이라 아래 유료 기능까지 모두 무료로 쓸 수 있습니다. 결제가 열리면 그날부터 14일 체험이 따로 주어집니다."}
            {st.source === "free" && st.trialUsed && " · 14일 체험이 끝났습니다. 분석과 추천은 계속 무료로 쓸 수 있습니다."}
            {(st.source === "paid" || st.source === "beta") && st.until && ` · ${st.until}까지`}
          </p>
          {acc.limits && acc.used && (
            <ul className="mt-3 grid gap-x-6 gap-y-2.5 text-xs text-[#8a99ad] sm:grid-cols-2 lg:grid-cols-4">
              {QUOTA_KINDS.filter((k) => !QUOTA[k].api && (acc.limits![k] ?? 0) > 0).map((k) => {
                const used = acc.used![k] ?? 0, max = acc.limits![k];
                return (
                  <li key={k}>
                    <span className="flex justify-between gap-2"><span>{QUOTA[k].label} ({QUOTA[k].period === "day" ? "오늘" : "이번 달"})</span><span className="tabular-nums"><b className="text-[#eef4fb]">{used}</b> / {max}</span></span>
                    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-[rgba(138,153,173,0.18)]"><span className="block h-full rounded-full" style={{ width: `${Math.min(100, (used / max) * 100)}%`, background: used >= max ? C.bad : C.cyan }} /></span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {payOn && <BillingPanel bill={bill} mine={paidPlan} until={st?.source === "paid" ? st.until : undefined} onChanged={() => window.location.reload()} />}

      <div className="mt-8 grid items-stretch gap-4 md:grid-cols-2 xl:grid-cols-4">
        {PLAN_ORDER.map((p) => (
          <section key={p} id={`plan-${p}`} className={`relative flex flex-col rounded-2xl border bg-[#131b28] p-5 sm:p-6 ${p === PICK ? "xl:-my-2 xl:py-8 shadow-lg" : ""}`} style={{ borderColor: mine === p || (!mine && p === PICK) ? COLOR[p] : "rgba(138,153,173,0.18)" }}>
            {p === PICK && mine !== p && <span className="absolute -top-3 left-5 rounded-full px-3 py-1 text-xs font-bold text-[#04141a]" style={{ background: COLOR[p] }}>추천</span>}
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold" style={{ color: COLOR[p] }}>{PLANS[p].name}</h2>
              {mine === p && <span className="rounded-md px-2 py-0.5 text-xs font-bold" style={{ color: COLOR[p], background: `${COLOR[p]}22` }}>{st?.source === "trial" ? "체험 중" : "사용 중"}</span>}
            </div>
            <p className="mt-2 text-3xl font-extrabold text-[#eef4fb]">{won(PLANS[p].price)}<span className="mt-0.5 block text-sm font-medium text-[#8a99ad]">{p === "free" ? "기간 제한 없음" : "월 · 부가세 포함"}</span></p>
            <p className="mt-1 text-[13px] text-[#8a99ad]">{PLANS[p].tagline}</p>
            <ul className="mt-4 flex-1 space-y-2 text-sm text-[#c8d3e0]">
              {POINTS[p].map((t, i) => <li key={t} className="flex gap-2"><span aria-hidden style={{ color: COLOR[p] }}>✓</span><span className={i === 0 && p !== "free" ? "font-semibold text-[#eef4fb]" : ""}>{t}</span></li>)}
            </ul>
            <div className="mt-5">
              {p === "free" ? (
                user ? <p className="text-xs text-[#56657a]">가입하면 바로 쓸 수 있습니다.</p> : <Link href="/auth/signin" className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-[rgba(138,153,173,0.28)] px-5 text-[15px] font-bold text-[#eef4fb] hover:border-[#22d3ee]">무료로 시작하기</Link>
              ) : payOn ? (
                <PlanButton plan={p} mine={paidPlan} bill={bill} color={COLOR[p]} />
              ) : open ? (
                <p className="rounded-xl bg-[#0f1620] px-3.5 py-2.5 text-xs leading-relaxed text-[#8a99ad]">{p === "ultra" ? "체험 기간에는 프로 한도까지 쓸 수 있습니다. 고급 글 만들기와 울트라 한도는 신청한 뒤 적용됩니다(공개 기간에는 고급 글을 월 1건 써 볼 수 있습니다)." : user ? "지금은 결제 없이 이 요금제의 기능을 모두 무료로 쓸 수 있습니다. 카드 결제는 준비 중입니다." : `가입하면 ${TRIAL_DAYS}일 동안 이 요금제의 기능을 모두 써 볼 수 있습니다. 카드는 필요 없습니다.`}</p>
              ) : mine === p && st?.source === "paid" ? (
                <p className="text-xs text-[#56657a]">{st.until}까지 사용 중입니다. 연장은 카카오톡 채널로 신청해 주세요.</p>
              ) : (
                <p className="rounded-xl bg-[#0f1620] px-3.5 py-2.5 text-xs leading-relaxed text-[#8a99ad]">카드 결제는 준비 중입니다. 열리면 이 자리에서 바로 시작할 수 있습니다. 궁금한 점은 <a href={kakao} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#22d3ee] underline">카카오톡 채널</a>로 물어봐 주세요.</p>
              )}
            </div>
          </section>
        ))}
      </div>

      <Card className="mt-6" title="처음에는 이렇게 시작합니다">
        <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-[#c8d3e0]">
          <li>가입할 때 요금제를 고르지 않습니다. 카드 등록도 없습니다.</li>
          <li>가입한 날부터 {TRIAL_DAYS}일 동안 프로의 모든 기능을 써 봅니다.</li>
          <li>{TRIAL_DAYS}일이 지나면 결제 없이 무료 요금제로 바뀝니다. 자동으로 결제되는 일은 없습니다.</li>
          <li>{bill.ready ? "더 쓰고 싶을 때만 플러스, 프로, 울트라 가운데 골라 카드를 등록합니다. 매달 같은 날 자동으로 결제되고, 이 화면에서 언제든지 해지할 수 있습니다. 해지해도 결제한 기간 끝까지 씁니다." : "카드 결제는 아직 준비 중입니다. 결제가 열리면 더 쓰고 싶을 때만 플러스, 프로, 울트라 가운데 골라 이 화면에서 시작할 수 있고, 그 전까지는 결제 없이 무료로 씁니다."}</li>
        </ol>
      </Card>

      <Card className="mt-6" title="기능별 비교">
        <div className="overflow-x-auto">
          <table id="plan-table" className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-[rgba(138,153,173,0.18)] text-left text-xs text-[#8a99ad]">
                <th className="py-2 font-medium">기능</th>
                {PLAN_ORDER.map((p) => <th key={p} className={`w-[15%] px-2 py-2 text-center text-sm font-bold ${p === PICK ? "rounded-t-lg bg-[rgba(34,211,238,0.04)]" : ""}`} style={{ color: COLOR[p] }}>{PLANS[p].name}<span className="block text-[11px] font-normal text-[#8a99ad]">{p === "free" ? "0원" : `월 ${won(PLANS[p].price)}`}</span></th>)}
              </tr>
            </thead>
            {FEATURE_GROUPS.map((g) => (
              <tbody key={g.title}>
                <tr><th colSpan={PLAN_ORDER.length + 1} scope="colgroup" className="pb-1 pt-5 text-left text-[13px] font-bold text-[#eef4fb]">{g.title}{g.desc && <span className="ml-2 text-xs font-normal text-[#8a99ad]">{g.desc}</span>}</th></tr>
                {g.rows.map((r) => (
                  <tr key={r.label} className="border-b border-[rgba(138,153,173,0.1)] transition-colors hover:bg-[rgba(138,153,173,0.05)]">
                    <th scope="row" className="py-2.5 pr-2 text-left font-normal text-[#c8d3e0]">{r.label}{r.note && <span className="block text-xs text-[#56657a]">{r.note}</span>}</th>
                    {PLAN_ORDER.map((p) => (
                      <td key={p} className={`px-2 py-2.5 text-center tabular-nums ${p === PICK ? "bg-[rgba(34,211,238,0.04)]" : ""}`} style={{ color: cellColor(r[p]), fontWeight: r[p] !== r.free && r[p] !== "–" ? 700 : 400 }}>
                        {r[p] === "포함" ? <span style={{ color: C.good }} aria-label="포함">✓</span> : r[p] === "–" ? <span aria-label="없음">–</span> : r[p]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
        <p className="mt-4 text-xs leading-relaxed text-[#56657a]">AI가 쓴 완성본과 초안은 서버에 저장하지 않습니다. 겪지 않은 경험은 AI가 지어내지 않고, 직접 채울 자리로 표시해 드립니다.</p>
      </Card>
    </div>
  );
}
