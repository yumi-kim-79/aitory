"use client";

import { useState } from "react";
import { btnGhostCls, C, useAccess } from "@/components/blog-check/ui";
import { BcLink } from "@/components/blog-check/site";
import { Plan, planAtLeast, PLANS, QuotaKind } from "@/lib/blog-check/plans";
import type { WriteResult } from "@/lib/blog-check/ai-write";

const TAG: Record<Plan, string> = { free: C.dim, plus: C.cyan, pro: "#c4b5fd" };

/** 지금 요금제로 쓸 수 있는지. 관리자와 공개 기간에는 모두 열려 있다. */
export function usePlan() {
  const acc = useAccess();
  const p = acc.plan;
  const openAll = acc.admin || !p || p.source === "open";
  const can = (need: Plan) => openAll || planAtLeast(p!.plan, need);
  const left = (kind: QuotaKind): number | null => (acc.admin || !acc.limits ? null : Math.max(0, (acc.limits[kind] ?? 0) - (acc.used?.[kind] ?? 0)));
  return { state: p, openAll, can, left, paidMode: !!p?.paidMode };
}

/** 기능 옆에 붙이는 요금제 표시. 예: <PlanTag need="plus" /> */
export function PlanTag({ need, className = "" }: { need: Plan; className?: string }) {
  if (need === "free") return null;
  return <span className={`inline-flex items-center rounded-md px-1.5 py-0.5 align-middle text-[11px] font-bold ${className}`} style={{ color: TAG[need], background: `${TAG[need]}22` }}>{PLANS[need].name}</span>;
}

/** 요금제가 모자랄 때 버튼 자리에 보여 주는 안내. */
export function UpgradeHint({ need, what }: { need: Plan; what: string }) {
  const { state } = usePlan();
  return (
    <div className="rounded-xl border border-[rgba(34,211,238,0.28)] bg-[rgba(34,211,238,0.06)] px-4 py-3 text-[13px] leading-relaxed text-[#c8d3e0]">
      <p><b className="text-[#eef4fb]">{what}</b>은 <PlanTag need={need} /> 요금제부터 쓸 수 있습니다.{state?.trialUsed ? " 14일 체험은 끝났습니다." : ""}</p>
      <BcLink href="/blog-check/plan" className="mt-2 inline-block font-semibold text-[#22d3ee] underline">요금제 보기</BcLink>
    </div>
  );
}

function download(name: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\uFEFF" + text], { type: "text/plain;charset=utf-8" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export const downloadText = download;

/** AI가 쓴 완성본·초안을 보여 주고 복사·내려받기를 한다. */
export function WriteResultView({ r, kind }: { r: WriteResult; kind: "rewrite" | "compose" }) {
  const [copied, setCopied] = useState(false);
  const full = `${r.title}\n\n${r.body}\n`;
  const copy = async () => { try { await navigator.clipboard.writeText(full); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* 복사 권한이 없으면 내려받기를 쓴다 */ } };
  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        {r.ruleBefore != null
          ? <span className="text-[#eef4fb]">규칙 점수 {r.ruleBefore}점 → <b style={{ color: r.ruleTotal >= r.ruleBefore ? C.good : C.warn }}>{r.ruleTotal}점</b></span>
          : <span className="text-[#eef4fb]">규칙 점수 <b className="text-[#22d3ee]">{r.ruleTotal}점</b></span>}
        <span className="text-xs text-[#8a99ad]">{r.chars.toLocaleString()}자 · 사진 자리 {r.imgMarks}곳 · 채울 경험 {r.expMarks}곳</span>
      </div>
      <p className="mt-3 text-xs text-[#8a99ad]">제목</p>
      <p className="mt-1 rounded-xl bg-[#0f1620] px-3.5 py-2.5 text-[15px] font-bold text-[#eef4fb]">{r.title} <span className="text-xs font-normal text-[#8a99ad]">{[...r.title].length}자</span></p>
      <p className="mt-3 text-xs text-[#8a99ad]">본문</p>
      <textarea readOnly rows={18} className="mt-1 w-full rounded-xl border border-[rgba(138,153,173,0.24)] bg-[#0f1620] px-3.5 py-2.5 text-sm leading-relaxed text-[#eef4fb]" value={r.body} aria-label={kind === "rewrite" ? "수정 완성본 본문" : "초안 본문"} />
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={btnGhostCls} onClick={copy}>{copied ? "복사했습니다" : "제목과 본문 복사"}</button>
        <button type="button" className={btnGhostCls} onClick={() => download(`${r.title.replace(/[\\/:*?"<>|]/g, " ").slice(0, 40)}.txt`, full)}>텍스트 파일로 내려받기</button>
      </div>
      {r.expMarks > 0 && <p className="mt-3 rounded-xl bg-[rgba(251,191,36,0.1)] px-4 py-3 text-[13px] leading-relaxed text-[#fbbf24]">【경험: …】 표시가 {r.expMarks}곳 있습니다. 직접 겪은 일은 AI가 지어내지 않으므로, 질문에 맞춰 실제로 해 본 내용을 채운 뒤 발행하세요.</p>}
      {r.changes.length > 0 && (
        <div className="mt-3"><p className="text-xs font-bold text-[#eef4fb]">{kind === "rewrite" ? "바꾼 점" : "발행 전에 확인할 것"}</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-[13px] leading-relaxed text-[#c8d3e0]">{r.changes.map((c) => <li key={c}>{c}</li>)}</ul></div>
      )}
    </div>
  );
}
