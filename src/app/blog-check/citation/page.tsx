"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { btnCls, btnGhostCls, Card, Empty, inputCls, useAccess, useApi, C } from "@/components/blog-check/ui";
import { BcLink } from "@/components/blog-check/site";
import { downloadText, PlanTag, usePlan } from "@/components/blog-check/plan-ui";
import { CSV_PLAN } from "@/lib/blog-check/plans";

interface Citation { id: string; keyword: string; checkedAt: string; briefingShown: boolean; ourBlog: "sources" | "images" | "none"; sources: { blogName: string; postedAgo?: string }[] }
interface Refresh { id: string; keyword: string; variants?: string[]; citationStatus?: string; citationCheckedAt?: string; lastPublishedAt?: string; askedQuestions?: string[]; nextDueAt?: string }
type Daily = { date: string } & Partial<Record<"citationsTotal" | "citationsMonth" | "views" | "postCount" | "blogmateTotal" | "blogmateA" | "blogmateB" | "blogmateC" | "ourChannelScore" | "ourA" | "ourB" | "ourC" | "visitors" | "neighbors", number>>;

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const md = (d?: string) => (d ? `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}` : "–");
const OUR = { sources: "출처 목록에 포함", images: "이미지 묶음에 포함", none: "없음" } as const;
// 자동으로 기록되는 값(전날 확정값, 매일 0시 10분)
const AUTO_COLS: [keyof Daily, string][] = [["visitors", "방문자 수"], ["postCount", "글 수"], ["neighbors", "이웃 수"]];
// 네이버가 로그인한 본인에게만 보여 줘서 직접 넣는 값
const MANUAL_COLS: [keyof Daily, string][] = [["citationsTotal", "누적 인용수"], ["citationsMonth", "월 인용수"], ["views", "조회수"]];
// 블로그메이트(blogmate.net) 점수와 우리 점수를 대조·보정하려고 둔 관리자용 칸
const BM_COLS: [keyof Daily, string][] = [["blogmateTotal", "블로그메이트 종합"], ["blogmateA", "블로그메이트 A"], ["blogmateB", "블로그메이트 B"], ["blogmateC", "블로그메이트 C"]];

/** 날짜별 꺾은선 그래프. 값이 없는 날은 건너뛴다. */
function Lines({ rows, series }: { rows: Daily[]; series: { key: keyof Daily; label: string; color: string; dash?: boolean }[] }) {
  const W = 640, H = 220, L = 46, R = 12, T = 12, B = 28;
  const used = series.filter((s) => rows.some((r) => typeof r[s.key] === "number"));
  if (!used.length || rows.length < 2) return <Empty>기록이 이틀 이상 쌓이면 그래프가 나옵니다.</Empty>;
  const vals = rows.flatMap((r) => used.map((s) => r[s.key]).filter((v): v is number => typeof v === "number"));
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.1; lo = Math.max(0, lo - pad); hi += pad;
  const x = (i: number) => L + (i / (rows.length - 1)) * (W - L - R);
  const y = (v: number) => H - B - ((v - lo) / (hi - lo)) * (H - B - T);
  const fmt = (v: number) => (v >= 10000 ? `${Math.round(v / 1000) / 10}만` : String(Math.round(v * 10) / 10));
  const step = Math.max(1, Math.ceil(rows.length / 8));
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%" }} role="img" aria-label={used.map((s) => s.label).join(", ") + " 일별 추이"}>
        {[0, 0.5, 1].map((f) => { const v = lo + (hi - lo) * f; return <g key={f}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={C.line} /><text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill={C.dim}>{fmt(v)}</text></g>; })}
        {rows.map((r, i) => (i % step === 0 || i === rows.length - 1) && <text key={r.date} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill={C.dim}>{md(r.date)}</text>)}
        {used.map((s) => {
          const pts = rows.map((r, i) => (typeof r[s.key] === "number" ? [x(i), y(r[s.key] as number)] : null)).filter((p): p is number[] => !!p);
          return <g key={String(s.key)}>
            <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke={s.color} strokeWidth="2.5" strokeDasharray={s.dash ? "6 4" : undefined} strokeLinejoin="round" />
            {pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="3" fill={s.color} />)}
          </g>;
        })}
      </svg>
      <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#8a99ad]">{used.map((s) => <span key={String(s.key)}><span className="mr-1.5 inline-block h-0.5 w-5 align-middle" style={{ background: s.color }} />{s.label}</span>)}</p>
    </div>
  );
}

