"use client";

import { useEffect, useMemo, useState } from "react";
import { btnGhostCls, Card, Empty, PageHead, useAccess, useApi } from "@/components/blog-check/ui";

interface Item { id: string; email?: string; text: string; path?: string; kind?: string; createdAt?: string; done?: boolean; ua?: string }
const KIND: Record<string, [string, string]> = { bug: ["불편해요", "#fb7185"], idea: ["이런 게 있으면", "#22d3ee"], good: ["좋아요", "#34d399"] };
const when = (s?: string) => (s ? new Date(s).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
const screen = (p?: string) => (p || "").split("?")[0] || "화면 모름";
const device = (ua?: string) => (!ua ? "" : /iPhone|iPad|Android|Mobile/i.test(ua) ? "휴대폰" : "컴퓨터");

/** 의견 모음(관리자 전용). 사이트의 "의견 보내기"로 들어온 글을 화면별·종류별로 모아 본다. */
export default function FeedbackPage() {
  const api = useApi();
  const { admin } = useAccess();
  const [items, setItems] = useState<Item[] | null>(null);
  const [err, setErr] = useState("");
  const [todo, setTodo] = useState(true);
  const [kind, setKind] = useState("");
  const [path, setPath] = useState("");
  const [copied, setCopied] = useState(false);

  const load = async () => {
    try { const r = await api("/api/blog-check/feedback"); const j = await r.json(); if (r.ok) setItems(j.items || []); else setErr(j.error || "불러오지 못했습니다."); } catch { setErr("불러오지 못했습니다."); }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (admin) load(); }, [admin]);

  const all = useMemo(() => items || [], [items]);
  const shown = useMemo(() => all.filter((x) => (!todo || !x.done) && (!kind || (x.kind || "bug") === kind) && (!path || screen(x.path) === path)), [all, todo, kind, path]);
  // 어느 화면에서 의견이 많이 나왔는지(아직 확인하지 않은 것 기준)
  const byScreen = useMemo(() => {
    const m = new Map<string, number>();
    all.filter((x) => !x.done).forEach((x) => m.set(screen(x.path), (m.get(screen(x.path)) || 0) + 1));
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
  }, [all]);

  if (!admin) return <p className="py-20 text-center text-[#8a99ad]">관리자만 볼 수 있습니다.</p>;

  const mark = async (x: Item) => {
    setItems((list) => (list || []).map((y) => (y.id === x.id ? { ...y, done: !x.done } : y)));
    await api("/api/blog-check/feedback", { method: "PATCH", body: { id: x.id, done: !x.done } });
  };
  const remove = async (x: Item) => {
    setItems((list) => (list || []).filter((y) => y.id !== x.id));
    await api(`/api/blog-check/feedback?id=${encodeURIComponent(x.id)}`, { method: "DELETE" });
  };
  const copy = async () => {
    const txt = shown.map((x) => `[${when(x.createdAt)}] ${KIND[x.kind || "bug"]?.[0] || ""} · ${x.path || ""} · ${x.email || ""}\n${x.text}`).join("\n\n");
    try { await navigator.clipboard.writeText(txt); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* 복사를 못 하면 그대로 둔다 */ }
  };
  const chip = (on: boolean) => `min-h-[36px] rounded-full px-3.5 text-[13px] font-semibold transition-colors ${on ? "bg-[rgba(34,211,238,0.16)] text-[#22d3ee]" : "bg-[#0f1620] text-[#8a99ad] hover:text-[#eef4fb]"}`;
  const left = all.filter((x) => !x.done).length;

  return (
    <div>
      <PageHead title="의견 모음" desc={`화면 오른쪽 아래 "의견 보내기"로 들어온 글입니다. 보낸 사람이 보고 있던 화면 주소가 함께 적힙니다. 전체 ${all.length}건, 아직 확인하지 않은 것 ${left}건.`}
        right={<button type="button" className={btnGhostCls} disabled={!shown.length} onClick={copy}>{copied ? "복사했습니다" : `보이는 ${shown.length}건 복사`}</button>} />
      {err && <p className="mt-4 text-sm text-[#fb7185]" role="alert">{err}</p>}
      {byScreen.length > 0 && (
        <Card className="mt-5" title="화면별 (확인 전)">
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={chip(!path)} onClick={() => setPath("")}>전체</button>
            {byScreen.map(([p, n]) => <button key={p} type="button" className={chip(path === p)} onClick={() => setPath(path === p ? "" : p)}>{p} <b className="ml-1 tabular-nums">{n}</b></button>)}
          </div>
        </Card>
      )}
      <div className="mt-5 flex flex-wrap gap-1.5">
        <button type="button" className={chip(todo)} onClick={() => setTodo(true)}>확인 전</button>
        <button type="button" className={chip(!todo)} onClick={() => setTodo(false)}>전체</button>
        <span className="mx-1 self-center text-[#56657a]" aria-hidden>|</span>
        <button type="button" className={chip(!kind)} onClick={() => setKind("")}>모든 종류</button>
        {Object.entries(KIND).map(([k, [label]]) => <button key={k} type="button" className={chip(kind === k)} onClick={() => setKind(kind === k ? "" : k)}>{label}</button>)}
      </div>
      <div className="mt-4 space-y-3">
        {items === null && !err ? <Empty>불러오는 중입니다.</Empty> : !shown.length ? <Empty>{all.length ? "조건에 맞는 의견이 없습니다." : "아직 들어온 의견이 없습니다."}</Empty> : shown.map((x) => {
          const [label, col] = KIND[x.kind || "bug"] || KIND.bug;
          return (
            <article key={x.id} className={`rounded-2xl border border-[rgba(138,153,173,0.18)] bg-[#131b28] p-4 ${x.done ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#8a99ad]">
                <span className="rounded-md px-2 py-0.5 font-bold" style={{ color: col, background: `${col}22` }}>{label}</span>
                <span>{when(x.createdAt)}</span>
                {x.path && /^\/(?!\/)/.test(x.path) && <a href={x.path} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#22d3ee] underline">{x.path}</a>}
                <span>{x.email}</span>
                <span>{device(x.ua)}</span>
              </div>
              <p className="mt-2 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-[#eef4fb]">{x.text}</p>
              <div className="mt-2.5 flex gap-4 text-xs">
                <button type="button" className="font-semibold text-[#22d3ee] hover:underline" onClick={() => mark(x)}>{x.done ? "확인 전으로 되돌리기" : "확인함"}</button>
                <button type="button" className="text-[#fb7185] hover:underline" onClick={() => remove(x)}>지우기</button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
