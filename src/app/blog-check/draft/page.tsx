"use client";

import KindSelect, { KindHint, useRememberedKind } from "@/components/blog-check/KindSelect";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bar, btnCls, btnGhostCls, Card, Empty, Gauge, GradeBadge, inputCls, Radar, useApi, C, PageHead, Preview, QuotaLeft } from "@/components/blog-check/ui";
import { AXES, PASS_LINE } from "@/lib/blog-check/rubric";
import type { Finding, RuleMetrics, ScoredItem, SectionSignal } from "@/lib/blog-check/rules";
import { PlanTag, UpgradeHint, usePlan, WriteResultView } from "@/components/blog-check/plan-ui";
import type { WriteResult } from "@/lib/blog-check/ai-write";
import PlatformSelect, { SeoCard, useRememberedPlatform } from "@/components/blog-check/PlatformSelect";
import type { PlatformKey } from "@/lib/blog-check/platforms";
import type { SeoCheck } from "@/lib/blog-check/seo-check";
import { rememberSource } from "@/components/blog-check/my-blog";
import { PasteButton, PostChips } from "@/components/blog-check/quick";

interface Result {
  id: string; stage: "pre" | "post"; title: string; keyword: string; total: number; grade: string; ai: boolean;
  axes: Record<string, number>; items: ScoredItem[]; findings: Finding[]; metrics: RuleMetrics; sections: SectionSignal[];
  fetchedBody?: string; platform?: PlatformKey; seo?: SeoCheck | null;
  titleAlternatives: string[]; missingAnswerItems: string[]; experienceQuestions: string[]; rank?: number | null; notes: string[];
}
interface Saved { id: string; stage: string; title: string; keyword: string; total: number; grade: string; axes: Record<string, number>; ai: boolean; rank: number | null; createdAt: string; perf: { comp?: string; cited?: string; bm?: string } }

interface Usage { days: { date: string; claudeCalls: number; inputTokens: number; outputTokens: number; naverSearch: number; naverAd: number; usd: number }[]; total: { claudeCalls: number; inputTokens: number; outputTokens: number; naverSearch: number; naverAd: number; usd: number; krw: number }; perScore: { count: number; usd: number; krw: number } | null; limits: { naverSearchPerDay: number }; rates: { inputPerMTok: number; outputPerMTok: number; krwPerUsd: number } }
const GRADE_ORDER = ["C", "C+", "B", "B+", "A"];

