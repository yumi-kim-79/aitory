"use client";

import { BcLink as Link } from "@/components/blog-check/site";
import { useAuth } from "@/contexts/AuthContext";
import { useCallback, useEffect, useState } from "react";
import { btnCls, btnGhostCls, C, Card, Empty, inputCls, useApi, PageHead, panelCls, Working } from "@/components/blog-check/ui";
import { errBox, noteBox } from "@/components/blog-check/my-blog";
import type { Delta, WeeklyReport } from "@/lib/blog-check/report";

interface Prefs { blogId?: string; email?: string; weeklyMail?: boolean }
const md = (day: string) => `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일`;

function DeltaStat({ label, d, href }: { label: string; d: Delta; href: string }) {
  const col = d.diff == null || d.diff === 0 ? C.dim : d.diff > 0 ? C.good : C.bad;
  return (
    <div className="rounded-xl bg-[#0f1620] px-4 py-3">
      <p className="text-xs text-[#8a99ad]">{label}</p>
      <p className="mt-1 text-2xl font-bold text-[#eef4fb]">{d.now ?? "–"}</p>
      <p className="text-[11px]" style={{ color: col }}>{d.now == null ? <Link href={href} className="text-[#22d3ee] underline">먼저 한 번 계산하기</Link> : d.diff == null ? "지난 기록이 없어 변화는 다음 주부터" : d.diff === 0 ? "변화 없음" : `한 주 전보다 ${d.diff > 0 ? "+" : ""}${d.diff}`}</p>
    </div>
  );
}

