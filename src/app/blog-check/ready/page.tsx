"use client";

import { BcLink as Link } from "@/components/blog-check/site";
import { useEffect, useState } from "react";
import { btnCls, C, Card, Gauge, inputCls, scoreColor, SelectionTiming, useApi, PageHead, panelCls, Preview, Working } from "@/components/blog-check/ui";
import { errBox, noteBox, useMyBlog } from "@/components/blog-check/my-blog";
import { MATE_TOPICS } from "@/lib/blog-check/mate-topics";
import type { Readiness } from "@/lib/blog-check/readiness";

interface Hist { date: string; score: number; blogId: string }

export default function ReadyPage() {
  const api = useApi();
  const my = useMyBlog();
  const [topic, setTopic] = useState("");
  const [cite, setCite] = useState("");
  const [data, setData] = useState<Readiness | null>(null);
  const [hist, setHist] = useState<Hist[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    try { const t = localStorage.getItem("blogcheck-mate-topic"); if (t && (MATE_TOPICS as readonly string[]).includes(t)) setTopic(t); } catch { /* 무시 */ }
    api("/api/blog-check/ready").then((r) => r.json()).then((j) => { setHist(j.history || []); if (j.prefs?.citationsMonth != null) setCite(String(j.prefs.citationsMonth)); }).catch(() => {});
  }, [api]);

  const run = async () => {
    if (!my.blog.trim() || busy) return;
    setBusy(true); setError("");
    try {
      const r = await api("/api/blog-check/ready", { body: { blog: my.blog, topic, citationsMonth: cite } });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "준비도를 계산하지 못했습니다.");
      setData(j.ready); setTopic(j.ready.topic);
      setHist((h) => [...h.filter((x) => !(x.date === j.ready.date && x.blogId === j.ready.blogId)), { date: j.ready.date, score: j.ready.score, blogId: j.ready.blogId }]);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  const mineHist = hist.filter((h) => !data || h.blogId === data.blogId).slice(-14);
  return (
    <div>
      <PageHead title="메이트 준비도" desc="내 블로그를 이번 달 메이트 블로그들과 견줘, 선정까지 무엇이 얼마나 남았는지 보여 줍니다." />
      <form className={`mt-5 grid ${panelCls} gap-2 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_auto]`} onSubmit={(e) => { e.preventDefault(); run(); }}>
        <input id="ready-blog" className={inputCls} value={my.blog} onChange={(e) => my.setBlog(e.target.value)} placeholder="내 블로그 아이디 또는 주소" aria-label="내 블로그 아이디 또는 주소" />
        <select id="ready-topic" className={inputCls} value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="준비할 메이트 주제">
          <option value="">주제 자동(블로그 주제)</option>
          {MATE_TOPICS.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <input id="ready-cite" type="number" min={0} className={inputCls} value={cite} onChange={(e) => setCite(e.target.value)} placeholder="이번 달 인용수(선택)" aria-label="이번 달 인용수" />
        <button id="ready-run" className={btnCls} disabled={busy || !my.blog.trim()}>{busy ? "계산 중" : "준비도 보기"}</button>
      </form>
      <p className="mt-2 text-xs text-[#56657a]">처음 계산할 때는 메이트 블로그들을 읽느라 30초쯤 걸립니다. 인용수는 메이트가 아니면 네이버가 공개하지 않아, 내 블로그 통계에서 본 값을 넣어 주세요.</p>
      {error && <p className={errBox}>{error}</p>}

      {!data ? <div className="mt-6">{busy ? <Working steps={["내 블로그의 최근 글을 읽는 중", "이번 달 메이트 블로그들의 공개 수치를 모으는 중", "항목별로 견주는 중", "거의 다 됐습니다"]} every={8000} /> : (
        <Preview title="내 블로그가 메이트 선정까지 얼마나 남았는지 봅니다" note="같은 주제의 이번 달 메이트 블로그들과 공개된 수치로 견줍니다."
          items={[
            { label: "준비도 점수", desc: "100점 만점으로 지금 위치를 보여 줍니다." },
            { label: "항목별 차이", desc: "인용, 발행량, 주제 집중, 꾸준함, 글 품질을 메이트 중간값과 견줍니다." },
            { label: "남은 양", desc: "항목마다 얼마를 더 채우면 되는지 숫자로 알려 줍니다." },
            { label: "선정 시기", desc: "이번 달 인용수가 몇 월 선정에 반영되는지 안내합니다." },
          ]} />
      )}</div> : (
        <div className="mt-6 space-y-5">
          {data.isMate && <p className="rounded-xl bg-[rgba(52,211,153,0.12)] px-4 py-3 text-sm font-semibold text-[#34d399]">이미 {data.topic} 메이트로 선정된 블로그입니다. 아래 수치는 다음 달에도 유지할 수 있는지 보는 용도로 쓰세요.</p>}
          <div className="grid gap-5 md:grid-cols-[280px_minmax(0,1fr)]">
            <Card title={`${data.blogName} · ${data.topic}`}>
              <div className="flex flex-col items-center">
                <Gauge value={data.score} />
                <p id="ready-level" className="text-lg font-bold" style={{ color: scoreColor(data.score) }}>{data.level}</p>
                {data.estimated && <p className="text-xs text-[#fbbf24]">일부 항목 없이 낸 추정</p>}
                <p className="mt-2 text-center text-sm leading-relaxed text-[#c8d3e0]">{data.levelNote}</p>
              </div>
            </Card>
            <Card title="항목별로 메이트와 견주기">
              <div className="space-y-4">
                {data.parts.map((p) => {
                  const pct = p.ratio == null ? null : Math.round(p.ratio * 100);
                  return (
                    <div key={p.key} id={`ready-${p.key}`}>
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <p className="text-sm font-bold text-[#eef4fb]">{p.label} <span className="text-xs font-normal text-[#56657a]">비중 {p.weight}</span></p>
                        <p className="text-sm tabular-nums" style={{ color: pct == null ? C.dim : scoreColor(pct) }}>{pct == null ? "계산 못 함" : `${pct}%`}</p>
                      </div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#1a2333]"><div className="h-full rounded-full" style={{ width: `${pct ?? 0}%`, background: pct == null ? C.dim : scoreColor(pct) }} /></div>
                      <p className="mt-1.5 text-[13px] text-[#c8d3e0]">나: <b className="text-[#eef4fb]">{p.mine}</b> <span className="text-[#56657a]">/</span> 기준: {p.target}</p>
                      <p className="text-xs leading-relaxed text-[#8a99ad]">{p.note}</p>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>

          <Card title="선정까지 남은 일 (효과 큰 순서)">
            {data.todos.length ? <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-[#eef4fb]">{data.todos.map((t) => <li key={t}>{t}</li>)}</ol>
              : <p className="text-sm text-[#c8d3e0]">계산한 항목은 모두 메이트 블로그 수준입니다. 이 흐름을 유지하세요.</p>}
            <p className="mt-3 text-xs text-[#56657a]"><Link href="/blog-check/posts" className="text-[#22d3ee] underline">내 글 관리</Link>에서 발행 캘린더와 손볼 글 목록을, <Link href="/blog-check/write" className="text-[#22d3ee] underline">글쓰기 준비</Link>에서 이번 주 글감을 볼 수 있습니다.</p>
          </Card>

          {data.bench && (
            <Card title={`${data.bench.topic} 메이트 ${data.bench.sampled}곳의 수치 (${Number(data.bench.month.slice(5))}월 명단)`}>
              <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-sm">
                <thead><tr className="border-b border-[rgba(138,153,173,0.18)] text-left text-xs text-[#8a99ad]"><th className="py-2 font-medium">항목</th><th className="px-2 text-right font-medium">가장 낮은 곳</th><th className="px-2 text-right font-medium">중간</th><th className="px-2 text-right font-medium">가장 높은 곳</th><th className="px-2 text-right font-medium">나</th></tr></thead>
                <tbody className="tabular-nums">{([
                  ["30일 발행 편수", data.bench.posts30, data.mine.posts30],
                  ["30일 중 발행한 날", data.bench.activeDays30, data.mine.activeDays30],
                  ["글당 댓글+공감", data.bench.reactions, data.mine.reactions],
                  ["이웃 수", data.bench.neighbors, data.mine.neighbors],
                  [`이번 달 인용수`, data.bench.citeMonth, data.mine.citationsMonth],
                  [`선정 기준 달 인용수${data.bench.selectionMonthNo ? `(${data.bench.selectionMonthNo}월)` : ""}`, data.bench.citeSelection, null],
                ] as const).map(([label, d, mine]) => (
                  <tr key={label} className="border-b border-[rgba(138,153,173,0.1)]"><td className="py-2 text-[#eef4fb]">{label}</td>
                    {d ? <><td className="px-2 text-right text-[#8a99ad]">{Math.round(d.min).toLocaleString()}</td><td className="px-2 text-right text-[#eef4fb]">{Math.round(d.median).toLocaleString()}</td><td className="px-2 text-right text-[#8a99ad]">{Math.round(d.max).toLocaleString()}</td></> : <td colSpan={3} className="px-2 text-right text-[#56657a]">자료 없음</td>}
                    <td className="px-2 text-right font-semibold text-[#22d3ee]">{mine == null ? "–" : Math.round(mine).toLocaleString()}</td></tr>
                ))}</tbody></table></div>
              <p className="mt-2 text-xs text-[#56657a]">{new Date(data.bench.computedAt).toLocaleDateString("ko-KR")}에 읽은 값이며 7일마다 새로 읽습니다.</p>
            </Card>
          )}

          {mineHist.length > 1 && (
            <Card title="준비도 기록">
              <div className="flex flex-wrap gap-2">{mineHist.map((h) => <span key={h.date} className="rounded-lg bg-[#0f1620] px-3 py-1.5 text-xs text-[#8a99ad]">{h.date.slice(5)} <b className="ml-1 text-sm" style={{ color: scoreColor(h.score) }}>{h.score}</b></span>)}</div>
            </Card>
          )}
          {data.notes.length > 0 && <div className={noteBox}>{data.notes.map((n) => <p key={n}>{n}</p>)}</div>}
          <SelectionTiming />
          <p className="text-xs leading-relaxed text-[#56657a]">네이버는 메이트 선정 기준을 인용수 말고는 공개하지 않았습니다. 이 점수는 지금 메이트인 블로그들의 공개 수치와 내 블로그를 견준 추정이며, 선정을 보장하지 않습니다. 비중은 인용수 30, 발행량 25, 주제 집중도 20, 꾸준함 15, 글 품질 10입니다.</p>
        </div>
      )}
    </div>
  );
}