const STEPS: [string, string][] = [["rules", "규칙 검사"], ["answers", "대표 답 수집"], ["scoring", "AI 채점"], ["saving", "저장"]];
const axisLabel = (k: string) => AXES.find((a) => a.key === k)?.label || k;
const norm = (s: string) => s.replace(/\s/g, "");
const firstLine = (s: string) => (s.split("\n").map((l) => l.replace(/^#+\s*/, "").trim()).find((l) => l) || "").slice(0, 60);

export default function DraftPage() {
  const api = useApi();
  const [stage, setStage] = useState<"pre" | "post">("pre");
  const [title, setTitle] = useState("");
  const [keyword, setKeyword] = useState("");
  const [kind, setKind] = useState("사용법");
  useRememberedKind(kind, setKind);
  const [platform, setPlatform] = useState<PlatformKey>("naver");
  useRememberedPlatform(platform, setPlatform);
  const [url, setUrl] = useState("");
  const [photos, setPhotos] = useState("");
  const [body, setBody] = useState("");
  const [step, setStep] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [res, setRes] = useState<Result | null>(null);
  const [saved, setSaved] = useState<Saved[]>([]);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [fromBlog, setFromBlog] = useState(false);
  const plan = usePlan();
  const [rw, setRw] = useState<WriteResult | null>(null);
  const [rwBusy, setRwBusy] = useState(false);
  const [rwErr, setRwErr] = useState("");
  const autoRan = useRef(false);

  const loadSaved = useCallback(async () => {
    try { const r = await api("/api/blog-check/scores"); const j = await r.json(); if (j.items) setSaved(j.items); } catch { /* 기록 없이도 쓸 수 있다 */ }
    try { const r = await api("/api/blog-check/usage"); const j = await r.json(); if (j.total) setUsage(j); } catch { /* 사용량은 없어도 된다 */ }
  }, [api]);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("stage") === "post") setStage("post");
    if (q.get("title")) setTitle(q.get("title")!);
    if (q.get("url")) setUrl(q.get("url")!);
    loadSaved();
    // 블로그 분석 표에서 "진단"으로 넘어오면 그 글의 본문을 읽어 규칙 진단 결과를 바로 보여 준다.
    // AI 정밀 채점은 시간과 비용이 들어 버튼으로 따로 누르게 한다.
    if (q.get("auto") === "1" && q.get("url") && !autoRan.current) {
      autoRan.current = true;
      setFromBlog(true);
      run(false, { title: q.get("title") || "", url: q.get("url")! });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadSaved]);

  const run = async (useAi: boolean, over?: { title: string; url: string }) => {
    if (busy) return;
    // 글 주소로 진단할 때는 화면에 남아 있던 본문·사진 수를 쓰지 않고 그 글에서 새로 읽는다
    let t = over?.title ?? title;
    const u = over?.url ?? url, stg = over ? "post" : stage, b = over ? "" : body;
    const byUrl = stg === "post" && !!u.trim() && !b.trim();
    // 제목을 비워 두면 본문 첫 줄을 제목으로 본다(붙여넣기 한 번으로 채점할 수 있게)
    if (!byUrl && !t.trim() && b.trim()) { t = firstLine(b); if (t) setTitle(t); }
    if (over && !u.trim()) { setError("글 주소를 넣어 주세요. 예: blog.naver.com/아이디/글번호, 이름.tistory.com/123"); return; }
    if (!byUrl && (!t.trim() || !b.trim())) { setError(stage === "post" ? "글 주소를 넣거나 제목과 본문을 넣어 주세요." : "제목과 본문을 넣어 주세요."); return; }
    setBusy(true); setError(""); setStep("rules"); setRw(null); setRwErr("");
    try {
      const r = await api("/api/blog-check/draft", { body: { title: t, body: b, keyword, kind, platform, stage: stg, url: u, photosManual: over || photos === "" ? null : Number(photos), useAi, save: useAi } });
      if (!r.ok || !r.body) throw new Error((await r.json().catch(() => ({}))).error || "채점에 실패했습니다.");
      const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop() || "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const msg = JSON.parse(line);
          if (msg.step) setStep(msg.step);
          if (msg.error) throw new Error(msg.error);
          if (msg.done) {
            setRes(msg.done);
            if (msg.done.platform && msg.done.url) setPlatform(msg.done.platform);
            if (msg.done.url || u.trim()) rememberSource(api, { post: msg.done.url || u.trim() });
            if (msg.done.fetchedBody) { setBody(msg.done.fetchedBody); setStage("post"); if (msg.done.url) setUrl(msg.done.url); if (!t.trim()) setTitle(msg.done.title); if (over || photos === "") setPhotos(String(msg.done.metrics?.imgN ?? "")); }
            if (msg.done.id) loadSaved();
          }
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); setStep(""); }
  };

  // AI 수정 완성본: 지금 화면의 글(붙여넣은 본문 또는 주소에서 읽은 본문)을 고칠 점을 반영해 다시 쓴다
  const rewrite = async () => {
    if (rwBusy || !res) return;
    setRwBusy(true); setRwErr(""); setRw(null);
    try {
      const r = await api("/api/blog-check/rewrite", { body: { title: title || res.title, body, url, keyword, kind, fixes: res.findings.filter((f) => f.by === "ai").map((f) => f.reason) } });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "고쳐 쓰지 못했습니다.");
      setRw(j.result);
    } catch (e) { setRwErr(e instanceof Error ? e.message : String(e)); } finally { setRwBusy(false); }
  };

  const patch = async (id: string, perf: Saved["perf"]) => {
    setSaved((p) => p.map((s) => (s.id === id ? { ...s, perf } : s)));
    await api("/api/blog-check/scores", { method: "PATCH", body: { id, perf } }).catch(() => {});
  };

  // 같은 글의 발행 전 기록 (발행 후 결과와 비교)
  const pre = res?.stage === "post" ? saved.find((s) => s.stage === "pre" && (norm(s.title) === norm(res.title) || (!!res.keyword && s.keyword === res.keyword))) : null;
  // 블로그메이트 등급을 적어 둔 글: 우리 등급과 순서가 얼마나 맞는지
  const cmp = saved.filter((s) => s.perf.bm && s.ai).map((s) => ({ ...s, ours: GRADE_ORDER.indexOf(s.grade), bm: GRADE_ORDER.indexOf(s.perf.bm!) })).filter((s) => s.ours >= 0 && s.bm >= 0);
  let pairs = 0, agree = 0;
  for (let i = 0; i < cmp.length; i++) for (let j = i + 1; j < cmp.length; j++) {
    if (cmp[i].bm === cmp[j].bm) continue;
    pairs++;
    if (Math.sign(cmp[i].total - cmp[j].total) === Math.sign(cmp[i].bm - cmp[j].bm)) agree++;
  }
  const off = cmp.filter((s) => Math.abs(s.ours - s.bm) >= 2);
  const pass = res ? res.total >= PASS_LINE : false;
  const sorted = res ? [...res.findings].sort((a, b) => AXES.findIndex((x) => x.key === a.axis) - AXES.findIndex((x) => x.key === b.axis)) : [];

  return (
    <div>
      <PageHead title="글 진단" desc={<>발행 전 초안과 발행 후 글을 같은 기준으로 채점합니다. AI 정밀 채점 {PASS_LINE}점 이상이 발행 기준입니다.</>} />

      <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Card>
          <div className="mb-4 inline-flex overflow-hidden rounded-xl border border-[rgba(138,153,173,0.24)]">
            {(["pre", "post"] as const).map((s) => (
              <button key={s} type="button" aria-pressed={stage === s} onClick={() => setStage(s)} className={`min-h-[42px] px-5 text-sm font-semibold ${stage === s ? "bg-[#22d3ee] text-[#04141a]" : "text-[#8a99ad]"}`}>{s === "pre" ? "발행 전" : "발행 후"}</button>
            ))}
          </div>
          <form id="d-url-form" className="mb-4 rounded-xl bg-[#0f1620] p-3" onSubmit={(e) => { e.preventDefault(); setFromBlog(true); run(false, { title: "", url }); }}>
            <label htmlFor="d-url" className="block text-xs font-semibold text-[#eef4fb]">이미 올린 글은 주소만 넣으면 됩니다</label>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input id="d-url" className={inputCls} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="blog.naver.com/아이디/글번호 또는 이름.tistory.com/123" inputMode="url" aria-describedby="d-url-help" />
              <button id="d-url-run" className={`${btnCls} flex-none`} disabled={busy}>주소로 진단</button>
            </div>
            <div className="mt-2 space-y-2">
              <PasteButton label="복사한 주소 붙여넣고 바로 진단" disabled={busy} onPaste={(t) => { const u = t.trim().split(/\s+/)[0]; setUrl(u); setFromBlog(true); run(false, { title: "", url: u }); }} />
              <PostChips disabled={busy} onPick={(p) => { setUrl(p.url); setFromBlog(true); run(false, { title: p.title, url: p.url }); }} />
            </div>
            <p id="d-url-help" className="mt-2 text-xs text-[#56657a]">제목, 본문, 사진 수를 글에서 자동으로 읽어 규칙 진단 결과를 바로 보여 줍니다. 네이버 블로그(모바일 주소, naver.me 짧은 주소 포함)와 티스토리, 워드프레스 글 주소를 넣을 수 있습니다. 전체 공개 글만 읽을 수 있습니다.</p>
          </form>
          <div className="space-y-3">
            <div className="text-xs text-[#8a99ad]"><span className="flex flex-wrap items-center justify-between gap-2"><label htmlFor="d-body">본문 <span className="text-[#56657a]">원고를 통째로 붙여넣으면 됩니다</span></label><span className="flex items-center gap-2">{body && <span className="tabular-nums text-[#c8d3e0]">{body.replace(/\s/g, "").length.toLocaleString()}자 (공백 제외)</span>}<PasteButton label="복사한 원고 붙여넣기" onPaste={(t) => { setBody(t); if (!title.trim()) setTitle(firstLine(t)); }} /></span></span>
              <textarea id="d-body" rows={10} className={`${inputCls} mt-1`} value={body} onChange={(e) => setBody(e.target.value)} placeholder={stage === "post" ? "비워 두면 맨 위 글 주소에서 본문과 사진 수를 자동으로 읽어 옵니다." : "원고를 그대로 붙여넣으세요. 머리 메타, 기획 메모, 【이미지 N 붙여넣기】 같은 표시는 알아서 걸러 냅니다."} aria-label="본문" /></div>
            <label className="block text-xs text-[#8a99ad]">제목 <span className="text-[#56657a]">비워 두면 본문 첫 줄을 제목으로 봅니다</span><input id="d-title" className={`${inputCls} mt-1`} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
            <label className="block text-xs text-[#8a99ad]">글 종류
              <KindSelect id="d-kind" className="mt-1" value={kind} onChange={setKind} /></label>
            <p id="d-kind-hint" className="text-xs text-[#8a99ad]"><KindHint kind={kind} /></p>
            <details id="d-more" className="rounded-xl bg-[#0f1620] px-3 py-2.5">
              <summary className="cursor-pointer text-xs font-semibold text-[#c8d3e0]">선택 항목 열기 <span className="font-normal text-[#56657a]">목표 검색어, 올리는 곳{stage === "post" ? ", 사진 수" : ""} · 비워 둬도 됩니다</span></summary>
              <div className="mt-3 space-y-3">
                <label className="block text-xs text-[#8a99ad]">목표 검색어<input id="d-kw" className={`${inputCls} mt-1`} value={keyword} onChange={(e) => setKeyword(e.target.value)} /></label>
                <label className="block text-xs text-[#8a99ad]">글을 올리는 곳 (주소로 진단하면 자동으로 알아냅니다)
                  <PlatformSelect id="d-platform" className="mt-1" value={platform} onChange={setPlatform} /></label>
                {stage === "post" && (
                  <label className="block text-xs text-[#8a99ad]">실제 올린 사진 수 (글 주소로 읽으면 자동으로 채워집니다)<input id="d-photos" type="number" min={0} className={`${inputCls} mt-1`} value={photos} onChange={(e) => setPhotos(e.target.value)} /></label>
                )}
              </div>
            </details>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className={btnCls} disabled={busy} onClick={() => run(true)}>{stage === "pre" ? "발행 전 채점" : "발행 후 채점"}</button>
            <button type="button" className={btnGhostCls} disabled={busy} onClick={() => run(false)}>규칙만 빠르게</button>
          </div>
          <p className="mt-2 text-xs text-[#8a99ad]"><QuotaLeft kind="ai" /></p>
          {busy && (
            <div className="mt-3 flex flex-wrap gap-1.5" aria-live="polite">
              {STEPS.map(([k, l]) => <span key={k} className={`rounded-full px-3 py-1 text-xs ${step === k ? "bg-[#22d3ee] font-bold text-[#04141a]" : "bg-[#0f1620] text-[#8a99ad]"}`}>{l}</span>)}
            </div>
          )}
          {error && <p className="mt-3 rounded-xl bg-[rgba(251,113,133,0.12)] px-4 py-3 text-sm text-[#fb7185]">{error}</p>}
          <p className="mt-3 text-xs text-[#56657a]">채점은 10~30초 걸리고 결과는 기록에 저장됩니다. 규칙만 빠르게는 AI 없이 바로 나오며 저장하지 않습니다.</p>
        </Card>

        <div className="space-y-5">
          {fromBlog && (
            <div className="rounded-2xl border border-[rgba(34,211,238,0.35)] bg-[rgba(34,211,238,0.08)] px-5 py-4 text-sm text-[#c8d3e0]">
              <p><b className="text-[#eef4fb]">{!busy && !res ? "글을 읽지 못했습니다." : "글 주소에서 읽어 온 글입니다."}</b> {busy ? "본문을 읽어 진단하는 중입니다." : res ? (res.ai ? "AI 정밀 채점까지 마쳤습니다." : "본문을 읽어 규칙으로 진단한 결과입니다. AI 정밀 채점을 하면 문장마다 고친 예시와 제목 대안까지 나옵니다.") : "본문을 읽지 못했습니다. 주소를 확인하거나 왼쪽에 본문을 붙여넣고 채점해 주세요."}</p>
              {res && !res.ai && !busy && <button type="button" className={`${btnCls} mt-3`} onClick={() => run(true)}>AI 정밀 채점 (10~30초)</button>}
            </div>
          )}
          {!res && !fromBlog && (
            <Preview cols={2} title="채점하면 여기에 결과가 나옵니다" note="이미 올린 글은 주소만, 아직 안 올린 글은 제목과 본문을 붙여 넣으면 됩니다."
              items={[
                { label: "점수와 등급", desc: "100점 만점 점수와 발행 기준 통과 여부." },
                { label: "깎인 이유와 문장", desc: "어느 문장에서 왜 깎였는지 짚어 줍니다." },
                { label: "고친 예시", desc: "깎인 문장을 어떻게 바꾸면 되는지 보여 줍니다." },
                { label: "제목 대안", desc: "검색어를 살린 제목 후보를 제안합니다." },
              ]} />
          )}
          {res && (
            <>
              <Card>
                <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,240px)_minmax(0,1fr)]">
                  <Gauge value={res.total} grade={res.grade} note={res.ai ? undefined : "추정"} />
                  <div>
                    <h2 className="text-2xl font-bold text-[#eef4fb]">{!res.ai ? "규칙 점수 (추정)" : pass ? "발행해도 좋습니다" : "발행 보류"}</h2>
                    <p className="mt-1 text-sm text-[#8a99ad]">{!res.ai ? `셀 수 있는 항목만 본 점수입니다. 발행 기준(${PASS_LINE}점)은 문장까지 읽는 AI 정밀 채점으로 판단하며, AI 채점은 이 점수보다 낮게 나올 수 있습니다.` : pass ? `${PASS_LINE}점 기준을 넘었습니다.` : `${PASS_LINE}점까지 ${Math.round((PASS_LINE - res.total) * 10) / 10}점 남았습니다.`}</p>
                    {res.rank !== undefined && <p className="mt-2 text-sm text-[#eef4fb]">검색 순위: <b>{res.rank ? `${res.rank}위` : "100위 밖"}</b> <span className="text-[#8a99ad]">({res.keyword})</span></p>}
                    {pre && <p className="mt-2 text-sm text-[#eef4fb]">발행 전 {pre.total}점 → 발행 후 {res.total}점 <b style={{ color: res.total >= pre.total ? C.good : C.bad }}>({res.total >= pre.total ? "+" : ""}{Math.round((res.total - pre.total) * 10) / 10})</b></p>}
                    {res.notes.map((n) => <p key={n} className="mt-2 text-xs text-[#fbbf24]">{n}</p>)}
                  </div>
                </div>
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  <div>{AXES.map((a) => <Bar key={a.key} label={a.label} got={res.axes[a.key]} max={a.max} />)}</div>
                  <Radar labels={AXES.map((a) => a.label)} sets={[...(pre ? [{ v: AXES.map((a) => (pre.axes[a.key] || 0) / a.max), color: C.dim, dash: true }] : []), { v: AXES.map((a) => res.axes[a.key] / a.max), color: C.cyan }]} />
                </div>
              </Card>

              {res.seo && <SeoCard seo={res.seo} platform={res.platform} />}

              <Card title={`고칠 곳 ${sorted.length}건`}>
                {sorted.length === 0 && <p className="text-sm text-[#8a99ad]">깎인 곳이 없습니다.</p>}
                <ul className="divide-y divide-[rgba(138,153,173,0.14)]">
                  {sorted.map((f, i) => (
                    <li key={i} className="py-3 text-sm">
                      <span className="mr-2 rounded-full bg-[#0f1620] px-2.5 py-0.5 text-xs font-bold" style={{ color: f.by === "ai" ? C.cyan : C.dim }}>{axisLabel(f.axis)} · {f.by === "ai" ? "AI" : "규칙"}</span>
                      <span className="text-[#eef4fb]">{f.reason}</span>
                      {f.quote && <blockquote className="mt-2 rounded-r-lg border-l-4 border-[#fb7185] bg-[#0f1620] px-3 py-2 text-[#c8d3e0]">{f.quote}</blockquote>}
                      {f.fix && <p className="mt-1.5 rounded-r-lg border-l-4 border-[#34d399] bg-[#0f1620] px-3 py-2 text-[#c8d3e0]"><b className="text-[#34d399]">고친 예시</b> {f.fix}</p>}
                      {f.ask && <p className="mt-1.5 rounded-r-lg border-l-4 border-[#22d3ee] bg-[#0f1620] px-3 py-2 text-[#c8d3e0]"><b className="text-[#22d3ee]">넣을 경험 질문</b> {f.ask}</p>}
                    </li>
                  ))}
                </ul>
              </Card>

              <Card title={<>AI 수정 완성본 <PlanTag need="plus" /></>}>
                <p className="text-[13px] leading-relaxed text-[#c8d3e0]">위의 고칠 곳을 반영해 글 전체를 다시 써 드립니다. 내가 쓴 사실과 경험은 그대로 두고, 요약·소제목·문단·순서 표현·제목을 기준에 맞게 고칩니다. 겪지 않은 경험은 지어내지 않고 채울 자리로 표시합니다.</p>
                <div className="mt-3">
                  {plan.can("plus")
                    ? <button id="rewrite-run" type="button" className={btnCls} disabled={rwBusy || busy} onClick={rewrite}>{rwBusy ? "고쳐 쓰는 중 (30초~1분)" : rw ? "다시 만들기" : "수정 완성본 만들기"}</button>
                    : <UpgradeHint need="plus" what="AI 수정 완성본" />}
                </div>
                {rwErr && <p className="mt-3 rounded-xl bg-[rgba(251,113,133,0.12)] px-4 py-3 text-sm text-[#fb7185]">{rwErr}</p>}
                {rw && <WriteResultView r={rw} kind="rewrite" />}
              </Card>

              <div className="grid gap-5 md:grid-cols-2">
                <Card title="제목 대안">
                  {res.titleAlternatives.length ? <ol className="list-decimal space-y-1.5 pl-5 text-sm text-[#eef4fb]">{res.titleAlternatives.map((t) => <li key={t}>{t} <span className="text-xs text-[#8a99ad]">{[...t].length}자</span></li>)}</ol> : <p className="text-sm text-[#8a99ad]">AI 채점을 하면 20자 이내 제목 3개를 제안합니다.</p>}
                </Card>
                <Card title="빠진 대표 답 항목">
                  {!res.keyword ? <p className="text-sm text-[#8a99ad]">목표 검색어를 넣으면 확인합니다.</p> : res.missingAnswerItems.length ? <ul className="list-disc space-y-1 pl-5 text-sm text-[#eef4fb]">{res.missingAnswerItems.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="text-sm text-[#8a99ad]">{res.ai ? "빠진 항목이 없습니다." : "AI 채점에서 확인합니다."}</p>}
                </Card>
              </div>

              {res.experienceQuestions.length > 0 && (
                <Card title="경험을 더 넣으려면 답해 볼 질문">
                  <ul className="list-disc space-y-1 pl-5 text-sm text-[#eef4fb]">{res.experienceQuestions.map((q) => <li key={q}>{q}</li>)}</ul>
                  <p className="mt-2 text-xs text-[#56657a]">겪지 않은 일은 쓰지 마세요. 실제로 해 본 것만 답으로 넣습니다.</p>
                </Card>
              )}

              <div className="grid gap-5 md:grid-cols-2">
                <Card title={stage === "post" ? "발행 후 확인 목록" : "발행 전 확인 목록"}>
                  <ul className="divide-y divide-[rgba(138,153,173,0.14)] text-sm">
                    {([["남은 【경험 초안】·【초안】 표시", res.metrics.expMarks], ["비어 있는 이미지·캡처 자리", res.metrics.imgMarks], ["사진·캡처 수 (기준 10 안팎)", res.metrics.imgN], ["본문 글자 수", res.metrics.chars.toLocaleString()], [`소제목 수 (기준 4~6)${res.metrics.headGuess ? " · 추정" : ""}`, res.metrics.heads], ["3줄 넘는 문단", res.metrics.longParas], ["과장 표현", res.metrics.hype]] as [string, string | number][]).map(([k, v]) => (
                      <li key={k} className="flex justify-between gap-3 py-2"><span className="text-[#8a99ad]">{k}</span><b className="text-[#eef4fb]">{v}</b></li>
                    ))}
                  </ul>
                </Card>
                <Card title="소제목별 신호">
                  <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-[#8a99ad]"><th className="py-1.5 font-medium">소제목</th><th className="px-2 font-medium">1인칭</th><th className="px-2 font-medium">순서</th><th className="px-2 font-medium">사실</th></tr></thead>
                    <tbody>{res.sections.map((s) => (
                      <tr key={s.head} className="border-t border-[rgba(138,153,173,0.1)]"><td className="min-w-[9em] py-1.5 text-[#eef4fb]">{s.head}</td>
                        {([[s.fpN, 2], [s.ord, 2], [s.facts, 1]] as [number, number][]).map(([n, need], i) => <td key={i} className="px-2 text-center font-bold" style={{ color: s.meta ? C.faint : n >= need ? C.good : C.bad }}>{n}</td>)}</tr>
                    ))}</tbody></table></div>
                </Card>
              </div>

              <Card title="세부 배점">
                {res.items.map((it) => <Bar key={it.id} label={axisLabel(it.axis)} got={it.got == null ? null : Math.round(it.got * 10) / 10} max={Math.round(it.max * 10) / 10} right={<span className="text-xs font-normal text-[#8a99ad]">{it.label} · <b className="text-[#eef4fb]">{it.got == null ? "AI 필요" : `${Math.round(it.got * 10) / 10}/${Math.round(it.max * 10) / 10}`}</b></span>} />)}
              </Card>
            </>
          )}
        </div>
      </div>

      <div className="mt-8">
        <Card title="채점 기록">
          {saved.length === 0 ? <Empty>아직 저장된 채점이 없습니다.</Empty> : (
            <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-sm">
              <thead><tr className="border-b border-[rgba(138,153,173,0.18)] text-left text-xs text-[#8a99ad]"><th className="py-2 font-medium">날짜</th><th className="px-2 font-medium">단계</th><th className="px-2 font-medium">제목</th><th className="px-2 font-medium">점수</th><th className="px-2 font-medium">순위</th><th className="px-2 font-medium">경쟁력지수</th><th className="px-2 font-medium">AI 브리핑 인용</th><th className="px-2 font-medium">블로그메이트 등급</th></tr></thead>
              <tbody>{saved.map((s) => (
                <tr key={s.id} className="border-b border-[rgba(138,153,173,0.1)]">
                  <td className="whitespace-nowrap py-2 text-[#8a99ad]">{new Date(s.createdAt).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" })}</td>
                  <td className="px-2 text-[#8a99ad]">{s.stage === "post" ? "발행 후" : "발행 전"}</td>
                  <td className="px-2 text-[#eef4fb]">{s.title}{s.keyword && <span className="ml-2 text-xs text-[#56657a]">{s.keyword}</span>}</td>
                  <td className="px-2"><GradeBadge grade={s.grade} score={s.total} /></td>
                  <td className="px-2 text-[#8a99ad]">{s.stage === "post" ? (s.rank ? `${s.rank}위` : "–") : ""}</td>
                  <td className="px-2">{s.stage === "post" && <input aria-label="경쟁력지수" type="number" defaultValue={s.perf.comp || ""} onBlur={(e) => e.target.value !== (s.perf.comp || "") && patch(s.id, { ...s.perf, comp: e.target.value })} className={`${inputCls} !w-20 !py-1.5`} />}</td>
                  <td className="px-2">{s.stage === "post" && <select aria-label="AI 브리핑 인용" value={s.perf.cited || ""} onChange={(e) => patch(s.id, { ...s.perf, cited: e.target.value })} className={`${inputCls} !w-28 !py-1.5`}><option value="">–</option>{["출처 목록", "이미지 묶음", "없음"].map((v) => <option key={v}>{v}</option>)}</select>}</td>
                  <td className="px-2"><select aria-label="블로그메이트 등급" value={s.perf.bm || ""} onChange={(e) => patch(s.id, { ...s.perf, bm: e.target.value })} className={`${inputCls} !w-20 !py-1.5`}><option value="">–</option>{["A", "B+", "B", "C+", "C"].map((v) => <option key={v}>{v}</option>)}</select></td>
                </tr>
              ))}</tbody></table></div>
          )}
        </Card>
      </div>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
        {cmp.length > 0 && <Card title="블로그메이트 등급과 대조" right={<span className="text-xs text-[#8a99ad]">{cmp.length} / 30편</span>}>
          {cmp.length === 0 ? <Empty>채점 기록 표에서 블로그메이트 등급을 넣으면, 우리 점수와 순서가 얼마나 맞는지 여기에 나옵니다. 30편이 모이면 배점을 고칩니다.</Empty> : (
            <>
              <div className="grid grid-cols-3 gap-3 text-center">
                {([["대조한 글", `${cmp.length}편`], ["등급이 같은 글", `${cmp.filter((x) => x.ours === x.bm).length}편`], ["순서 일치율", pairs ? `${Math.round((agree / pairs) * 100)}%` : "–"]] as [string, string][]).map(([k, v]) => <div key={k} className="rounded-xl bg-[#0f1620] px-3 py-3"><p className="text-xs text-[#8a99ad]">{k}</p><p className="mt-1 text-xl font-bold text-[#eef4fb]">{v}</p></div>)}
              </div>
              <p className="mt-3 text-xs text-[#56657a]">순서 일치율은 블로그메이트 등급이 서로 다른 두 글을 골랐을 때, 우리 점수도 같은 쪽이 높은 비율입니다.</p>
              {off.length > 0 && <><p className="mt-3 text-sm font-bold text-[#eef4fb]">두 등급 이상 어긋난 글</p>
                <ul className="mt-1 space-y-1.5 text-sm">{off.map((x) => <li key={x.id} className="flex justify-between gap-3"><span className="text-[#c8d3e0]">{x.title}</span><span className="flex-none text-[#8a99ad]">우리 <b className="text-[#eef4fb]">{x.grade}</b> · 블로그메이트 <b className="text-[#eef4fb]">{x.perf.bm}</b></span></li>)}</ul></>}
            </>
          )}
        </Card>}
        {usage && <Card title="사용량과 비용 (최근 30일)">
          {usage.days.length === 0 ? <Empty>AI 채점이나 키워드 조회를 하면 사용량이 여기에 쌓입니다.</Empty> : (
            <>
              <div className="grid grid-cols-2 gap-3 text-center sm:grid-cols-4">
                {([["AI 채점 1회당", usage.perScore ? `약 ${usage.perScore.krw.toLocaleString()}원` : "–"], ["Claude 비용 합계", `약 ${usage.total.krw.toLocaleString()}원`], ["Claude 호출", `${usage.total.claudeCalls}회`], ["네이버 검색 호출", `${usage.total.naverSearch}회`]] as [string, string][]).map(([k, v]) => <div key={k} className="rounded-xl bg-[#0f1620] px-3 py-3"><p className="text-xs text-[#8a99ad]">{k}</p><p className="mt-1 text-lg font-bold text-[#eef4fb]">{v}</p></div>)}
              </div>
              <div className="mt-3 overflow-x-auto"><table className="w-full text-sm">
                <thead><tr className="border-b border-[rgba(138,153,173,0.18)] text-left text-xs text-[#8a99ad]"><th className="py-1.5 font-medium">날짜</th><th className="px-2 text-right font-medium">Claude</th><th className="px-2 text-right font-medium">입력 토큰</th><th className="px-2 text-right font-medium">출력 토큰</th><th className="px-2 text-right font-medium">네이버 검색</th><th className="px-2 text-right font-medium">검색광고</th></tr></thead>
                <tbody>{usage.days.slice(0, 7).map((d) => <tr key={d.date} className="border-b border-[rgba(138,153,173,0.1)] tabular-nums"><td className="py-1.5 text-[#8a99ad]">{d.date.slice(5)}</td><td className="px-2 text-right text-[#eef4fb]">{d.claudeCalls}</td><td className="px-2 text-right text-[#eef4fb]">{d.inputTokens.toLocaleString()}</td><td className="px-2 text-right text-[#eef4fb]">{d.outputTokens.toLocaleString()}</td><td className="px-2 text-right text-[#eef4fb]">{d.naverSearch}</td><td className="px-2 text-right text-[#eef4fb]">{d.naverAd}</td></tr>)}</tbody></table></div>
              <p className="mt-3 text-xs text-[#56657a]">비용은 입력 100만 토큰당 ${usage.rates.inputPerMTok}, 출력 ${usage.rates.outputPerMTok}, 환율 {usage.rates.krwPerUsd.toLocaleString()}원으로 계산한 추정치입니다. 네이버 검색은 하루 {usage.limits.naverSearchPerDay.toLocaleString()}회에서 멈춥니다.</p>
            </>
          )}
        </Card>}
      </div>
    </div>
  );
}
