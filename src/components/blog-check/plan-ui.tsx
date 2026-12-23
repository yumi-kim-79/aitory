"use client";

import { useState } from "react";
import { btnGhostCls, C, inputCls, useAccess, useApi } from "@/components/blog-check/ui";
import { BcLink } from "@/components/blog-check/site";
import { Plan, planAtLeast, PLANS, QuotaKind } from "@/lib/blog-check/plans";
import type { ImageSlot, WriteResult } from "@/lib/blog-check/ai-write";

const TAG: Record<Plan, string> = { free: C.dim, plus: C.cyan, pro: "#c4b5fd", ultra: "#fbbf24" };

/** 지금 요금제로 쓸 수 있는지. 관리자와 공개 기간에는 모두 열려 있다. */
export function usePlan() {
  const acc = useAccess();
  const p = acc.plan;
  const openAll = acc.admin || !p || p.source === "open";
  const can = (need: Plan) => openAll || planAtLeast(p!.plan, need);
  const left = (kind: QuotaKind): number | null => (acc.admin || !acc.limits ? null : Math.max(0, (acc.limits[kind] ?? 0) - (acc.used?.[kind] ?? 0)));
  /** 요금제와 상관없이 이 기능의 건수를 받았는지(예: 베타 테스터의 고급 글 만들기) */
  const has = (kind: QuotaKind) => openAll || (acc.limits?.[kind] ?? 0) > 0;
  return { state: p, openAll, can, has, left, paidMode: !!p?.paidMode };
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

/** 【AI 이미지: 장면】 한 곳. 장면 설명을 고쳐서 이미지를 만들고 내려받는다(프로). */
function AiSlot({ n, slot, title, placeholder }: { n: number; slot: ImageSlot; title: string; placeholder?: string }) {
  const api = useApi();
  const plan = usePlan();
  const [desc, setDesc] = useState(slot.text);
  const [src, setSrc] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const make = async () => {
    setBusy(true); setError("");
    try {
      const r = await api("/api/blog-check/image", { body: { desc, title, context: slot.context } });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "이미지를 만들지 못했습니다.");
      setSrc(`data:${j.image.mime};base64,${j.image.data}`);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const save = () => {
    const a = document.createElement("a");
    a.href = src;
    a.download = `${title.replace(/[\\/:*?"<>|]/g, " ").slice(0, 30)}-이미지${n}.${src.startsWith("data:image/png") ? "png" : "jpg"}`;
    a.click();
  };
  return (
    <li className="rounded-xl bg-[#0f1620] p-3">
      <p className="text-xs font-bold text-[#c4b5fd]">AI 이미지 {n}</p>
      <div className="mt-2 flex flex-col gap-2 md:flex-row">
        <input className={inputCls + " !text-[13px]"} value={desc} maxLength={300} onChange={(e) => setDesc(e.target.value)} placeholder={placeholder} aria-label={`AI 이미지 ${n} 장면 설명`} />
        {plan.can("pro") && <button type="button" className={btnGhostCls + " shrink-0"} disabled={busy || desc.trim().length < 5} onClick={make}>{busy ? "만드는 중 (10~30초)" : src ? "다시 만들기" : "이미지 만들기"}</button>}
      </div>
      {error && <p className="mt-2 text-[13px] text-[#fb7185]">{error}</p>}
      {src && (
        <div className="mt-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={desc} className="aspect-square w-full max-w-[320px] rounded-xl object-cover" />
          <button type="button" className={btnGhostCls + " mt-2"} onClick={save}>이미지 내려받기</button>
        </div>
      )}
    </li>
  );
}

/**
 * 초안 없이도 쓰는 AI 이미지 만들기(프로). 장면을 한 줄로 적으면 본문에 넣을 정사각형 이미지를 만든다.
 * 초안·완성본을 만들면 그 글의 【AI 이미지: …】 자리는 결과 아래에 따로 나온다.
 */
export function ImageMaker() {
  const plan = usePlan();
  const [topic, setTopic] = useState("");
  const left = plan.left("image");
  return (
    <div>
      <p className="text-[13px] leading-relaxed text-[#c8d3e0]">장면을 한 줄로 적으면 글 본문에 넣을 정사각형 이미지를 만들어 드립니다. 분위기나 상황을 보여 주는 사진에 쓰고, 앱 화면이나 실제 제품·장소 사진은 직접 캡처해 넣어 주세요. AI 초안이나 고급 글을 만들면 그 글에 맞는 이미지 자리가 결과 아래에 따로 나옵니다.</p>
      {!plan.can("pro") ? <div className="mt-3"><UpgradeHint need="pro" what="AI 이미지 만들기" /></div> : (
        <>
          {left != null && <p className="mt-2 px-1 text-xs text-[#8a99ad]">이번 달 남은 이미지 <b className="text-[#eef4fb]">{left}</b>장</p>}
          <input id="image-topic" className={inputCls + " mt-2 !text-[13px]"} value={topic} maxLength={80} onChange={(e) => setTopic(e.target.value)} placeholder="(선택) 글의 주제나 제목 예: 아이폰 배터리 교체 비용" aria-label="글의 주제나 제목 (선택)" />
          <ul className="mt-2"><AiSlot n={1} slot={{ kind: "ai", text: "" }} title={topic.trim() || "AI 이미지"} placeholder="만들 장면 예: 서비스센터 접수대에서 직원에게 휴대폰을 건네는 손" /></ul>
          <p className="mt-2 text-xs text-[#56657a]">만든 이미지는 서버에 저장하지 않으니 바로 내려받으세요. 글에는 AI로 만든 이미지라고 밝혀 주세요.</p>
        </>
      )}
    </div>
  );
}

/** 초안·완성본의 이미지 자리: AI로 만들 수 있는 장면과, 직접 캡처해 넣어야 하는 화면을 나눠 보여 준다. */
function ImageSlots({ slots, title }: { slots: ImageSlot[]; title: string }) {
  const plan = usePlan();
  const ai = slots.filter((s) => s.kind === "ai"), cap = slots.filter((s) => s.kind === "capture");
  if (!slots.length) return null;
  const left = plan.left("image");
  return (
    <div className="mt-4" id="write-images">
      {ai.length > 0 && (
        <div>
          <p className="text-xs font-bold text-[#eef4fb]">AI로 만들 수 있는 이미지 {ai.length}곳 <PlanTag need="pro" />{plan.can("pro") && left != null && <span className="ml-2 font-normal text-[#8a99ad]">이번 달 남은 {left}장</span>}</p>
          <p className="mt-1 text-xs leading-relaxed text-[#8a99ad]">본문의 【AI 이미지: …】 자리에 넣을 정사각형 이미지입니다. 장면 설명을 고친 뒤 만들 수 있고, 만든 이미지는 서버에 저장하지 않으니 바로 내려받으세요. 글에는 AI로 만든 이미지라고 밝혀 주세요.</p>
          {!plan.can("pro") && <div className="mt-2"><UpgradeHint need="pro" what="AI 이미지 만들기" /></div>}
          <ul className="mt-2 space-y-2">{ai.map((s, i) => <AiSlot key={`${i}-${s.text}`} n={i + 1} slot={s} title={title} />)}</ul>
        </div>
      )}
      {cap.length > 0 && (
        <div className={ai.length ? "mt-4" : ""}>
          <p className="text-xs font-bold text-[#eef4fb]">직접 캡처하거나 찍어 넣을 자리 {cap.length}곳</p>
          <p className="mt-1 text-xs leading-relaxed text-[#8a99ad]">실제 화면과 실물 사진은 AI가 만들지 않습니다. 본문의 【캡처: …】 자리에 아래 화면을 직접 넣어 주세요.</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-[13px] leading-relaxed text-[#c8d3e0]">{cap.map((s, i) => <li key={`${i}-${s.text}`}>{s.text}</li>)}</ol>
        </div>
      )}
    </div>
  );
}

/** AI가 쓴 완성본·초안을 보여 주고 복사·내려받기를 한다. */
export function WriteResultView({ r, kind }: { r: WriteResult; kind: "rewrite" | "compose" }) {
  const [copied, setCopied] = useState(false);
  const full = `${r.title}\n\n${r.body}\n`;
  const [copiedPlain, setCopiedPlain] = useState(false);
  // 블로그 편집기에 그대로 붙여도 기호가 남지 않게 소제목의 ##, 굵게 표시 **, 표의 구분 줄을 뺀다
  const plain = full.replace(/^#{1,6}\s+/gm, "").replace(/\*\*([^*\n]+)\*\*/g, "$1").replace(/^\|?\s*:?-{3,}[-:|\s]*$\n?/gm, "");
  const copyPlain = async () => { try { await navigator.clipboard.writeText(plain); setCopiedPlain(true); setTimeout(() => setCopiedPlain(false), 1500); } catch { /* 복사 권한이 없으면 내려받기를 쓴다 */ } };
  const copy = async () => { try { await navigator.clipboard.writeText(full); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* 복사 권한이 없으면 내려받기를 쓴다 */ } };
  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        {r.ruleBefore != null
          ? <span className="text-[#eef4fb]">규칙 점수 {r.ruleBefore}점 → <b style={{ color: r.ruleTotal >= r.ruleBefore ? C.good : C.warn }}>{r.ruleTotal}점</b></span>
          : <span className="text-[#eef4fb]">규칙 점수 <b className="text-[#22d3ee]">{r.ruleTotal}점</b></span>}
        <span className="text-xs text-[#8a99ad]">{r.chars.toLocaleString()}자 · 이미지 자리 {r.imgMarks}곳 · 채울 경험 {r.expMarks}곳</span>
      </div>
      <p className="mt-3 text-xs text-[#8a99ad]">제목</p>
      <p className="mt-1 rounded-xl bg-[#0f1620] px-3.5 py-2.5 text-[15px] font-bold text-[#eef4fb]">{r.title} <span className="text-xs font-normal text-[#8a99ad]">{[...r.title].length}자</span></p>
      <p className="mt-3 text-xs text-[#8a99ad]">본문</p>
      <textarea readOnly rows={18} className="mt-1 w-full rounded-xl border border-[rgba(138,153,173,0.24)] bg-[#0f1620] px-3.5 py-2.5 text-sm leading-relaxed text-[#eef4fb]" value={r.body} aria-label={kind === "rewrite" ? "수정 완성본 본문" : "초안 본문"} />
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={btnGhostCls} onClick={copy}>{copied ? "복사했습니다" : "제목과 본문 복사"}</button>
        <button type="button" className={btnGhostCls} onClick={copyPlain} title="소제목 앞의 ##, 굵게 표시 ** 를 빼고 복사합니다">{copiedPlain ? "복사했습니다" : "블로그 붙여넣기용 복사"}</button>
        <button type="button" className={btnGhostCls} onClick={() => download(`${r.title.replace(/[\\/:*?"<>|]/g, " ").slice(0, 40)}.txt`, full)}>텍스트 파일로 내려받기</button>
      </div>
      <ImageSlots slots={r.slots || []} title={r.title} />
      {r.expMarks > 0 && <p className="mt-3 rounded-xl bg-[rgba(251,191,36,0.1)] px-4 py-3 text-[13px] leading-relaxed text-[#fbbf24]">【경험: …】 표시가 {r.expMarks}곳 있습니다. 직접 겪은 일은 AI가 지어내지 않으므로, 질문에 맞춰 실제로 해 본 내용을 채운 뒤 발행하세요.</p>}
      {r.changes.length > 0 && (
        <div className="mt-3"><p className="text-xs font-bold text-[#eef4fb]">{kind === "rewrite" ? "바꾼 점" : "발행 전에 확인할 것"}</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-[13px] leading-relaxed text-[#c8d3e0]">{r.changes.map((c) => <li key={c}>{c}</li>)}</ul></div>
      )}
    </div>
  );
}
