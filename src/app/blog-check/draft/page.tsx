"use client";

import { useCallback, useEffect, useState } from "react";
import { Bar, btnCls, btnGhostCls, Card, Empty, Gauge, GradeBadge, inputCls, Radar, useApi, C } from "@/components/blog-check/ui";
import { AXES, PASS_LINE } from "@/lib/blog-check/rubric";
import type { Finding, RuleMetrics, ScoredItem, SectionSignal } from "@/lib/blog-check/rules";

interface Result {
  id: string; stage: "pre" | "post"; title: string; keyword: string; total: number; grade: string; ai: boolean;
  axes: Record<string, number>; items: ScoredItem[]; findings: Finding[]; metrics: RuleMetrics; sections: SectionSignal[];
  fetchedBody?: string;
  titleAlternatives: string[]; missingAnswerItems: string[]; experienceQuestions: string[]; rank?: number | null; notes: string[];
}
interface Saved { id: string; stage: string; title: string; keyword: string; total: number; grade: string; axes: Record<string, number>; ai: boolean; rank: number | null; createdAt: string; perf: { comp?: string; cited?: string; bm?: string } }

const STEPS: [string, string][] = [["rules", "규칙 검사"], ["answers", "대표 답 수집"], ["scoring", "AI 채점"], ["saving", "저장"]];
const axisLabel = (k: string) => AXES.find((a) => a.key === k)?.label || k;
const norm = (s: string) => s.replace(/\s/g, "");

