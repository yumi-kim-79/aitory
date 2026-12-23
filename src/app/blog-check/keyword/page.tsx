"use client";

import { useEffect, useState } from "react";
import { btnCls, Card, Empty, inputCls, useApi, C, PageHead, panelCls, QuotaLeft } from "@/components/blog-check/ui";
import type { KeywordDetail, KeywordGap } from "@/lib/blog-check/naver";
import MyRecommend from "@/components/blog-check/Recommend";
import { KeywordChips, PasteButton } from "@/components/blog-check/quick";

type Row = KeywordGap | { keyword: string; error: string };
const verdictColor = (v: string) => (v.startsWith("1순위") ? C.good : v.startsWith("경쟁") ? C.bad : v.startsWith("빈틈") ? C.cyan : C.dim);

const gradeColor = (g: string) => (g === "S" || g === "A" ? C.good : g.startsWith("B") ? C.cyan : g === "C" ? C.warn : g === "D" ? C.bad : C.dim);
const Stat = ({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) => (
  <div className="rounded-xl bg-[#0f1620] px-4 py-3"><p className="text-xs text-[#8a99ad]">{label}</p><p className="mt-1 text-2xl font-bold" style={{ color: color || "#eef4fb" }}>{value}</p>{sub && <p className="text-[11px] text-[#56657a]">{sub}</p>}</div>
);

function Detail({ d, onPick }: { d: KeywordDetail; onPick: (k: string) => void }) {
  const W = 720, H = 200, L = 30, B = 26, T = 10;
  const n = d.monthly.length, bw = n ? (W - L - 8) / n : 0;
  const num = (v: number | null) => (v == null ? "–" : v.toLocaleString());
  return (
    <Card title={<>{d.keyword} <span className="ml-1 text-xs font-normal text-[#8a99ad]">자세히 보기</span></>}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="키워드 등급" value={d.grade} color={gradeColor(d.grade)} />
        <Stat label="포화율" value={d.saturation == null ? "–" : `${d.saturation}%`} sub="월 발행량 ÷ 월 검색량" />
        <Stat label="성장률" value={d.growth == null ? "–" : `${d.growth > 0 ? "+" : ""}${d.growth}%`} sub="지난달과 그 전달 비교" color={d.growth == null ? undefined : d.growth >= 0 ? C.good : C.bad} />
        <Stat label="성격" value={d.nature} color={d.nature === "빈틈" ? C.good : d.nature === "경쟁 치열" ? C.bad : undefined} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="월간 검색량 (PC)" value={num(d.pc)} />
        <Stat label="월간 검색량 (모바일)" value={num(d.mobile)} />
        <Stat label="월간 검색량 (합계)" value={num(d.total)} />
        <Stat label="월간 블로그 발행량" value={num(d.monthlyPosts)} sub={d.postsEstimated ? "최신 100건의 속도로 어림" : "최근 30일"} />
      </div>
      <p className="mb-1 mt-5 text-sm font-bold text-[#eef4fb]">월별 검색량 추이 (최근 2년)</p>
      {n < 2 ? <Empty>검색어트렌드 자료가 없습니다.</Empty> : (
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%" }} role="img" aria-label="월별 상대 검색량">
          {[0, 50, 100].map((v) => { const y = H - B - (v / 100) * (H - B - T); return <g key={v}><line x1={L} x2={W - 8} y1={y} y2={y} stroke="rgba(138,153,173,0.18)" /><text x={L - 6} y={y + 4} textAnchor="end" fontSize="11" fill="#8a99ad">{v}</text></g>; })}
          {d.monthly.map((m, i) => { const h = (m.ratio / 100) * (H - B - T); return <g key={m.period}><rect x={L + i * bw + bw * 0.15} y={H - B - h} width={bw * 0.7} height={Math.max(1, h)} rx="2" fill="#22d3ee" opacity={i === n - 1 ? 1 : 0.6}><title>{m.period.slice(0, 7)} · {Math.round(m.ratio)}</title></rect>{(i % 3 === 0 || i === n - 1) && <text x={L + i * bw + bw / 2} y={H - 8} textAnchor="middle" fontSize="10" fill="#8a99ad">{m.period.slice(2, 4)}.{Number(m.period.slice(5, 7))}</text>}</g>; })}
        </svg>
      )}
      <p className="mt-1 text-xs text-[#56657a]">세로축은 실제 횟수가 아니라 상대값입니다. 가장 많이 찾은 달이 100입니다.</p>
      {d.related.length > 0 && (
        <>
          <p className="mb-1 mt-5 text-sm font-bold text-[#eef4fb]">연관 검색어 (검색량 많은 순)</p>
          <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-sm">
            <thead><tr className="border-b border-[rgba(138,153,173,0.18)] text-left text-xs text-[#8a99ad]"><th className="py-2 font-medium">검색어</th><th className="px-2 text-right font-medium">PC</th><th className="px-2 text-right font-medium">모바일</th><th className="px-2 text-right font-medium">합계</th><th /></tr></thead>
            <tbody>{d.related.map((r) => (
              <tr key={r.keyword} className="border-b border-[rgba(138,153,173,0.1)] tabular-nums"><td className="py-2 text-[#eef4fb]">{r.keyword}</td><td className="px-2 text-right text-[#8a99ad]">{r.pc.toLocaleString()}</td><td className="px-2 text-right text-[#8a99ad]">{r.mobile.toLocaleString()}</td><td className="px-2 text-right text-[#eef4fb]">{r.total.toLocaleString()}</td>
                <td className="pl-2 text-right"><button type="button" className="whitespace-nowrap font-semibold text-[#22d3ee]" onClick={() => onPick(r.keyword)}>자세히</button></td></tr>
            ))}</tbody></table></div>
        </>
      )}
      {d.notes.map((x) => <p key={x} className="mt-3 text-xs text-[#fbbf24]">{x}</p>)}
      <p className="mt-3 text-xs text-[#56657a]">등급은 포화율과 검색량으로 우리가 정한 기준입니다. 포화율 3% 미만은 빈틈, 30% 이상은 경쟁 치열로 봅니다. 카페 발행량과 실제 유입 여부는 포함하지 않습니다.</p>
    </Card>
  );
}

function Table({ rows, onPick }: { rows: Row[]; onPick: (k: string) => void }) {
  return (
    <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-sm">
      <thead><tr className="border-b border-[rgba(138,153,173,0.18)] text-left text-xs text-[#8a99ad]">
        <th className="py-2 font-medium">검색어</th><th className="px-2 font-medium">판정</th><th className="px-2 text-right font-medium">30일 제목 일치</th><th className="px-2 text-right font-medium">7일</th><th className="px-2 text-right font-medium">24시간 뉴스</th><th className="px-2 text-right font-medium">월간 검색수</th><th className="px-2 text-right font-medium">새 글/일</th><th className="px-2 font-medium">상위 글 나이(일)</th></tr></thead>
      <tbody>{rows.map((r, i) => "error" in r ? (
        <tr key={i} className="border-b border-[rgba(138,153,173,0.1)]"><td className="py-2.5 text-[#eef4fb]">{r.keyword}</td><td colSpan={7} className="px-2 text-[#fb7185]">{r.error}</td></tr>
      ) : (
        <tr key={i} className="border-b border-[rgba(138,153,173,0.1)]">
          <td className="py-2.5 font-semibold text-[#eef4fb]"><button type="button" className="text-left hover:text-[#22d3ee]" title="자세히 보기" onClick={() => onPick(r.keyword)}>{r.keyword} <span className="text-xs font-normal text-[#22d3ee]">자세히</span></button></td>
          <td className="px-2 font-bold" style={{ color: verdictColor(r.verdict) }}>{r.verdict}{r.refreshNote && <span className="block text-xs font-normal text-[#fbbf24]">{r.refreshNote}</span>}</td>
          <td className="px-2 text-right tabular-nums text-[#eef4fb]">{r.match30d}</td>
          <td className="px-2 text-right tabular-nums text-[#eef4fb]">{r.match7d}</td>
          <td className="px-2 text-right tabular-nums text-[#eef4fb]">{r.news24h}</td>
          <td className="px-2 text-right tabular-nums text-[#eef4fb]">{r.monthlyVolume == null ? "–" : r.monthlyVolume.toLocaleString()}</td>
          <td className="px-2 text-right tabular-nums text-[#8a99ad]">{r.newPostsPerDay ?? "–"}</td>
          <td className="px-2 text-xs text-[#8a99ad]">{r.topPostAgesDays.slice(0, 5).join(", ")}</td>
        </tr>
      ))}</tbody></table></div>
  );
}

export default function KeywordPage() {
  const api = useApi();
  const [text, setText] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [history, setHistory] = useState<KeywordGap[]>([]);
  const [ready, setReady] = useState<{ search: boolean; ad: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [detail, setDetail] = useState<KeywordDetail | null>(null);
  const [dBusy, setDBusy] = useState("");
  const pick = async (k: string) => {
    setDBusy(k); setError("");
    try {
      const r = await api("/api/blog-check/keyword/detail", { body: { keyword: k } });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "자세히 보기에 실패했습니다.");
      setDetail(j);
      setTimeout(() => document.getElementById("kw-detail")?.scrollIntoView({ behavior: "smooth" }), 50);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setDBusy(""); }
  };

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q");
    // 다른 화면에서 검색어를 들고 넘어오면 다시 누르지 않아도 바로 분석한다
    if (q) { setText(q); run(q); }
    api("/api/blog-check/keyword").then((r) => r.json()).then((j) => { setReady({ search: !!j.searchReady, ad: !!j.adReady }); setHistory(j.history || []); }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api]);

  const add = (k: string) => setText((t) => (t.split("\n").map((x) => x.trim()).includes(k) ? t : [...t.split("\n").map((x) => x.trim()).filter(Boolean), k].slice(-10).join("\n")));
  const run = async (src: string = text) => {
    if (!src.trim()) return;
    setBusy(true); setError("");
    try {
      const r = await api("/api/blog-check/keyword", { body: { keywords: src.split("\n") } });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "조회에 실패했습니다.");
      setRows(j.results);
      // 한 개만 넣었으면 자세히 보기까지 바로 연다
      const one = src.split("\n").map((x) => x.trim()).filter(Boolean);
      if (one.length === 1) pick(one[0]);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHead title="키워드 분석" desc="검색어가 쓸 만한지 판정합니다. 최근 30일 경쟁 글 수, 월간 검색수, 24시간 뉴스를 함께 봅니다." />
      {ready && !ready.search && <p className="mt-4 rounded-xl bg-[rgba(251,191,36,0.12)] px-4 py-3 text-sm text-[#fbbf24]">네이버 검색 API 키가 아직 없습니다. .env.local과 Vercel에 NAVER_HUB_CLIENT_ID, NAVER_HUB_CLIENT_SECRET을 넣으면 조회할 수 있습니다.</p>}
      {ready && ready.search && !ready.ad && <p className="mt-4 rounded-xl bg-[rgba(251,191,36,0.12)] px-4 py-3 text-sm text-[#fbbf24]">검색광고 API 키가 없어 월간 검색수는 비어 있습니다.</p>}
      <form className={`mt-5 grid ${panelCls} gap-2 sm:grid-cols-[minmax(0,1fr)_auto]`} onSubmit={(e) => { e.preventDefault(); run(); }}>
        <textarea id="kw-list" rows={4} className={inputCls} value={text} onChange={(e) => setText(e.target.value)} placeholder={"검색어를 한 줄에 하나씩 (최대 10개)"} aria-label="검색어 목록" />
        <button className={`${btnCls} self-start`} disabled={busy || !text.trim()}>{busy ? "조회 중" : "분석하기"}</button>
      </form>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 px-1">
        <PasteButton label="복사한 검색어 붙여넣기" onPaste={(t) => setText(t.split(/[\n,]/).map((x) => x.trim()).filter(Boolean).slice(0, 10).join("\n"))} />
        <KeywordChips label="추천·최근 검색어" onPick={add} />
      </div>
      <p className="mt-2 px-1 text-xs text-[#8a99ad]"><QuotaLeft kind="keyword" /></p>
      {error && <p className="mt-3 rounded-xl bg-[rgba(251,113,133,0.12)] px-4 py-3 text-sm text-[#fb7185]">{error}</p>}
      <div className="mt-6 space-y-5">
        <MyRecommend keywordLink={false} actions={[
          { label: "분석 칸에 넣기", run: (k) => { add(k); document.getElementById("kw-list")?.scrollIntoView({ behavior: "smooth", block: "center" }); } },
          { label: "자세히 보기", run: pick },
        ]} />
        {dBusy && <p className="text-sm text-[#8a99ad]">{dBusy} 자세히 보는 중…</p>}
        {detail && <div id="kw-detail" className="scroll-mt-20"><Detail d={detail} onPick={pick} /></div>}
        <Card title="결과">{rows.length ? <Table rows={rows} onPick={pick} /> : <Empty>검색어를 넣고 분석하면 판정이 나옵니다.</Empty>}
          <p className="mt-3 text-xs text-[#56657a]">빈틈: 최근 30일 제목 일치 3편 이하. 경쟁 셈: 30일 10편 이상 또는 7일 10편 이상. 수요 있음: 월간 검색수 500 이상 또는 24시간 뉴스 5건 이상.</p></Card>
        {history.length > 0 && <Card title="조회 기록"><Table rows={history} onPick={pick} /></Card>}
      </div>
    </div>
  );
}