export default function ReportPage() {
  const api = useApi();
  // 받을 메일 주소는 가입한 메일을 미리 넣어 둔다
  const { user } = useAuth();
  const myEmail = (user as { email?: string } | null)?.email || "";
  const [report, setReport] = useState<WeeklyReport | null>(null);
  const [past, setPast] = useState<WeeklyReport[]>([]);
  const [prefs, setPrefs] = useState<Prefs>({});
  const [mailReady, setMailReady] = useState<boolean | null>(null); // null: 아직 모름(불러오는 중)
  const [blog, setBlog] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState("load");
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    setBusy("load"); setError("");
    try {
      const r = await api("/api/blog-check/report");
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "리포트를 만들지 못했습니다.");
      setReport(j.report); setPast(j.past || []); setPrefs(j.prefs || {}); setMailReady(!!j.mailReady); setEmail(j.prefs?.email || myEmail);
      if (j.prefs?.blogId) setBlog(j.prefs.blogId);
      else { try { setBlog(JSON.parse(localStorage.getItem("blogcheck-blog") || "null")?.blog || ""); } catch { /* 무시 */ } }
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(""); }
  }, [api, myEmail]);
  useEffect(() => { load(); }, [load]);

  const save = async (patch: Record<string, unknown>, key: string, done: string) => {
    setBusy(key); setError(""); setMsg("");
    try {
      const r = await api("/api/blog-check/prefs", { body: patch });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "저장하지 못했습니다.");
      setPrefs(j.prefs || {}); setMsg(done);
      return true;
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); return false; } finally { setBusy(""); }
  };
  const test = async () => {
    setBusy("test"); setError(""); setMsg("");
    try {
      const r = await api("/api/blog-check/report", { method: "POST" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "보내지 못했습니다.");
      setMsg(`${j.to}로 보냈습니다.`);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(""); }
  };

  const r = report;
  return (
    <div>
      <PageHead title="주간 리포트" desc="한 주 동안의 발행, 점수 변화, 검색 노출 결과와 다음 주 할 일을 묶어 드립니다. 매주 월요일 아침에 지난주 리포트가 만들어집니다." />
      {error && <p className={errBox}>{error}</p>}

      {!prefs.blogId && busy !== "load" && (
        <form className={`mt-5 grid ${panelCls} gap-2 sm:grid-cols-[minmax(0,1fr)_auto]`} onSubmit={async (e) => { e.preventDefault(); if (await save({ blog }, "blog", "")) load(); }}>
          <input id="report-blog" className={inputCls} value={blog} onChange={(e) => setBlog(e.target.value)} placeholder="내 블로그 아이디 또는 주소" aria-label="내 블로그 아이디 또는 주소" />
          <button className={btnCls} disabled={!!busy || !blog.trim()}>내 블로그로 정하기</button>
        </form>
      )}

      <div className="mt-6 space-y-5">
        {busy === "load" && !r ? <Working steps={["이번 주 발행 기록을 모으는 중", "점수 변화와 검색 노출을 묶는 중", "리포트를 만드는 중"]} /> : !r ? <Empty>내 블로그를 정하면 지금까지의 7일을 묶은 리포트가 나옵니다.</Empty> : (
          <>
            <Card title={`${md(r.from)} ~ ${md(r.to)} · ${r.blogId}`} right={<button type="button" className={btnGhostCls} onClick={load} disabled={!!busy}>새로 고침</button>}>
              <p id="report-headline" className="text-xl font-bold leading-snug text-[#eef4fb]">{r.headline}</p>
              <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
                <div className="rounded-xl bg-[#0f1620] px-4 py-3"><p className="text-xs text-[#8a99ad]">발행한 글</p><p className="mt-1 text-2xl font-bold text-[#eef4fb]">{r.posts.count}편</p><p className="text-[11px]" style={{ color: r.posts.count >= r.posts.goal ? C.good : C.warn }}>목표 {r.posts.goal}편 · 그 전 7일 {r.posts.before}편</p></div>
                <div className="rounded-xl bg-[#0f1620] px-4 py-3"><p className="text-xs text-[#8a99ad]">연속으로 쓴 주</p><p className="mt-1 text-2xl font-bold text-[#eef4fb]">{r.posts.weekStreak}주</p><p className="text-[11px] text-[#56657a]">{r.posts.lastPostDays == null ? "" : r.posts.lastPostDays === 0 ? "오늘 발행" : `마지막 글 ${r.posts.lastPostDays}일 전`}</p></div>
                <DeltaStat label="블로그 점수" d={r.channel} href="/blog-check" />
                <DeltaStat label="메이트 준비도" d={r.ready} href="/blog-check/ready" />
              </div>
            </Card>

            <Card title="다음 주 할 일">
              <ol id="report-todos" className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-[#eef4fb]">{r.todos.map((t) => <li key={t}>{t}</li>)}</ol>
            </Card>

            <div className="grid gap-5 md:grid-cols-2">
              <Card title="검색 노출 확인">
                {!r.exposure.found.length && !r.exposure.missing.length ? <p className="text-sm text-[#8a99ad]">이번 주에 확인한 글이 없습니다. <Link href="/blog-check/posts" className="text-[#22d3ee] underline">내 글 관리</Link>에서 새 글 자동 확인을 켜 두면 여기에 결과가 모입니다.</p> : (
                  <ul className="space-y-2 text-sm">
                    {r.exposure.missing.map((m) => <li key={m.url} className="text-[#fb7185]">안 잡힘 · <a href={m.url} target="_blank" rel="noopener noreferrer" className="underline">{m.title}</a></li>)}
                    {r.exposure.found.map((f) => <li key={f.title} className="text-[#c8d3e0]"><span className="font-semibold text-[#34d399]">검색됨</span> · {f.title}{f.keyword ? <span className="text-[#8a99ad]"> ({f.keyword} {f.kwRank == null ? "100번째 밖" : `${f.kwRank}번째`})</span> : null}</li>)}
                  </ul>
                )}
                {r.exposure.waiting > 0 && <p className="mt-2 text-xs text-[#56657a]">확인을 기다리는 글 {r.exposure.waiting}편</p>}
              </Card>
              <Card title="이번에 올린 글">
                {r.posts.titles.length ? <ul className="list-disc space-y-1.5 pl-5 text-sm text-[#c8d3e0]">{r.posts.titles.map((t) => <li key={t}>{t}</li>)}</ul> : <p className="text-sm text-[#8a99ad]">지난 7일 동안 올린 글이 없습니다.</p>}
              </Card>
            </div>
          </>
        )}

        <Card title="메일로 받기">
          <p className="text-[13px] leading-relaxed text-[#c8d3e0]">켜 두면 매주 월요일 아침에 지난주 리포트를 메일로 보내 드립니다.</p>
          {mailReady === false && <p className={`${noteBox} mt-3`}>메일 발송은 아직 준비 중입니다. 지금 켜 두면 발송이 열리는 주부터 받게 되고, 그 전까지는 이 화면에서 리포트를 볼 수 있습니다.</p>}
          <form className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]" onSubmit={(e) => { e.preventDefault(); save({ email, weeklyMail: true, ...(prefs.blogId ? {} : { blog }) }, "mail", "메일 받기를 켰습니다."); }}>
            <input id="report-email" type="email" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="받을 메일 주소" aria-label="받을 메일 주소" />
            <button id="report-mail-on" className={btnCls} disabled={!!busy || !email.trim()}>{prefs.weeklyMail ? "주소 저장" : "메일 받기 켜기"}</button>
            {prefs.weeklyMail && <button type="button" id="report-mail-off" className={btnGhostCls} disabled={!!busy} onClick={() => save({ weeklyMail: false }, "mail", "메일 받기를 껐습니다.")}>끄기</button>}
          </form>
          <p className="mt-2 text-xs" style={{ color: prefs.weeklyMail ? C.good : C.dim }}>지금 상태: {prefs.weeklyMail ? `켜짐 (${prefs.email || email})` : "꺼짐"}</p>
          {mailReady && prefs.weeklyMail && <button type="button" id="report-test" className={`${btnGhostCls} mt-3`} disabled={!!busy} onClick={test}>{busy === "test" ? "보내는 중" : "지금 리포트를 내 메일로 보내 보기"}</button>}
          {msg && <p className="mt-2 text-xs text-[#22d3ee]">{msg}</p>}
        </Card>

        {past.length > 0 && (
          <Card title="지난 리포트">
            <ul className="divide-y divide-[rgba(138,153,173,0.12)] text-sm">{past.map((p) => <li key={p.to} className="flex flex-wrap justify-between gap-2 py-2.5"><span className="text-[#8a99ad]">{md(p.from)} ~ {md(p.to)}</span><span className="text-[#eef4fb]">{p.headline}</span></li>)}</ul>
          </Card>
        )}
      </div>
    </div>
  );
}
