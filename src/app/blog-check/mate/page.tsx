"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { btnCls, btnGhostCls, Card, Empty, inputCls, SelectionTiming, useAccess, useApi, PageHead } from "@/components/blog-check/ui";
import { MATE_TOPICS, normalizeMateTopic } from "@/lib/blog-check/mate-topics";
import { bookmarkletCode, parseMonthPair } from "@/lib/blog-check/ours-button";

interface OursExtra { approx?: boolean; monthly?: { month: number; count: number } | null; basis?: { month: number; count: number } | null }
const short = (n: number) => (n >= 1e8 ? `${+(n / 1e8).toFixed(1)}억` : n >= 1e4 ? `${+(n / 1e4).toFixed(1)}만` : n >= 1e3 ? `${+(n / 1e3).toFixed(1)}천` : String(n));

interface Mate { nickname: string; blogId: string; citationsTotal: number; topic?: string; image?: string; influencer?: boolean; isNew?: boolean }
const ALL = "전체";
interface MateHistory { topic: string; covered: string[]; sel: Record<string, string[]>; influencers: string[]; notedAt?: string }
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : Math.round((s[s.length / 2 - 1] + s[s.length / 2]) / 2)) : 0; };
interface MateList { id: string; month: string; topic: string; mates: Mate[]; ours?: number | null; source?: string; collectedAt?: string; prev?: { collectedAt?: string | null; ranks: Record<string, number> } | null; rawFirst?: string | null }

/** 붙여넣은 표에서 닉네임, 아이디, 누적 인용수를 읽는다. 각 줄에서 가장 큰 숫자가 인용수다. */
function parsePaste(t: string): Mate[] {
  const out: Mate[] = [];
  t.split("\n").forEach((raw) => {
    const l = raw.trim();
    if (!l) return;
    const nums = (l.match(/\d{1,3}(?:,\d{3})+|\d+/g) || []).map((n) => Number(n.replace(/,/g, "")));
    if (!nums.length) return;
    const c = Math.max(...nums);
    if (c < 100) return;
    const id = l.match(/(?:blog\.naver\.com\/)?\b([a-z][a-z0-9_-]{2,29})\b/i)?.[1] || "";
    const nick = (id ? l.replace(id, " ") : l).replace(/\d{1,3}(?:,\d{3})+|\d+/g, " ").replace(/blog\.naver\.com\/?/, " ").replace(/[|\t,]+/g, " ").replace(/\bNew\b|[▲▼△▽-]/gi, " ").replace(/\s+/g, " ").trim();
    out.push({ nickname: nick || id || "(이름 없음)", blogId: id, citationsTotal: c });
  });
  return out.sort((a, b) => b.citationsTotal - a.citationsTotal);
}
/** 끝 달을 포함해 거꾸로 n달 (YYYY-MM, 오래된 달부터) */
const lastMonths = (end: string, n: number) => Array.from({ length: n }, (_, i) => { const d = new Date(Date.UTC(Number(end.slice(0, 4)), Number(end.slice(5)) - 1 - (n - 1 - i), 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; });
const AVATAR_BG = ["#0e7490", "#7c3aed", "#b45309", "#be185d", "#15803d", "#1d4ed8"];
/** 프로필 사진. 사진 주소가 없거나 못 불러오면 닉네임 첫 글자를 색 동그라미에 넣는다. */
function Avatar({ src, name }: { src?: string; name: string }) {
  const [bad, setBad] = useState(false);
  const ch = [...name.trim()][0] || "?";
  const bg = AVATAR_BG[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_BG.length];
  if (src && !bad) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" width={28} height={28} loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} className="h-7 w-7 shrink-0 rounded-full border border-[rgba(138,153,173,0.3)] object-cover" />;
  }
  return <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white" style={{ background: bg }}>{ch}</span>;
}
const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };

