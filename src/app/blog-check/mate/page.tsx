"use client";

import { useEffect, useMemo, useState } from "react";
import { btnCls, btnGhostCls, Card, Empty, inputCls, useApi } from "@/components/blog-check/ui";

interface Mate { nickname: string; blogId: string; citationsTotal: number }
interface MateList { id: string; month: string; topic: string; mates: Mate[]; ours?: number | null }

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
const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };

export default function MatePage() {
  const api = useApi();
  const [lists, setLists] = useState<MateList[]>([]);
  const [cur, setCur] = useState("");
  const [month, setMonth] = useState(thisMonth());
  const [topic, setTopic] = useState("");
  const [paste, setPaste] = useState("");
  const [ours, setOurs] = useState("");
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");

  const load = async (pick?: string) => {
    try {
      const j = await (await api("/api/blog-check/mates")).json();
      const ls: MateList[] = j.lists || [];
      setLists(ls);
      const sel = ls.find((l) => l.id === pick) || ls[0];
      if (sel) { setCur(sel.id); if (sel.ours != null) setOurs(String(sel.ours)); } else setOpen(true);
    } catch { setOpen(true); }
  };
  useEffect(() => { load(); /* 처음 한 번 */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const list = lists.find((l) => l.id === cur);
  const prev = list && lists.filter((l) => l.topic === list.topic && l.month < list.month)[0];
  const months = list ? lists.filter((l) => l.topic === list.topic).map((l) => l.month).sort() : [];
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
  const change = (prevList: MateList | undefined, m: Mate, rank: number) => {
    if (!prevList || !m.blogId) return null;
    const sorted = [...prevList.mates].sort((a, b) => b.citationsTotal - a.citationsTotal);
    const i = sorted.findIndex((x) => x.blogId === m.blogId);
    if (i < 0) return <span className="text-xs font-bold text-[#22d3ee]">New</span>;
    const diff = i + 1 - rank;
    return diff === 0 ? <span className="text-[#56657a]">-</span> : <span className="text-xs font-bold" style={{ color: diff > 0 ? "#34d399" : "#fb7185" }}>{diff > 0 ? "▲" : "▼"}{Math.abs(diff)}</span>;
  };

  return (
    <div>
      <h1 className="mt-8 text-3xl font-bold text-[#eef4fb]">메이트 분석</h1>
      <p className="mt-2 text-sm text-[#8a99ad]">선정된 블로그를 누적 인용수 순으로 보고, 우리 블로그가 지금 몇 위쯤인지 끼워 넣어 봅니다. 네이버 공식 순위가 아니라 공개된 인용수를 정렬한 목록입니다.</p>

      <div className="mt-5 flex flex-wrap items-end gap-3">
        <label className="text-xs text-[#8a99ad]">주제와 월
          <select id="mate-list" className={`${inputCls} mt-1 min-w-[14em]`} value={cur} onChange={(e) => setCur(e.target.value)}>
            {lists.length === 0 && <option value="">저장된 명단 없음</option>}
            {lists.map((l) => <option key={l.id} value={l.id}>{l.topic} · {l.month} ({l.mates.length}명)</option>)}
          </select></label>
        <label className="text-xs text-[#8a99ad]">우리 블로그 누적 인용수
          <input id="mate-ours" type="number" min={0} className={`${inputCls} mt-1 !w-44`} value={ours} onChange={(e) => setOurs(e.target.value)} /></label>
        <button type="button" className={btnGhostCls} onClick={() => setOpen((v) => !v)}>{open ? "가져오기 닫기" : "명단 붙여넣기"}</button>
      </div>

      {open && (
        <Card className="mt-5" title="명단 붙여넣기 가져오기">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-[#8a99ad]">선정 월<input id="mate-month" type="month" className={`${inputCls} mt-1`} value={month} onChange={(e) => setMonth(e.target.value)} /></label>
            <label className="text-xs text-[#8a99ad]">주제<input id="mate-topic" className={`${inputCls} mt-1`} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="예: IT·테크" /></label>
          </div>
          <textarea id="mate-paste" rows={8} className={`${inputCls} mt-3`} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={"표를 복사해 그대로 붙여넣으세요.\n한 줄에 한 블로그: 닉네임, 아이디, 누적 인용수"} aria-label="메이트 명단" />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="button" className={btnCls} disabled={!preview.length || !topic.trim()} onClick={save}>{preview.length}명 저장</button>
            <span className="text-xs text-[#56657a]">각 줄에서 가장 큰 숫자를 누적 인용수로, 영문 아이디를 블로그 아이디로 읽습니다.</span>
            {msg && <span className="text-sm text-[#fb7185]">{msg}</span>}
          </div>
        </Card>
      )}

      <div className="mt-6">
        {!list ? <Empty>아직 저장된 명단이 없습니다. 명단 붙여넣기로 첫 자료를 넣어 주세요.</Empty> : (
          <>
            {oursN > 0 && (
              <div className="mb-5 grid gap-3 sm:grid-cols-3">
                {[["지금 선정된다면 예상 순위", `${rows.find((r) => r.us)?.rank}위`, `${list.mates.length + 1}명 중`], ["선정선까지 남은 인용수", oursN >= cut ? "통과" : (cut - oursN).toLocaleString(), `${list.mates.length}위 ${cut.toLocaleString()}`], ["1위와의 차이", `${Math.round((rows[0]?.citationsTotal || 0) / oursN).toLocaleString()}배`, rows[0]?.nickname || ""]].map(([k, v, s]) => (
                  <div key={k} className="rounded-2xl border border-[rgba(138,153,173,0.18)] bg-[#131b28] p-4"><p className="text-xs text-[#8a99ad]">{k}</p><p className="mt-1 text-2xl font-bold text-[#eef4fb]">{v}</p><p className="text-xs text-[#56657a]">{s}</p></div>
                ))}
              </div>
            )}
            <Card title={`${list.topic} 랭킹 · ${list.month}`}>
              <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-sm">
                <thead><tr className="border-b border-[rgba(138,153,173,0.18)] text-left text-xs text-[#8a99ad]"><th className="py-2 font-medium">순위</th><th className="px-2 font-medium">등락</th><th className="px-2 font-medium">닉네임</th><th className="px-2 font-medium">아이디</th><th className="px-2 text-right font-medium">누적 인용수</th><th className="px-2 font-medium">선정 월</th></tr></thead>
                <tbody>{rows.map((m) => (
                  <tr key={m.us ? "us" : m.blogId + m.nickname} className={`border-b border-[rgba(138,153,173,0.1)] ${m.us ? "bg-[rgba(34,211,238,0.12)] font-bold" : ""}`}>
                    <td className="py-2.5 text-[#eef4fb]">{m.rank}</td>
                    <td className="px-2">{m.us ? "" : change(prev, m, m.rank)}</td>
                    <td className="px-2 text-[#eef4fb]">{m.nickname}</td>
                    <td className="px-2 text-[#8a99ad]">{m.blogId && <a href={`https://blog.naver.com/${m.blogId}`} target="_blank" rel="noopener noreferrer" className="hover:text-[#22d3ee]">{m.blogId}</a>}</td>
                    <td className="px-2 text-right tabular-nums text-[#eef4fb]">{m.citationsTotal.toLocaleString()}</td>
                    <td className="px-2">{!m.us && <span className="flex flex-wrap gap-1">{months.map((mo) => { const on = lists.find((l) => l.topic === list.topic && l.month === mo)?.mates.some((x) => x.blogId && x.blogId === m.blogId); return <span key={mo} className={`rounded px-1.5 text-[11px] font-bold ${on ? "bg-[#22d3ee] text-[#04141a]" : "bg-[#1a2333] text-[#56657a]"}`}>{Number(mo.slice(5))}</span>; })}</span>}</td>
                  </tr>
                ))}</tbody></table></div>
              <p className="mt-3 text-xs text-[#56657a]">{list.mates.length} / {list.mates.length}명 표시 중. 선정은 두 달 전 인용수 기준이라 실제 결과와 다를 수 있습니다.</p>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
