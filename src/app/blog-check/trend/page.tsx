"use client";

import { useEffect, useState } from "react";
import { BcLink as Link } from "@/components/blog-check/site";
import { btnCls, Card, Empty, inputCls, useApi, PageHead } from "@/components/blog-check/ui";
import { KeywordChips } from "@/components/blog-check/quick";

interface Kw { title: string; traffic: string }
interface Series { title: string; data: { period: string; ratio: number }[] }
const COLORS = ["#22d3ee", "#34d399", "#fbbf24", "#fb7185", "#a5b4fc"];

function TrendChart({ series }: { series: Series[] }) {
  const W = 720, H = 260, L = 36, R = 12, T = 12, B = 28;
  const dates = series[0]?.data.map((d) => d.period) || [];
  if (dates.length < 2) return <Empty>이 기간에는 검색량 자료가 없습니다.</Empty>;
  const x = (i: number) => L + (i / (dates.length - 1)) * (W - L - R);
  const y = (v: number) => H - B - (v / 100) * (H - B - T);
  const step = Math.max(1, Math.ceil(dates.length / 8));
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%" }} role="img" aria-label="검색어별 네이버 검색 추이">
        {[0, 50, 100].map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="rgba(138,153,173,0.18)" /><text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#8a99ad">{v}</text></g>)}
        {dates.map((d, i) => (i % step === 0 || i === dates.length - 1) && <text key={d} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="#8a99ad">{Number(d.slice(5, 7))}/{Number(d.slice(8, 10))}</text>)}
        {series.map((s, k) => {
          const by = new Map(s.data.map((d) => [d.period, d.ratio]));
          return <polyline key={s.title} points={dates.map((d, i) => `${x(i).toFixed(1)},${y(by.get(d) ?? 0).toFixed(1)}`).join(" ")} fill="none" stroke={COLORS[k % COLORS.length]} strokeWidth="2.5" strokeLinejoin="round" />;
        })}
      </svg>
      <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#8a99ad]">{series.map((s, k) => <span key={s.title}><span className="mr-1.5 inline-block h-0.5 w-5 align-middle" style={{ background: COLORS[k % COLORS.length] }} />{s.title}</span>)}</p>
      <p className="mt-2 text-xs text-[#56657a]">세로축은 실제 검색 횟수가 아니라 상대값입니다. 함께 넣은 검색어 가운데 가장 많이 검색된 날이 100입니다.</p>
    </div>
  );
}

export default function TrendPage() {
  const api = useApi();
  const [list, setList] = useState<Kw[]>([]);
  const [at, setAt] = useState("");
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [text, setText] = useState("");
  const [days, setDays] = useState(90);
  const [series, setSeries] = useState<Series[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/trend/fetch").then((r) => r.json()).then((j) => {
      if (!j.keywords) throw new Error();
      setList(j.keywords); setAt(j.updatedAt || ""); setState("ok");
    }).catch(() => setState("error"));
  }, []);

  const run = async (kws = text, d = days) => {
    const keywords = kws.split(/[\n,]/).map((k) => k.trim()).filter(Boolean);
    if (!keywords.length || busy) return;
    setBusy(true); setError("");
    try {
      const r = await api("/api/blog-check/trend", { body: { keywords, days: d } });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "조회에 실패했습니다.");
      setSeries(j.series);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  const num = (t: string) => parseInt(t.replace(/[^0-9]/g, ""), 10) || 0;
  const max = Math.max(1, ...list.map((k) => num(k.traffic)));

  return (
    <div>
      <PageHead title="트렌드 분석" desc="검색어의 네이버 검색 추이를 비교하고, 지금 급상승하는 검색어를 키워드 분석으로 넘깁니다." />

      <div className="mt-6 space-y-5">
        <Card title="네이버 검색어 추이" right={
          <div className="inline-flex overflow-hidden rounded-xl border border-[rgba(138,153,173,0.24)]">
            {[30, 90, 365].map((d) => <button key={d} type="button" aria-pressed={days === d} onClick={() => { setDays(d); if (series.length) run(text, d); }} className={`min-h-[36px] px-3 text-xs font-semibold ${days === d ? "bg-[#22d3ee] text-[#04141a]" : "text-[#8a99ad]"}`}>{d === 365 ? "1년" : `${d}일`}</button>)}
          </div>}>
          <form className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]" onSubmit={(e) => { e.preventDefault(); run(); }}>
            <input id="trend-kw" className={inputCls} value={text} onChange={(e) => setText(e.target.value)} placeholder="검색어를 쉼표로 구분해 최대 5개 (예: 아이폰 용량 정리, 구글 스토리지 부족)" aria-label="비교할 검색어" />
            <button className={btnCls} disabled={busy || !text.trim()}>{busy ? "조회 중" : "추이 보기"}</button>
          </form>
          <KeywordChips className="mt-2.5" label="눌러서 추이 보기" disabled={busy} max={6} onPick={(k) => { const cur = text.split(/[\n,]/).map((x) => x.trim()).filter(Boolean); const next = (cur.includes(k) ? cur : [...cur, k]).slice(-5).join(", "); setText(next); run(next); }} />
          {error && <p className="mt-3 rounded-xl bg-[rgba(251,113,133,0.12)] px-4 py-3 text-sm text-[#fb7185]">{error}</p>}
          <div className="mt-4">{series.length ? <TrendChart series={series} /> : <Empty>검색어를 넣으면 날짜별 검색 추이가 꺾은선으로 나옵니다.</Empty>}</div>
        </Card>

        <Card title="구글 급상승 검색어 (한국)" right={at && <span className="text-xs text-[#8a99ad]">{new Date(at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })} 기준</span>}>
          {state === "loading" && <Empty>불러오는 중</Empty>}
          {state === "error" && <Empty>급상승 검색어를 가져오지 못했습니다. 잠시 후 다시 열어 주세요.</Empty>}
          {state === "ok" && (
            <ol className="divide-y divide-[rgba(138,153,173,0.12)]">
              {list.map((k, i) => (
                <li key={k.title} className="grid grid-cols-[2em_minmax(0,1fr)_auto] items-center gap-3 py-2.5 text-sm">
                  <span className="font-bold text-[#8a99ad]">{i + 1}</span>
                  <div>
                    <p className="font-semibold text-[#eef4fb]">{k.title}</p>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#1a2333]"><div className="h-full rounded-full bg-[#22d3ee]" style={{ width: `${(num(k.traffic) / max) * 100}%` }} /></div>
                  </div>
                  <span className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                    <span className="text-xs tabular-nums text-[#8a99ad]">{k.traffic || "급상승"}</span>
                    <button type="button" className="whitespace-nowrap font-semibold text-[#22d3ee]" onClick={() => { setText(k.title); run(k.title); window.scrollTo({ top: 0, behavior: "smooth" }); }}>추이</button>
                    <Link href={`/blog-check/keyword?q=${encodeURIComponent(k.title)}`} className="whitespace-nowrap font-semibold text-[#22d3ee]">빈틈 보기</Link>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </div>
  );
}