export default function MatePage() {
  const api = useApi();
  const { admin } = useAccess();
  const [lists, setLists] = useState<MateList[]>([]);
  // 명단을 받아 오기 전에는 "명단 없음"이라고 말하지 않는다
  const [listsReady, setListsReady] = useState(false);
  const [hists, setHists] = useState<MateHistory[]>([]);
  const [histText, setHistText] = useState("");
  const [histMsg, setHistMsg] = useState("");
  const [cur, setCur] = useState("");
  const [month, setMonth] = useState(thisMonth());
  const [topic, setTopic] = useState<string>("IT/테크");
  const [paste, setPaste] = useState("");
  const [ours, setOurs] = useState("");
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const [autoMsg, setAutoMsg] = useState("");
  const [diag, setDiag] = useState("");
  const [oursNote, setOursNote] = useState("");
  const [help, setHelp] = useState(false);
  const [debug, setDebug] = useState(false);
  const [probe, setProbe] = useState("");
  const markRef = useRef<HTMLAnchorElement>(null);
  const [extra, setExtra] = useState<OursExtra>({});
  const saveOurs = async (v: string, source: "button" | "manual", more: OursExtra = {}) => {
    const n = Number(v);
    if (!v || !Number.isFinite(n) || n < 0) return;
    try {
      const r = await api("/api/blog-check/ours", { body: { citationsTotal: n, source, ...more } });
      setExtra(more);
      setOursNote(r.ok ? `${n.toLocaleString()} 저장됨 (오늘 날짜)` : "저장에 실패했습니다.");
    } catch { setOursNote("저장에 실패했습니다."); }
  };
  // React는 javascript: 주소를 막으므로 단추 주소는 화면이 뜬 뒤 직접 넣는다
  useEffect(() => { if (help && markRef.current) markRef.current.setAttribute("href", bookmarkletCode(window.location.origin)); }, [help]);

  const load = async (pick?: string) => {
    try {
      const j = await (await api("/api/blog-check/mates")).json();
      const ls: MateList[] = (j.lists || []).map((l: MateList) => ({ ...l, topic: normalizeMateTopic(l.topic) }));
      setLists(ls);
      setHists((j.histories || []).map((h: MateHistory) => ({ ...h, topic: normalizeMateTopic(h.topic) })));
      if (pick) setCur(pick);
    } catch { /* 명단 없이도 화면은 뜬다 */ } finally { setListsReady(true); }
  };
  useEffect(() => {
    // 블로그 분석에서 판별한 주제를 먼저 보여 준다
    try { const t = localStorage.getItem("blogcheck-mate-topic"); if (t && (MATE_TOPICS as readonly string[]).includes(t)) setTopic(t); } catch { /* 무시 */ }
    try { const o = localStorage.getItem("blogcheck-ours"); if (o) setOurs(o); } catch { /* 무시 */ }
    // 즐겨찾기 단추로 넘어온 숫자가 있으면 저장하고, 없으면 마지막으로 저장한 값을 불러온다
    const q = new URLSearchParams(window.location.search).get("ours");
    if (q && /^\d{1,12}$/.test(q)) {
      setOurs(q);
      try { localStorage.setItem("blogcheck-ours", q); } catch { /* 무시 */ }
      window.history.replaceState(null, "", window.location.pathname);
      const sp = new URLSearchParams(window.location.search);
      saveOurs(q, "button", { approx: sp.get("approx") === "1", monthly: parseMonthPair(sp.get("m")), basis: parseMonthPair(sp.get("b")) });
    } else {
      api("/api/blog-check/ours").then((r) => r.json()).then((j) => {
        if (j.latest?.citationsTotal != null) { setOurs(String(j.latest.citationsTotal)); setOursNote(`${j.latest.date} 기록`); setExtra({ approx: j.latest.approx, monthly: j.latest.monthly, basis: j.latest.basis }); }
      }).catch(() => { /* 기록이 없어도 화면은 뜬다 */ });
    }
    setDebug(new URLSearchParams(window.location.search).get("debug") === "1");
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [view, setView] = useState<"list" | "stats">("list");
  // "전체"는 달마다 모든 주제의 명단을 합쳐 하나의 순위로 만든다
  const allLists = useMemo<MateList[]>(() => [...new Set(lists.map((l) => l.month))].map((mo) => {
    const seen = new Map<string, Mate>();
    lists.filter((l) => l.month === mo).forEach((l) => l.mates.forEach((m) => { const k = m.blogId || `${l.topic}/${m.nickname}`; const o = seen.get(k); if (!o || o.citationsTotal < m.citationsTotal) seen.set(k, { ...m, topic: l.topic }); }));
    return { id: `all_${mo}`, month: mo, topic: ALL, mates: [...seen.values()] };
  }), [lists]);
  const ofTopic = (topic === ALL ? allLists : lists.filter((l) => l.topic === topic)).sort((x, y) => y.month.localeCompare(x.month));
  const TOPICS = [ALL, ...MATE_TOPICS];
  const move = (d: number) => { const i = TOPICS.indexOf(topic); setTopic(TOPICS[(i + d + TOPICS.length) % TOPICS.length]); setCur(""); };
  const list = ofTopic.find((l) => l.id === cur) || ofTopic[0];
  const prev = list && ofTopic.filter((l) => l.month < list.month)[0];
  const months = list ? lastMonths(list.month, 6) : [];
  // 우리가 모은 명단이 없는 달은 손으로 넣은 참고 이력으로 채운다
  const histOf = (t?: string) => hists.find((h) => h.topic === t);
  const collected = (mo: string, t?: string) => lists.some((l) => l.month === mo && (!t || l.topic === t));
  const selectedIn = (m: Mate, mo: string) => {
    const t = topic === ALL ? m.topic : list?.topic;
    if (collected(mo, t)) return lists.some((l) => l.month === mo && l.topic === t && l.mates.some((x) => x.blogId && x.blogId === m.blogId));
    const h = histOf(t);
    return h && h.covered.includes(mo) ? (h.sel[m.blogId] || []).includes(mo) : null; // null = 자료 없음
  };
  const isInfluencer = (m: Mate) => m.influencer || !!histOf(topic === ALL ? m.topic : list?.topic)?.influencers.includes(m.blogId);
  const curHist = histOf(list?.topic);
  const saveHist = async () => {
    setHistMsg("저장 중…");
    try {
      const r = await api("/api/blog-check/mates/history", { body: { topic, text: histText, from: 6, to: 12, year: Number((list?.month || thisMonth()).slice(0, 4)) } });
      const j = await r.json();
      setHistMsg(r.ok ? `${j.count}명 저장 (인플루언서 ${j.influencers}명)` : j.error || "실패");
      if (r.ok) await load();
    } catch (e) { setHistMsg(e instanceof Error ? e.message : "실패"); }
  };
  // 등락 기준: 지난달 명단이 있으면 그것, 없으면 같은 달의 직전 수집
  const prevRanks = useMemo<Record<string, number> | null>(() => {
    if (prev) return Object.fromEntries([...prev.mates].sort((a, b) => b.citationsTotal - a.citationsTotal).filter((m) => m.blogId).map((m, i) => [m.blogId, i + 1]));
    return list?.prev?.ranks && Object.keys(list.prev.ranks).length ? list.prev.ranks : null;
  }, [prev, list]);
  const prevLabel = prev ? `${Number(prev.month.slice(5))}월 명단 대비` : list?.prev?.collectedAt ? `${new Date(list.prev.collectedAt).toLocaleDateString("ko-KR")} 수집 대비` : "";
  const stats = useMemo(() => (list ? lists.filter((l) => l.month === list.month).map((l) => { const c = l.mates.map((m) => m.citationsTotal); return { topic: l.topic, count: c.length, top: Math.max(0, ...c), mid: median(c), cut: c.length ? Math.min(...c) : 0, first: [...l.mates].sort((a, b) => b.citationsTotal - a.citationsTotal)[0]?.nickname || "" }; }).sort((a, b) => b.mid - a.mid) : []), [list, lists]);
  const oursN = Number(ours) || 0;
  const rows = useMemo(() => {
    if (!list) return [];
    const base = [...list.mates].sort((a, b) => b.citationsTotal - a.citationsTotal).map((m, i) => ({ ...m, rank: i + 1, us: false }));
    if (!oursN) return base;
    const at = base.filter((m) => m.citationsTotal > oursN).length;
    return [...base.slice(0, at), { nickname: "우리 블로그 (예상)", blogId: "", citationsTotal: oursN, rank: at + 1, us: true }, ...base.slice(at)];
  }, [list, oursN]);
  const cut = list?.mates.length ? Math.min(...list.mates.map((m) => m.citationsTotal)) : 0;
  const preview = parsePaste(paste);

  const save = async () => {
    setMsg("");
    const r = await api("/api/blog-check/mates", { body: { month, topic, mates: preview, ours: oursN || null } });
    const j = await r.json();
    if (!r.ok) { setMsg(j.error || "저장에 실패했습니다."); return; }
    setPaste(""); setOpen(false); await load(j.id);
  };
  const collect = async (all: boolean) => {
    setBusy(all ? "all" : "one"); setAutoMsg(""); setDiag("");
    try {
      const r = await api("/api/blog-check/mates/collect", { body: { month, topic, all } });
      const j = await r.json();
      if (!r.ok) { setAutoMsg(j.error || "가져오기에 실패했습니다."); return; }
      const rs: { topic: string; ok: boolean; id?: string; count: number; reason?: string; topicNameSeen?: string | null; debug?: unknown }[] = j.results || [];
      const ok = rs.filter((x) => x.ok);
      const bad = rs.filter((x) => !x.ok);
      setAutoMsg(`${ok.length}개 주제 ${ok.reduce((n, x) => n + x.count, 0)}명을 가져왔습니다.${bad.length ? ` 실패 ${bad.length}개: ${bad[0].reason}` : ""}`);
      if (bad.length) setDiag(JSON.stringify(bad[0], null, 1));
      await load(ok.find((x) => x.topic === topic)?.id);
    } catch (e) { setAutoMsg(e instanceof Error ? e.message : "가져오기에 실패했습니다."); } finally { setBusy(""); }
  };
  const change = (m: Mate, rank: number) => {
    const newTag = <span title="이번 달 처음 선정" className="rounded bg-[rgba(34,211,238,0.14)] px-1.5 py-0.5 text-[11px] font-bold text-[#22d3ee]">NEW</span>;
    if (m.isNew) return newTag; // 네이버 명단의 "새로 선정" 표시
    if (!prevRanks || !m.blogId) return <span className="text-[#56657a]">·</span>;
    const was = prevRanks[m.blogId];
    if (!was) return <span className="rounded bg-[rgba(34,211,238,0.14)] px-1.5 py-0.5 text-[11px] font-bold text-[#22d3ee]">NEW</span>;
    const diff = was - rank;
    return diff === 0 ? <span className="text-[#56657a]">–</span> : <span className="text-xs font-bold" style={{ color: diff > 0 ? "#34d399" : "#fb7185" }} title={`이전 ${was}위`}>{diff > 0 ? "▲" : "▼"} {Math.abs(diff)}</span>;
  };
  const runProbe = async () => {
    setProbe("시험 중…");
    try {
      const d = new Date(); d.setMonth(d.getMonth() - 1);
      const last = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const j = await (await api("/api/blog-check/mates/collect", { body: { month: last, topic: topic === ALL ? "IT/테크" : topic, probe: true } })).json();
      setProbe(JSON.stringify(j, null, 1));
    } catch (e) { setProbe(e instanceof Error ? e.message : "실패"); }
  };

  return (
    <div>
      <PageHead title="메이트 분석" desc="선정된 블로그를 누적 인용수 순으로 보고, 우리 블로그가 지금 몇 위쯤인지 끼워 넣어 봅니다. 네이버 공식 순위가 아니라 공개된 인용수를 정렬한 목록입니다." />

      <div className="mt-5 flex flex-wrap items-end gap-3">
        <div className="text-xs text-[#8a99ad]">주제
          <div className="mt-1 flex items-center gap-1.5">
            <button type="button" aria-label="이전 주제" className={`${btnGhostCls} !px-3`} onClick={() => move(-1)}>‹</button>
            <select id="mate-topic-sel" aria-label="주제" className={`${inputCls} min-w-[10em]`} value={topic} onChange={(e) => { setTopic(e.target.value); setCur(""); }}>
              <option value={ALL}>전체 (모든 주제 합친 순위)</option>
              {MATE_TOPICS.map((t) => <option key={t} value={t}>{t}{!listsReady || lists.some((l) => l.topic === t) ? "" : " (명단 없음)"}</option>)}
            </select>
            <button type="button" aria-label="다음 주제" className={`${btnGhostCls} !px-3`} onClick={() => move(1)}>›</button>
          </div>
        </div>
        <label className="text-xs text-[#8a99ad]">선정 월
          <select id="mate-list" className={`${inputCls} mt-1 min-w-[9em]`} value={list?.id || ""} onChange={(e) => setCur(e.target.value)}>
            {ofTopic.length === 0 && <option value="">{listsReady ? "없음" : "불러오는 중"}</option>}
            {ofTopic.map((l) => <option key={l.id} value={l.id}>{l.month} ({l.mates.length}명)</option>)}
          </select></label>
        <label className="text-xs text-[#8a99ad]">우리 블로그 누적 인용수
          <input id="mate-ours" type="number" min={0} className={`${inputCls} mt-1 !w-44`} value={ours} onChange={(e) => { setOurs(e.target.value); try { localStorage.setItem("blogcheck-ours", e.target.value); } catch { /* 무시 */ } }} onBlur={(e) => saveOurs(e.target.value, "manual")} />
          {oursNote && <span className="mt-1 block text-[11px] text-[#56657a]">{oursNote}</span>}</label>
        {admin && <><button type="button" className={btnCls} disabled={!!busy || topic === ALL} onClick={() => collect(false)}>{busy === "one" ? "가져오는 중…" : "이 주제 자동 가져오기"}</button>
        <button type="button" className={btnGhostCls} disabled={!!busy} onClick={() => collect(true)}>{busy === "all" ? "가져오는 중…" : "전체 주제 가져오기"}</button>
        <button type="button" className={btnGhostCls} onClick={() => setOpen((v) => !v)}>{open ? "붙여넣기 닫기" : "명단 붙여넣기"}</button></>}
      </div>
      <button type="button" className="mt-3 text-xs text-[#22d3ee] underline-offset-2 hover:underline" onClick={() => setHelp((v) => !v)}>{help ? "인용수 가져오기 단추 닫기" : "우리 블로그 인용수를 버튼 한 번으로 가져오기"}</button>
      {help && (
        <Card className="mt-3" title="인용수 가져오기 단추">
          <ol className="list-decimal space-y-1.5 pl-5 text-sm text-[#c8d3e0]">
            <li>아래 단추를 브라우저 <b className="text-[#eef4fb]">즐겨찾기 막대</b>로 끌어다 놓습니다. (막대가 안 보이면 Cmd+Shift+B)</li>
            <li>네이버에 로그인한 상태로 내 블로그 홈을 열고, 프로필 아래 <b className="text-[#eef4fb]">인용</b> 배지를 눌러 팝업을 띄웁니다. (팝업을 띄워야 월별 수치도 함께 읽습니다)</li>
            <li>즐겨찾기 막대의 단추를 누르면 이 화면이 새 탭으로 열리면서 숫자가 오늘 날짜로 저장됩니다.</li>
          </ol>
          <p className="mt-3"><a ref={markRef} href="#" onClick={(e) => e.preventDefault()} className="inline-block cursor-grab rounded-lg border border-[#22d3ee] px-4 py-2 text-sm font-bold text-[#22d3ee]">인용수 가져오기</a></p>
          <p className="mt-3 text-xs text-[#56657a]">단추는 화면에 보이는 글자에서 숫자 하나만 읽습니다. 로그인 정보는 읽거나 보내지 않습니다. 네이버가 만·천 단위로 줄여 보여 주므로 저장되는 값은 어림수입니다.</p>
        </Card>
      )}
      {(extra.approx || extra.monthly || extra.basis) && (
        <p className="mt-3 text-xs text-[#8a99ad]">
          {extra.monthly && <>{extra.monthly.month}월 인용수 <b className="text-[#eef4fb]">{short(extra.monthly.count)}</b> · </>}
          {extra.basis && <>{extra.basis.month}월 인용수(선정 기준) <b className="text-[#eef4fb]">{short(extra.basis.count)}</b> · </>}
          {extra.approx && "네이버가 만·천 단위로 줄여 보여 주는 값이라 어림수입니다."}
        </p>
      )}
      {autoMsg && <p className="mt-3 text-sm text-[#c8d3e0]">{autoMsg}</p>}
      {diag && (
        <div className="mt-2">
          <p className="text-xs text-[#fbbf24]">아래 기록을 그대로 복사해 보내 주시면 주소와 형식을 맞출 수 있습니다. 공개 화면의 자료만 담겨 있습니다.</p>
          <textarea readOnly rows={8} className={`${inputCls} mt-1 font-mono text-xs`} value={diag} aria-label="가져오기 기록" onFocus={(e) => e.currentTarget.select()} />
        </div>
      )}

      {debug && admin && (
        <div className="mt-3">
          <button type="button" className={btnGhostCls} onClick={runProbe}>지난 달 명단 주소 시험</button>
          <div className="mt-3">
            <textarea id="mate-hist" rows={3} className={`${inputCls} font-mono text-xs`} value={histText} onChange={(e) => setHistText(e.target.value)} placeholder="지난 달 선정 이력 (6~12월): 아이디:6,7,12 또는 아이디:6,7,12:I" aria-label="선정 이력" />
            <button id="mate-hist-save" type="button" className={`${btnGhostCls} mt-2`} disabled={!histText.trim() || topic === ALL} onClick={saveHist}>{topic} 이력 저장</button> <span id="mate-hist-msg" className="text-xs text-[#8a99ad]">{histMsg}</span>
          </div>
          <pre id="mate-debug" className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-[#0f1620] p-4 text-xs text-[#c8d3e0]">{JSON.stringify({ rawFirst: list?.rawFirst ?? null, prevAt: list?.prev?.collectedAt ?? null }, null, 1)}{"\n"}{probe}</pre>
        </div>
      )}
      {open && (
        <Card className="mt-5" title="명단 붙여넣기 가져오기">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-[#8a99ad]">선정 월<input id="mate-month" type="month" className={`${inputCls} mt-1`} value={month} onChange={(e) => setMonth(e.target.value)} /></label>
            <p className="self-end pb-2.5 text-sm text-[#c8d3e0]">위에서 고른 주제 <b className="text-[#eef4fb]">{topic}</b>의 명단으로 저장합니다.</p>
          </div>
          <textarea id="mate-paste" rows={8} className={`${inputCls} mt-3`} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={"표를 복사해 그대로 붙여넣으세요.\n한 줄에 한 블로그: 닉네임, 아이디, 누적 인용수"} aria-label="메이트 명단" />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="button" className={btnCls} disabled={!preview.length || topic === ALL} onClick={save}>{preview.length}명 저장</button>
            <span className="text-xs text-[#56657a]">각 줄에서 가장 큰 숫자를 누적 인용수로, 영문 아이디를 블로그 아이디로 읽습니다.</span>
            {msg && <span className="text-sm text-[#fb7185]">{msg}</span>}
          </div>
        </Card>
      )}

      <SelectionTiming className="mt-5" />

      <div className="mt-6">
        {!list ? <Empty>{listsReady ? `${topic} 주제는 아직 저장된 명단이 없습니다. 명단은 매일 자동으로 모읍니다.` : "메이트 명단을 불러오는 중입니다."}</Empty> : (
          <>
            {oursN > 0 && (
              <div className="mb-5 grid gap-3 sm:grid-cols-3">
                {[["지금 선정된다면 예상 순위", `${rows.find((r) => r.us)?.rank}위`, `${list.mates.length + 1}명 중`], ["선정선까지 남은 인용수", oursN >= cut ? "통과" : (cut - oursN).toLocaleString(), `${list.mates.length}위 ${cut.toLocaleString()}`], ["1위와의 차이", `${Math.round((rows[0]?.citationsTotal || 0) / oursN).toLocaleString()}배`, rows[0]?.nickname || ""]].map(([k, v, s]) => (
                  <div key={k} className="rounded-2xl border border-[rgba(138,153,173,0.18)] bg-[#131b28] p-4"><p className="text-xs text-[#8a99ad]">{k}</p><p className="mt-1 text-2xl font-bold text-[#eef4fb]">{v}</p><p className="text-xs text-[#56657a]">{s}</p></div>
                ))}
              </div>
            )}
            <Card title={`${list.topic} 랭킹 · ${list.month}`} right={<span className="inline-flex overflow-hidden rounded-lg border border-[rgba(138,153,173,0.24)]">{(["list", "stats"] as const).map((v) => <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`px-3 py-1.5 text-xs font-semibold ${view === v ? "bg-[#22d3ee] text-[#04141a]" : "text-[#8a99ad]"}`}>{v === "list" ? "목록" : "주제별 통계"}</button>)}</span>}>
              {view === "stats" ? (
                <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-sm">
                  <thead><tr className="border-b border-[rgba(138,153,173,0.18)] text-left text-xs text-[#8a99ad]"><th className="py-2 font-medium">주제</th><th className="px-2 text-right font-medium">인원</th><th className="px-2 text-right font-medium">1위 인용수</th><th className="px-2 text-right font-medium">중앙값</th><th className="px-2 text-right font-medium">가장 낮은 인용수</th><th className="px-2 font-medium">1위</th></tr></thead>
                  <tbody>{stats.map((t) => (
                    <tr key={t.topic} className={`border-b border-[rgba(138,153,173,0.1)] tabular-nums ${t.topic === topic ? "bg-[rgba(34,211,238,0.12)]" : ""}`}>
                      <td className="py-2.5"><button type="button" className="font-semibold text-[#eef4fb] hover:text-[#22d3ee]" onClick={() => { setTopic(t.topic); setCur(""); setView("list"); }}>{t.topic}</button></td>
                      <td className="px-2 text-right text-[#8a99ad]">{t.count}</td><td className="px-2 text-right text-[#eef4fb]">{t.top.toLocaleString()}</td><td className="px-2 text-right text-[#eef4fb]">{t.mid.toLocaleString()}</td>
                      <td className="px-2 text-right" style={{ color: oursN && oursN >= t.cut ? "#34d399" : "#eef4fb" }}>{t.cut.toLocaleString()}</td><td className="px-2 text-[#8a99ad]">{t.first}</td></tr>
                  ))}</tbody></table>
                  <p className="mt-3 text-xs text-[#56657a]">{list.month} 명단 기준입니다. 우리 블로그 인용수를 넣어 두면, 가장 낮은 인용수보다 우리가 높은 주제가 초록색으로 표시됩니다. 주제 이름을 누르면 그 주제 순위로 갑니다.</p>
                </div>
              ) : (<>
              <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-sm">
                <thead><tr className="border-b border-[rgba(138,153,173,0.18)] text-left text-xs text-[#8a99ad]"><th className="py-2 font-medium">순위</th><th className="px-2 font-medium">등락</th><th className="px-2 font-medium">닉네임</th><th className="px-2 font-medium">아이디</th>{topic === ALL && <th className="px-2 font-medium">주제</th>}<th className="px-2 text-right font-medium">누적 인용수</th><th className="px-2 font-medium">선정 월</th></tr></thead>
                <tbody>{(topic === ALL ? rows.filter((m, i) => i < 200 || m.us) : rows).map((m) => (
                  <tr key={m.us ? "us" : m.blogId + m.nickname} className={`border-b border-[rgba(138,153,173,0.1)] ${m.us ? "bg-[rgba(34,211,238,0.12)] font-bold" : ""}`}>
                    <td className="py-2.5 text-[#eef4fb]">{m.rank}</td>
                    <td className="px-2">{m.us ? "" : change(m, m.rank)}</td>
                    <td className="px-2 text-[#eef4fb]"><span className="flex items-center gap-2.5">{!m.us && <Avatar src={m.image} name={m.nickname} />}<span>{m.nickname}</span>{!m.us && isInfluencer(m) && <span title="네이버 인플루언서" className="rounded-full border border-[#a78bfa] px-1.5 text-[10px] font-bold leading-4 text-[#a78bfa]">인플루언서</span>}</span></td>
                    <td className="px-2 text-[#8a99ad]">{m.blogId && <a href={`https://blog.naver.com/${m.blogId}`} target="_blank" rel="noopener noreferrer" className="hover:text-[#22d3ee]">{m.blogId}</a>}</td>
                    {topic === ALL && <td className="px-2 text-[#8a99ad]">{m.topic || ""}</td>}
                    <td className="px-2 text-right tabular-nums text-[#eef4fb]">{m.citationsTotal.toLocaleString()}</td>
                    <td className="px-2">{!m.us && <span className="flex gap-1">{months.map((mo) => {
                      const st = selectedIn(m, mo);
                      const have = st !== null;
                      const on = st === true;
                      return <span key={mo} title={`${mo} ${!have ? "명단 자료 없음" : on ? "선정" : "선정 안 됨"}`} className={`inline-flex h-5 w-6 items-center justify-center rounded text-[11px] font-bold ${on ? "bg-[#22d3ee] text-[#04141a]" : have ? "bg-[#1a2333] text-[#56657a]" : "border border-dashed border-[rgba(138,153,173,0.28)] text-[#3d4a5c]"}`}>{Number(mo.slice(5))}</span>;
                    })}</span>}</td>
                  </tr>
                ))}</tbody></table></div>
              <p className="mt-3 text-xs text-[#56657a]">{topic === ALL ? `${list.mates.length}명 중 위에서 200명 표시 중.` : `${list.mates.length}명 표시 중.`}{list.collectedAt ? ` ${list.source === "auto" ? "자동 수집" : "붙여넣기"} ${new Date(list.collectedAt).toLocaleDateString("ko-KR")}.` : ""} 선정은 두 달 전 인용수 기준이라 실제 결과와 다를 수 있습니다.</p>
              <p className="mt-1 text-xs text-[#56657a]">NEW는 네이버가 이번 달 새로 선정했다고 표시한 블로그입니다. 순위 등락은 {prevLabel || "비교할 이전 명단이 생기면 표시됩니다 (다음 날 수집부터)"}{prevLabel ? " 변화입니다" : ""}. 선정 월의 점선 칸은 아직 명단을 모으지 못한 달입니다.{curHist ? ` 우리가 수집하기 전의 달과 인플루언서 표시는 ${curHist.notedAt ? new Date(curHist.notedAt).toLocaleDateString("ko-KR") : ""}에 넣은 참고 자료입니다.` : ""}</p>
              </>)}
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
