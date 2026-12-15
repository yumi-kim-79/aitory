"use client";

import { useEffect, useState } from "react";
import { btnCls, Card, Empty, inputCls, useApi, C } from "@/components/blog-check/ui";
import type { KeywordGap } from "@/lib/blog-check/naver";

type Row = KeywordGap | { keyword: string; error: string };
const verdictColor = (v: string) => (v.startsWith("1순위") ? C.good : v.startsWith("경쟁") ? C.bad : v.startsWith("빈틈") ? C.cyan : C.dim);

function Table({ rows }: { rows: Row[] }) {
  return (
    <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-sm">
      <thead><tr className="border-b border-[rgba(138,153,173,0.18)] text-left text-xs text-[#8a99ad]">
        <th className="py-2 font-medium">검색어</th><th className="px-2 font-medium">판정</th><th className="px-2 text-right font-medium">30일 제목 일치</th><th className="px-2 text-right font-medium">7일</th><th className="px-2 text-right font-medium">24시간 뉴스</th><th className="px-2 text-right font-medium">월간 검색수</th><th className="px-2 text-right font-medium">새 글/일</th><th className="px-2 font-medium">상위 글 나이(일)</th></tr></thead>
      <tbody>{rows.map((r, i) => "error" in r ? (
        <tr key={i} className="border-b border-[rgba(138,153,173,0.1)]"><td className="py-2.5 text-[#eef4fb]">{r.keyword}</td><td colSpan={7} className="px-2 text-[#fb7185]">{r.error}</td></tr>
      ) : (
        <tr key={i} className="border-b border-[rgba(138,153,173,0.1)]">
          <td className="py-2.5 font-semibold text-[#eef4fb]">{r.keyword}</td>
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

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q");
    if (q) setText(q);
    api("/api/blog-check/keyword").then((r) => r.json()).then((j) => { setReady({ search: !!j.searchReady, ad: !!j.adReady }); setHistory(j.history || []); }).catch(() => {});
  }, [api]);

  const run = async () => {
    setBusy(true); setError("");
    try {
      const r = await api("/api/blog-check/keyword", { body: { keywords: text.split("\n") } });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "조회에 실패했습니다.");
      setRows(j.results);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  return (
    <div>
      <h1 className="mt-8 text-3xl font-bold text-[#eef4fb]">키워드 분석</h1>
      <p className="mt-2 text-sm text-[#8a99ad]">검색어가 쓸 만한지 판정합니다. 최근 30일 경쟁 글 수, 월간 검색수, 24시간 뉴스를 함께 봅니다.</p>
      {ready && !ready.search && <p className="mt-4 rounded-xl bg-[rgba(251,191,36,0.12)] px-4 py-3 text-sm text-[#fbbf24]">네이버 검색 API 키가 아직 없습니다. .env.local과 Vercel에 NAVER_HUB_CLIENT_ID, NAVER_HUB_CLIENT_SECRET을 넣으면 조회할 수 있습니다.</p>}
      {ready && ready.search && !ready.ad && <p className="mt-4 rounded-xl bg-[rgba(251,191,36,0.12)] px-4 py-3 text-sm text-[#fbbf24]">검색광고 API 키가 없어 월간 검색수는 비어 있습니다.</p>}
      <form className="mt-5 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]" onSubmit={(e) => { e.preventDefault(); run(); }}>
        <textarea id="kw-list" rows={4} className={inputCls} value={text} onChange={(e) => setText(e.target.value)} placeholder={"검색어를 한 줄에 하나씩 (최대 10개)"} aria-label="검색어 목록" />
        <button className={`${btnCls} self-start`} disabled={busy || !text.trim()}>{busy ? "조회 중" : "분석하기"}</button>
      </form>
      {error && <p className="mt-3 rounded-xl bg-[rgba(251,113,133,0.12)] px-4 py-3 text-sm text-[#fb7185]">{error}</p>}
      <div className="mt-6 space-y-5">
        <Card title="결과">{rows.length ? <Table rows={rows} /> : <Empty>검색어를 넣고 분석하면 판정이 나옵니다.</Empty>}
          <p className="mt-3 text-xs text-[#56657a]">빈틈: 최근 30일 제목 일치 3편 이하. 경쟁 셈: 30일 10편 이상 또는 7일 10편 이상. 수요 있음: 월간 검색수 500 이상 또는 24시간 뉴스 5건 이상.</p></Card>
        {history.length > 0 && <Card title="조회 기록"><Table rows={history} /></Card>}
      </div>
    </div>
  );
}