export default function DraftPage() {
  const api = useApi();
  const [stage, setStage] = useState<"pre" | "post">("pre");
  const [title, setTitle] = useState("");
  const [keyword, setKeyword] = useState("");
  const [kind, setKind] = useState("사용법");
  const [url, setUrl] = useState("");
  const [photos, setPhotos] = useState("");
  const [body, setBody] = useState("");
  const [step, setStep] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [res, setRes] = useState<Result | null>(null);
  const [saved, setSaved] = useState<Saved[]>([]);

  const loadSaved = useCallback(async () => {
    try { const r = await api("/api/blog-check/scores"); const j = await r.json(); if (j.items) setSaved(j.items); } catch { /* 기록 없이도 쓸 수 있다 */ }
  }, [api]);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("stage") === "post") setStage("post");
    if (q.get("title")) setTitle(q.get("title")!);
    if (q.get("url")) setUrl(q.get("url")!);
    loadSaved();
    // 블로그 분석 표에서 "진단"으로 넘어오면 본문을 읽어 바로 채점한다
    if (q.get("auto") === "1" && q.get("url")) {
      window.history.replaceState(null, "", "/blog-check/draft");
      run(true, { title: q.get("title") || "", url: q.get("url")! });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadSaved]);

  const run = async (useAi: boolean, over?: { title: string; url: string }) => {
    if (busy) return;
    const t = over?.title ?? title, u = over?.url ?? url, stg = over ? "post" : stage;
    const byUrl = stg === "post" && !!u.trim() && !body.trim();
    if (!byUrl && (!t.trim() || !body.trim())) { setError(stage === "post" ? "글 주소를 넣거나 제목과 본문을 넣어 주세요." : "제목과 본문을 넣어 주세요."); return; }
    setBusy(true); setError(""); setStep("rules");
    try {
      const r = await api("/api/blog-check/draft", { body: { title: t, body, keyword, kind, stage: stg, url: u, photosManual: photos === "" ? null : Number(photos), useAi, save: useAi } });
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
            if (msg.done.fetchedBody) { setBody(msg.done.fetchedBody); if (!t.trim()) setTitle(msg.done.title); }
            if (msg.done.id) loadSaved();
          }
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); setStep(""); }
  };

  const patch = async (id: string, perf: Saved["perf"]) => {
    setSaved((p) => p.map((s) => (s.id === id ? { ...s, perf } : s)));
    await api("/api/blog-check/scores", { method: "PATCH", body: { id, perf } }).catch(() => {});
  };

  // 같은 글의 발행 전 기록 (발행 후 결과와 비교)
  const pre = res?.stage === "post" ? saved.find((s) => s.stage === "pre" && (norm(s.title) === norm(res.title) || (!!res.keyword && s.keyword === res.keyword))) : null;
  const pass = res ? res.total >= PASS_LINE : false;
  const sorted = res ? [...res.findings].sort((a, b) => AXES.findIndex((x) => x.key === a.axis) - AXES.findIndex((x) => x.key === b.axis)) : [];

  return (
    <div>
      <h1 className="mt-8 text-3xl font-bold text-[#eef4fb]">글 진단</h1>
      <p className="mt-2 text-sm text-[#8a99ad]">발행 전 초안과 발행 후 글을 같은 기준으로 채점합니다. {PASS_LINE}점 이상이 발행 기준입니다.</p>

      <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Card>
          <div className="mb-4 inline-flex overflow-hidden rounded-xl border border-[rgba(138,153,173,0.24)]">
            {(["pre", "post"] as const).map((s) => (
              <button key={s} type="button" aria-pressed={stage === s} onClick={() => setStage(s)} className={`min-h-[42px] px-5 text-sm font-semibold ${stage === s ? "bg-[#22d3ee] text-[#04141a]" : "text-[#8a99ad]"}`}>{s === "pre" ? "발행 전" : "발행 후"}</button>
            ))}
          </div>
          <div className="space-y-3">
            <label className="block text-xs text-[#8a99ad]">제목<input id="d-title" className={`${inputCls} mt-1`} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs text-[#8a99ad]">목표 검색어 (선택)<input id="d-kw" className={`${inputCls} mt-1`} value={keyword} onChange={(e) => setKeyword(e.target.value)} /></label>
              <label className="block text-xs text-[#8a99ad]">글 종류
                <select id="d-kind" className={`${inputCls} mt-1`} value={kind} onChange={(e) => setKind(e.target.value)}>{["사용법", "사고·소식", "AI·비교", "개발 사례"].map((k) => <option key={k}>{k}</option>)}</select></label>
            </div>
            {stage === "post" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs text-[#8a99ad]">글 주소<input id="d-url" className={`${inputCls} mt-1`} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="blog.naver.com/아이디/글번호" /></label>
                <label className="block text-xs text-[#8a99ad]">실제 올린 사진 수<input id="d-photos" type="number" min={0} className={`${inputCls} mt-1`} value={photos} onChange={(e) => setPhotos(e.target.value)} /></label>
              </div>
            )}
            <label className="block text-xs text-[#8a99ad]">본문 (마크다운 또는 일반 텍스트)
              <textarea id="d-body" rows={16} className={`${inputCls} mt-1`} value={body} onChange={(e) => setBody(e.target.value)} placeholder={stage === "post" ? "비워 두면 위 글 주소에서 본문과 사진 수를 자동으로 읽어 옵니다." : "원고를 그대로 붙여넣으세요. 머리 메타, 기획 메모, 【이미지 N 붙여넣기】 같은 표시는 알아서 걸러 냅니다."} /></label>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className={btnCls} disabled={busy} onClick={() => run(true)}>{stage === "pre" ? "발행 전 채점" : "발행 후 채점"}</button>
            <button type="button" className={btnGhostCls} disabled={busy} onClick={() => run(false)}>규칙만 빠르게</button>
          </div>
          {busy && (
            <div className="mt-3 flex flex-wrap gap-1.5" aria-live="polite">
              {STEPS.map(([k, l]) => <span key={k} className={`rounded-full px-3 py-1 text-xs ${step === k ? "bg-[#22d3ee] font-bold text-[#04141a]" : "bg-[#0f1620] text-[#8a99ad]"}`}>{l}</span>)}
            </div>
          )}
          {error && <p className="mt-3 rounded-xl bg-[rgba(251,113,133,0.12)] px-4 py-3 text-sm text-[#fb7185]">{error}</p>}
          <p className="mt-3 text-xs text-[#56657a]">채점은 10~30초 걸리고 결과는 기록에 저장됩니다. 규칙만 빠르게는 AI 없이 바로 나오며 저장하지 않습니다.</p>
        </Card>

        <div className="space-y-5">
          {!res && <Empty>원고를 넣고 채점하면 점수, 깎인 이유와 해당 문장, 제목 대안이 여기에 나옵니다.</Empty>}
          {res && (
            <>
              <Card>
                <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,240px)_minmax(0,1fr)]">
                  <Gauge value={res.total} grade={res.grade} note={res.ai ? undefined : "추정"} />
                  <div>
                    <h2 className="text-2xl font-bold text-[#eef4fb]">{pass ? "발행해도 좋습니다" : "발행 보류"}</h2>
                    <p className="mt-1 text-sm text-[#8a99ad]">{pass ? `${PASS_LINE}점 기준을 넘었습니다.` : `${PASS_LINE}점까지 ${Math.round((PASS_LINE - res.total) * 10) / 10}점 남았습니다.`}{!res.ai && " 규칙 항목만 채점한 추정치입니다."}</p>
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
    </div>
  );
}