export default function CitationPage() {
  const api = useApi();
  const { admin } = useAccess();
  const [myBlog, setMyBlog] = useState<string | null>(null);
  const [cites, setCites] = useState<Citation[]>([]);
  const [refresh, setRefresh] = useState<Refresh[]>([]);
  const [daily, setDaily] = useState<Daily[]>([]);
  const [msg, setMsg] = useState("");
  // 인용 확인 입력
  const [f, setF] = useState({ keyword: "", checkedAt: today(), briefingShown: true, ourBlog: "none", sources: "" });
  // 갱신 대상 추가
  const [nk, setNk] = useState({ keyword: "", variants: "", lastPublishedAt: "" });
  const [bulk, setBulk] = useState("");
  // 일별 기록
  const [dr, setDr] = useState<Record<string, string>>({ date: today() });
  const [csv, setCsv] = useState("");
  const [openKw, setOpenKw] = useState("");
  const plan = usePlan();
  const [hist, setHist] = useState<{ days: number | null; hidden: number }>({ days: null, hidden: 0 });

  const load = useCallback(async () => {
    const get = async (p: string) => { try { const r = await api(p); const j = await r.json(); return j.items || []; } catch { return []; } };
    const [a, b, d] = await Promise.all([get("/api/blog-check/citations"), get("/api/blog-check/refresh"), api("/api/blog-check/daily").then((r) => r.json()).catch(() => ({}))]);
    setCites(a); setRefresh(b); setDaily(d.items || []); setHist({ days: d.historyDays ?? null, hidden: d.hidden || 0 });
    try { const j = await (await api("/api/blog-check/prefs")).json(); setMyBlog(j.prefs?.blogId || ""); } catch { setMyBlog(""); }
  }, [api]);
  // 처음 열 때 한 번 불러온다 (비동기라 렌더 중 setState가 아니다)
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const send = async (path: string, body: unknown, method?: string) => {
    setMsg("");
    const r = await api(path, { body, method });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error || "저장에 실패했습니다."); return false; }
    await load(); return true;
  };

  const saveCite = async () => {
    const sources = f.sources.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const [blogName, ...rest] = l.split(/[,\t|]/); return { blogName: blogName.trim(), postedAgo: rest.join(" ").trim() }; });
    if (await send("/api/blog-check/citations", { ...f, sources })) setF({ ...f, keyword: "", sources: "", ourBlog: "none" });
  };
  const addRefresh = async () => {
    if (await send("/api/blog-check/refresh", { keyword: nk.keyword, variants: nk.variants.split(","), lastPublishedAt: nk.lastPublishedAt })) setNk({ keyword: "", variants: "", lastPublishedAt: "" });
  };
  // 붙여넣기: 한 줄에 "검색어 | 다른 표기1, 표기2 | 마지막 발행일" (탭이나 | 로 구분)
  const addBulk = async () => {
    const items = bulk.split("\n").map((l) => l.replace(/^\|/, "").split(/\t|\|/).map((c) => c.trim())).filter((c) => c[0] && !/^-+$/.test(c[0]) && c[0] !== "검색어")
      .map((c) => ({ keyword: c[0], variants: (c[1] || "").split(",").filter(Boolean), lastPublishedAt: c.find((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)) || "" }));
    if (items.length && (await send("/api/blog-check/refresh", { items }))) setBulk("");
  };
  const saveDaily = async () => { if (await send("/api/blog-check/daily", { rows: [dr] })) setDr({ date: today() }); };
  // CSV: 첫 줄이 머리글이면 이름으로, 아니면 날짜·누적·월·조회수·글수 순서로 읽는다
  const importCsv = async () => {
    const lines = csv.trim().split("\n").map((l) => l.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)|\t/).map((c) => c.replace(/^"|"$/g, "").trim()));
    if (!lines.length) return;
    const names: Record<string, string> = { 날짜: "date", 누적: "citationsTotal", 월: "citationsMonth", 조회: "views", 방문: "visitors", 글: "postCount", 종합: "blogmateTotal" };
    const hasHead = !/^\d{4}/.test(lines[0][0]);
    const head = hasHead ? lines[0].map((h) => Object.entries(names).find(([k]) => h.includes(k))?.[1] || (/A/.test(h) ? "blogmateA" : /B/.test(h) ? "blogmateB" : /C/.test(h) ? "blogmateC" : "")) : ["date", "citationsTotal", "citationsMonth", "views"];
    const rows = lines.slice(hasHead ? 1 : 0).map((c) => { const o: Record<string, string> = {}; head.forEach((h, i) => { if (h && c[i]) o[h] = h === "date" ? c[i].replace(/[./]/g, "-").replace(/-(\d)(?=-|$)/g, "-0$1") : c[i]; }); return o; });
    if (await send("/api/blog-check/daily", { rows })) setCsv("");
  };

  const sortedRefresh = useMemo(() => [...refresh].sort((a, b) => (a.nextDueAt || "9999").localeCompare(b.nextDueAt || "9999")), [refresh]);
  const byKeyword = useMemo(() => {
    const m = new Map<string, Citation[]>();
    cites.forEach((c) => m.set(c.keyword, [...(m.get(c.keyword) || []), c]));
    return [...m.entries()];
  }, [cites]);
  const rivals = useMemo(() => {
    const m = new Map<string, { n: number; kws: Set<string> }>();
    cites.forEach((c) => c.sources.forEach((s) => { const x = m.get(s.blogName) || { n: 0, kws: new Set<string>() }; x.n++; x.kws.add(c.keyword); m.set(s.blogName, x); }));
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 12);
  }, [cites]);
  const days = useMemo(() => [...new Set(cites.map((c) => c.checkedAt))].sort().reverse().slice(0, 6).map((d) => { const l = cites.filter((c) => c.checkedAt === d); return { d, total: l.length, hit: l.filter((c) => c.ourBlog !== "none").length }; }), [cites]);
  const maxRival = Math.max(1, ...rivals.map((r) => r[1].n));
  const td = today();

  return (
    <div>
      <h1 className="mt-8 text-3xl font-bold text-[#eef4fb]">인용 추적</h1>
      <p className="mt-2 text-sm text-[#8a99ad]">AI 브리핑 출처는 자동으로 읽을 수 없어서, 직접 검색해 본 결과를 기록합니다. 갱신할 검색어와 일별 인용수도 여기서 봅니다.</p>
      {msg && <p className="mt-3 rounded-xl bg-[rgba(251,113,133,0.12)] px-4 py-3 text-sm text-[#fb7185]">{msg}</p>}

      {days.length > 0 && (
        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          {days.map((x) => <div key={x.d} className="rounded-2xl border border-[rgba(138,153,173,0.18)] bg-[#131b28] p-4"><p className="text-xs text-[#8a99ad]">{md(x.d)} 확인</p><p className="mt-1 text-2xl font-bold text-[#eef4fb]">{x.hit}<span className="text-base font-medium text-[#8a99ad]"> / {x.total}개 인용</span></p></div>)}
        </div>
      )}

      <div className="mt-5 space-y-5">
        <Card title="갱신 대상 목록" right={<span className="text-xs text-[#8a99ad]">다음 갱신 예정일 순 · 예정일은 마지막 발행 + 10일</span>}>
          {sortedRefresh.length === 0 ? <Empty>아직 갱신 대상 검색어가 없습니다. 아래에서 추가하거나 표를 붙여넣으세요.</Empty> : (
            <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-sm">
              <thead><tr className="border-b border-[rgba(138,153,173,0.18)] text-left text-xs text-[#8a99ad]"><th className="py-2 font-medium">검색어</th><th className="px-2 font-medium">다른 표기</th><th className="px-2 font-medium">인용 확인</th><th className="px-2 font-medium">마지막 발행일</th><th className="px-2 font-medium">다음 갱신 예정</th><th /></tr></thead>
              <tbody>{sortedRefresh.map((r) => {
                const due = !!r.nextDueAt && r.nextDueAt <= td;
                return (
                  <tr key={r.id} className="border-b border-[rgba(138,153,173,0.1)]">
                    <td className="py-2.5 font-semibold text-[#eef4fb]">{r.keyword}</td>
                    <td className="px-2 text-xs text-[#8a99ad]">{(r.variants || []).join(", ")}</td>
                    <td className="px-2" style={{ color: !r.citationStatus ? C.faint : r.citationStatus === "없음" ? C.bad : C.good }}>{r.citationStatus || "미확인"}{r.citationCheckedAt && <span className="ml-1 text-xs text-[#56657a]">{md(r.citationCheckedAt)}</span>}</td>
                    <td className="px-2"><input aria-label={`${r.keyword} 마지막 발행일`} type="date" className={`${inputCls} !w-40 !py-1.5`} defaultValue={r.lastPublishedAt || ""} onBlur={(e) => e.target.value !== (r.lastPublishedAt || "") && send("/api/blog-check/refresh", { id: r.id, lastPublishedAt: e.target.value }, "PATCH")} /></td>
                    <td className="whitespace-nowrap px-2 font-semibold" style={{ color: due ? C.warn : "#eef4fb" }}>{r.nextDueAt ? `${md(r.nextDueAt)}${due ? " · 갱신할 때" : ""}` : "–"}</td>
                    <td className="whitespace-nowrap pl-2 text-right">
                      <button type="button" className="mr-3 text-xs font-semibold text-[#22d3ee]" onClick={() => setF({ ...f, keyword: r.keyword })}>인용 확인 입력</button>
                      <button type="button" className="text-xs text-[#8a99ad] hover:text-[#fb7185]" onClick={() => send("/api/blog-check/refresh", { id: r.id, remove: true }, "PATCH")}>삭제</button>
                    </td>
                  </tr>
                );
              })}</tbody></table></div>
          )}
          <div className="mt-4 grid gap-2 md:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_minmax(0,1fr)_auto]">
            <input id="r-kw" className={inputCls} placeholder="검색어" value={nk.keyword} onChange={(e) => setNk({ ...nk, keyword: e.target.value })} aria-label="검색어" />
            <input id="r-var" className={inputCls} placeholder="다른 표기 (쉼표로 구분)" value={nk.variants} onChange={(e) => setNk({ ...nk, variants: e.target.value })} aria-label="다른 표기" />
            <input id="r-last" type="date" className={inputCls} value={nk.lastPublishedAt} onChange={(e) => setNk({ ...nk, lastPublishedAt: e.target.value })} aria-label="마지막 발행일" />
            <button type="button" className={btnCls} disabled={!nk.keyword.trim()} onClick={addRefresh}>추가</button>
          </div>
          <details className="mt-3 text-sm text-[#8a99ad]"><summary className="cursor-pointer">표를 한꺼번에 붙여넣기</summary>
            <textarea id="r-bulk" rows={5} className={`${inputCls} mt-2`} value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={"한 줄에 하나: 검색어 | 다른 표기1, 표기2 | 2026-12-10\n시트나 마크다운 표를 그대로 붙여도 됩니다."} aria-label="갱신 대상 붙여넣기" />
            <button type="button" className={`${btnGhostCls} mt-2`} disabled={!bulk.trim()} onClick={addBulk}>붙여넣은 목록 저장</button>
          </details>
        </Card>

        <div className="grid items-start gap-5 lg:grid-cols-2">
          <Card title="인용 확인 입력">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs text-[#8a99ad]">검색어<input id="c-kw" className={`${inputCls} mt-1`} value={f.keyword} onChange={(e) => setF({ ...f, keyword: e.target.value })} list="kw-list" /></label>
              <datalist id="kw-list">{refresh.map((r) => <option key={r.id} value={r.keyword} />)}</datalist>
              <label className="text-xs text-[#8a99ad]">확인 날짜<input id="c-date" type="date" className={`${inputCls} mt-1`} value={f.checkedAt} onChange={(e) => setF({ ...f, checkedAt: e.target.value })} /></label>
              <label className="text-xs text-[#8a99ad]">AI 브리핑 표시
                <select id="c-shown" className={`${inputCls} mt-1`} value={f.briefingShown ? "y" : "n"} onChange={(e) => setF({ ...f, briefingShown: e.target.value === "y" })}><option value="y">표시됨</option><option value="n">표시 안 됨</option></select></label>
              <label className="text-xs text-[#8a99ad]">우리 블로그
                <select id="c-our" className={`${inputCls} mt-1`} value={f.ourBlog} onChange={(e) => setF({ ...f, ourBlog: e.target.value })}>{Object.entries(OUR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            </div>
            <label className="mt-3 block text-xs text-[#8a99ad]">출처 블로그 (한 줄에 하나: 블로그 이름, 글 날짜)
              <textarea id="c-src" rows={4} className={`${inputCls} mt-1`} value={f.sources} onChange={(e) => setF({ ...f, sources: e.target.value })} placeholder={"예) 테크노트, 3일 전"} /></label>
            <button type="button" className={`${btnCls} mt-3`} disabled={!f.keyword.trim()} onClick={saveCite}>기록 저장</button>
          </Card>

          <Card title="자주 나오는 경쟁 블로그">
            {rivals.length === 0 ? <Empty>인용 확인을 기록하면 출처에 반복해서 나오는 블로그가 여기에 모입니다.</Empty> : rivals.map(([name, x]) => (
              <div key={name} className="grid grid-cols-[minmax(0,8em)_minmax(0,1fr)_auto] items-center gap-3 py-1.5 text-sm">
                <span className="truncate text-[#eef4fb]">{name}</span>
                <div className="h-2.5 overflow-hidden rounded-full bg-[#1a2333]"><div className="h-full rounded-full bg-[#22d3ee]" style={{ width: `${(x.n / maxRival) * 100}%` }} /></div>
                <span className="text-xs text-[#8a99ad]">{x.n}회 · 검색어 {x.kws.size}개</span>
              </div>
            ))}
          </Card>
        </div>

        <Card title="검색어별 확인 이력">
          {byKeyword.length === 0 ? <Empty>아직 인용 확인 기록이 없습니다.</Empty> : (
            <ul className="divide-y divide-[rgba(138,153,173,0.14)]">
              {byKeyword.map(([kw, list]) => (
                <li key={kw} className="py-2.5">
                  <button type="button" className="flex w-full flex-wrap items-center gap-2 text-left" aria-expanded={openKw === kw} onClick={() => setOpenKw(openKw === kw ? "" : kw)}>
                    <span className="mr-2 font-semibold text-[#eef4fb]">{kw}</span>
                    {list.slice(0, 10).map((c) => <span key={c.id} title={OUR[c.ourBlog]} className="rounded-md px-2 py-0.5 text-xs font-bold" style={{ background: c.ourBlog === "none" ? "rgba(251,113,133,0.15)" : "rgba(52,211,153,0.18)", color: c.ourBlog === "none" ? C.bad : C.good }}>{md(c.checkedAt)} {c.ourBlog === "none" ? (c.briefingShown ? "빠짐" : "브리핑 없음") : "인용"}</span>)}
                  </button>
                  {openKw === kw && (
                    <ul className="mt-2 space-y-1.5 pl-1 text-sm text-[#8a99ad]">
                      {list.map((c) => <li key={c.id} className="flex flex-wrap justify-between gap-2"><span>{c.checkedAt} · {OUR[c.ourBlog]}{c.sources.length > 0 && <> · 출처: {c.sources.map((s) => s.blogName + (s.postedAgo ? `(${s.postedAgo})` : "")).join(", ")}</>}</span>
                        <button type="button" className="text-xs hover:text-[#fb7185]" onClick={async () => { await api(`/api/blog-check/citations?id=${c.id}`, { method: "DELETE" }); load(); }}>삭제</button></li>)}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="grid items-start gap-5 lg:grid-cols-2">
          <Card title="일별 인용수와 방문자"><Lines rows={daily} series={[{ key: "citationsTotal", label: "누적 인용수", color: C.cyan }]} />
            <div className="mt-3"><Lines rows={daily} series={[{ key: "citationsMonth", label: "월 인용수", color: C.good }, { key: "visitors", label: "방문자 수", color: C.cyan }, { key: "views", label: "조회수", color: C.warn }]} /></div></Card>
          <Card title={admin ? "우리 점수와 블로그메이트 점수" : "블로그 점수 추이"}>
            <Lines rows={daily} series={[{ key: "ourChannelScore", label: "종합", color: C.cyan }, { key: "ourA", label: "A 지수", color: C.good }, { key: "ourB", label: "B 지수", color: C.warn }, ...(admin ? [{ key: "blogmateTotal" as const, label: "블로그메이트 종합", color: C.cyan, dash: true }, { key: "blogmateA" as const, label: "블로그메이트 A", color: C.good, dash: true }, { key: "blogmateB" as const, label: "블로그메이트 B", color: C.warn, dash: true }] : [])]} />
            <p className="mt-2 text-xs text-[#56657a]">점수는 블로그 분석을 돌린 날 자동으로 기록됩니다.{admin ? " 블로그메이트 점수는 아래에 직접 넣습니다(관리자 전용)." : ""}</p></Card>
        </div>

        <Card title="일별 기록">
          <div id="daily-auto-note" className="rounded-xl border border-[rgba(34,211,238,0.24)] bg-[rgba(34,211,238,0.06)] p-4 text-[13px] leading-relaxed text-[#c8d3e0]">
            <p className="font-bold text-[#eef4fb]">매일 0시 10분에 전날 수치가 자동으로 기록됩니다</p>
            <p className="mt-1">방문자 수, 글 수, 이웃 수를 전날 확정값으로 남깁니다. 메이트로 선정된 블로그는 인용수도 함께 기록됩니다. 자정에 하루 수치가 새로 시작되기 때문에, 자정이 지난 뒤 전날 값을 읽어 정확한 하루치를 남깁니다.</p>
            {myBlog === "" ? <p className="mt-1 text-[#fbbf24]">아직 내 블로그가 정해지지 않아 자동 기록이 꺼져 있습니다. <BcLink href="/blog-check/posts" className="underline">내 글 관리</BcLink>에서 블로그를 한 번 불러오면 켜집니다.</p>
              : myBlog ? <p className="mt-1 text-xs text-[#8a99ad]">기록하는 블로그: {myBlog}</p> : null}
          </div>
          <p className="mb-2 mt-4 text-sm font-bold text-[#eef4fb]">직접 넣는 값</p>
          <p className="mb-3 text-xs leading-relaxed text-[#8a99ad]">인용수(메이트가 아닌 블로그)와 조회수는 네이버가 로그인한 본인의 통계 화면에만 보여 줘서 자동으로 읽을 수 없습니다. 기록해 두고 싶을 때만 넣으세요.</p>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <label className="text-xs text-[#8a99ad]">날짜<input id="d-date" type="date" className={`${inputCls} mt-1`} value={dr.date || ""} onChange={(e) => setDr({ ...dr, date: e.target.value })} /></label>
            {[...MANUAL_COLS, ...(admin ? BM_COLS : [])].map(([k, l]) => <label key={k} className="text-xs text-[#8a99ad]">{l}{BM_COLS.some(([b]) => b === k) ? " (관리자)" : ""}<input id={`d-${k}`} type="number" step="any" className={`${inputCls} mt-1`} value={dr[k] || ""} onChange={(e) => setDr({ ...dr, [k]: e.target.value })} /></label>)}
          </div>
          <button type="button" className={`${btnCls} mt-3`} onClick={saveDaily}>저장</button>
          <details className="mt-3 text-sm text-[#8a99ad]"><summary className="cursor-pointer">시트에서 CSV로 가져오기</summary>
            <textarea id="d-csv" rows={5} className={`${inputCls} mt-2`} value={csv} onChange={(e) => setCsv(e.target.value)} placeholder={"시트에서 복사한 내용을 붙여넣으세요.\n머리글이 없으면 날짜, 누적 인용수, 월 인용수, 조회수 순서로 읽습니다."} aria-label="CSV 붙여넣기" />
            <button type="button" className={`${btnGhostCls} mt-2`} disabled={!csv.trim()} onClick={importCsv}>가져오기</button>
          </details>
          {hist.hidden > 0 && <p id="daily-hidden" className="mt-4 rounded-xl border border-[rgba(34,211,238,0.28)] bg-[rgba(34,211,238,0.06)] px-4 py-3 text-[13px] text-[#c8d3e0]">지금 요금제는 최근 {hist.days}일 기록까지 보여 드립니다. 그보다 오래된 기록 {hist.hidden}일 치는 지워지지 않고 보관되어 있으며, 요금제를 올리면 다시 보입니다. <BcLink href="/blog-check/plan" className="font-semibold text-[#22d3ee] underline">요금제 보기</BcLink></p>}
          {daily.length > 0 && (() => {
            const cols = [...AUTO_COLS, ...MANUAL_COLS, ...(admin ? BM_COLS : [])];
            const toCsv = () => downloadText(`포스트핏_일별기록_${today()}.csv`, [["날짜", ...cols.map(([, l]) => l), "블로그 점수"].join(","), ...daily.map((r) => [r.date, ...cols.map(([k]) => (typeof r[k] === "number" ? r[k] : "")), r.ourChannelScore ?? ""].join(","))].join("\n"));
            return (<>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button id="daily-csv" type="button" className={btnGhostCls} disabled={!plan.can(CSV_PLAN)} onClick={toCsv}>기록 CSV 내려받기 ({daily.length}일)</button>
                <PlanTag need={CSV_PLAN} />{!plan.can(CSV_PLAN) && <BcLink href="/blog-check/plan" className="text-xs text-[#22d3ee] underline">요금제 보기</BcLink>}
              </div>
              <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[640px] text-sm">
                <thead><tr className="border-b border-[rgba(138,153,173,0.18)] text-left text-xs text-[#8a99ad]"><th className="py-2 font-medium">날짜</th>{cols.map(([k, l]) => <th key={k} className="px-2 text-right font-medium">{l.replace("블로그메이트 ", "BM ")}</th>)}<th className="px-2 text-right font-medium">블로그 점수</th></tr></thead>
                <tbody>{[...daily].reverse().slice(0, 14).map((r) => <tr key={r.date} className="border-b border-[rgba(138,153,173,0.1)]"><td className="py-2 text-[#8a99ad]">{md(r.date)}</td>{cols.map(([k]) => <td key={k} className="px-2 text-right tabular-nums text-[#eef4fb]">{typeof r[k] === "number" ? (r[k] as number).toLocaleString() : "–"}</td>)}<td className="px-2 text-right tabular-nums text-[#22d3ee]">{r.ourChannelScore ?? "–"}</td></tr>)}</tbody></table></div>
            </>);
          })()}
        </Card>
      </div>
    </div>
  );
}
