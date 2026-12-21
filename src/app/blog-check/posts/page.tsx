"use client";

import { BcLink as Link } from "@/components/blog-check/site";
import { useCallback, useEffect, useState } from "react";
import { btnCls, btnGhostCls, C, Card, Empty, GradeBadge, inputCls, useApi } from "@/components/blog-check/ui";
import { errBox, useMyBlog } from "@/components/blog-check/my-blog";
import { fixLine } from "@/lib/blog-check/fixes";
import { PlanTag } from "@/components/blog-check/plan-ui";
import type { OldPost, Streak } from "@/lib/blog-check/my-posts";
import type { Watch, WatchCheck } from "@/lib/blog-check/watch";

interface View { blogId: string; streak: Streak; old: { items: OldPost[]; scored: number; unscored: number; locked?: number }; recent: { logNo: string; url: string; title: string; publishedAt: string }[]; read?: number; failed?: string[] }
type WatchItem = Watch & { id: string };

const stateText: Record<WatchCheck["state"], string> = { found: "검색됨", missing: "안 잡힘", wait: "반영 대기", error: "확인 실패" };
const stateColor: Record<WatchCheck["state"], string> = { found: C.good, missing: C.bad, wait: C.warn, error: C.dim };
const md = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" }) : "");
const alertColor = { ok: C.good, warn: C.warn, bad: C.bad };

/** 검색어 순위가 어떻게 움직였는지: 처음 → 지금, 그리고 작은 선 그림(위가 1번째). */
function RankTrend({ checks }: { checks: WatchCheck[] }) {
  const pts = checks.filter((c) => c.kwRank !== undefined).map((c) => ({ at: c.at, r: c.kwRank ?? 101 }));
  if (pts.length < 2) return null;
  const W = 96, H = 26, x = (i: number) => (i / (pts.length - 1)) * (W - 4) + 2, y = (r: number) => 2 + ((Math.min(r, 101) - 1) / 100) * (H - 4);
  const first = pts[0].r, now = pts[pts.length - 1].r, best = Math.min(...pts.map((p) => p.r));
  const name = (r: number) => (r > 100 ? "100번째 밖" : `${r}번째`);
  return (
    <span className="mt-1 block">
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={`검색어 순위 ${pts.length}번 기록: 처음 ${name(first)}, 지금 ${name(now)}`}>
        <polyline points={pts.map((p, i) => `${x(i).toFixed(1)},${y(p.r).toFixed(1)}`).join(" ")} fill="none" stroke={now <= first ? C.good : C.warn} strokeWidth="1.8" strokeLinejoin="round" />
        <circle cx={x(pts.length - 1)} cy={y(now)} r="2.4" fill={now <= first ? C.good : C.warn} />
      </svg>
      <span className="block text-[11px] text-[#8a99ad]">처음 {name(first)} · 가장 높았을 때 {name(best)}</span>
    </span>
  );
}

function Calendar({ s }: { s: Streak }) {
  const cell = 15, gap = 3, left = 22, top = 16, weeks = s.days.length / 7;
  const max = Math.max(1, ...s.days.map((d) => d.count || 0));
  const fill = (c: number | null) => (c == null ? "transparent" : c === 0 ? "#1a2333" : `rgba(34,211,238,${0.35 + 0.65 * Math.min(1, c / Math.max(2, max))})`);
  return (
    <svg viewBox={`0 0 ${left + weeks * (cell + gap)} ${top + 7 * (cell + gap)}`} style={{ width: "100%", maxWidth: 520 }} role="img" aria-label={`최근 ${weeks}주 발행 캘린더`}>
      {["월", "수", "금", "일"].map((w, i) => <text key={w} x={0} y={top + i * 2 * (cell + gap) + 11} fontSize="10" fill="#8a99ad">{w}</text>)}
      {s.days.map((d, i) => {
        const w = Math.floor(i / 7), r = i % 7;
        const first = r === 0 && Number(d.date.slice(8)) <= 7;
        return (
          <g key={d.date}>
            {first && <text x={left + w * (cell + gap)} y={10} fontSize="10" fill="#8a99ad">{Number(d.date.slice(5, 7))}월</text>}
            <rect x={left + w * (cell + gap)} y={top + r * (cell + gap)} width={cell} height={cell} rx="3" fill={fill(d.count)} stroke={d.count == null ? "rgba(138,153,173,0.12)" : "none"}><title>{d.date}{d.count == null ? "" : ` · ${d.count}편`}</title></rect>
          </g>
        );
      })}
    </svg>
  );
}

export default function PostsPage() {
  const api = useApi();
  const my = useMyBlog();
  const [view, setView] = useState<View | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [open, setOpen] = useState("");
  const [watch, setWatch] = useState<WatchItem[]>([]);
  const [wUrl, setWUrl] = useState("");
  const [wKw, setWKw] = useState("");
  const [wErr, setWErr] = useState("");
  const [kwEdit, setKwEdit] = useState<{ id: string; value: string } | null>(null);

  const load = useCallback(async (blog: string) => {
    if (!blog.trim()) return;
    setBusy("load"); setError("");
    try {
      const r = await api(`/api/blog-check/my-posts?blog=${encodeURIComponent(blog.trim())}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "글 목록을 불러오지 못했습니다.");
      setView(j);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(""); }
  }, [api]);
  const loadWatch = useCallback(() => api("/api/blog-check/watch").then((r) => r.json()).then((j) => setWatch(j.items || [])).catch(() => {}), [api]);

  // 내 블로그가 정해져 있으면 들어오자마자 불러온다
  const ready = my.loaded, firstBlog = my.loaded ? my.blog : "";
  useEffect(() => { if (ready) { loadWatch(); if (firstBlog) load(firstBlog); } }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const readMore = async () => {
    setBusy("old"); setError(""); setMsg("");
    try {
      const r = await api("/api/blog-check/my-posts", { body: { blog: view?.blogId || my.blog } });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "예전 글을 읽지 못했습니다.");
      setView(j);
      setMsg(j.read ? `예전 글 ${j.read}편을 더 읽었습니다.` : j.failed?.length ? `읽지 못했습니다: ${j.failed[0]}` : "더 읽을 예전 글이 없습니다.");
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(""); }
  };
  const wCall = async (body: Record<string, unknown>, key: string) => {
    setBusy(key); setWErr("");
    try {
      const r = await api("/api/blog-check/watch", { body });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "처리하지 못했습니다.");
      setWatch((list) => [j.item, ...list.filter((w) => w.id !== j.item.id)].sort((a, b) => (b.publishedAt || b.createdAt).localeCompare(a.publishedAt || a.createdAt)));
      return true;
    } catch (e) { setWErr(e instanceof Error ? e.message : String(e)); return false; } finally { setBusy(""); }
  };
  const addWatch = async (url: string, keyword = "") => { if (await wCall({ action: "add", url, keyword }, "w-add")) { setWUrl(""); setWKw(""); } };
  const removeWatch = async (id: string) => { await api(`/api/blog-check/watch?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {}); setWatch((l) => l.filter((w) => w.id !== id)); };
  const setGoal = async (g: number) => { try { await my.save({ weeklyGoal: g }); load(view?.blogId || my.blog); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } };
  const toggleAuto = async () => { try { await my.save({ autoWatch: my.prefs.autoWatch === false, ...(my.prefs.blogId ? {} : { blog: view?.blogId || my.blog }) }); } catch (e) { setWErr(e instanceof Error ? e.message : String(e)); } };

  const s = view?.streak;
  const watched = new Set(watch.map((w) => w.logNo));
  const autoOn = my.prefs.autoWatch !== false && !!my.prefs.blogId;
  return (
    <div>
      <h1 className="mt-8 text-3xl font-bold text-[#eef4fb]">내 글 관리</h1>
      <p className="mt-2 text-sm text-[#8a99ad]">꾸준히 쓰고 있는지, 올린 글이 검색에 잡혔는지, 예전 글 중 무엇을 손보면 좋은지 한곳에서 봅니다.</p>
      <form className="mt-5 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]" onSubmit={(e) => { e.preventDefault(); load(my.blog); }}>
        <input id="posts-blog" className={inputCls} value={my.blog} onChange={(e) => my.setBlog(e.target.value)} placeholder="내 블로그 아이디 또는 주소" aria-label="내 블로그 아이디 또는 주소" />
        <button id="posts-run" className={btnCls} disabled={!!busy || !my.blog.trim()}>{busy === "load" ? "불러오는 중" : "불러오기"}</button>
      </form>
      {error && <p className={errBox}>{error}</p>}

      <div className="mt-6 space-y-5">
        <Card title="발행 캘린더와 연속 기록" right={s && (
          <label className="flex items-center gap-2 text-xs text-[#8a99ad]">주간 목표
            <select id="posts-goal" className="rounded-lg border border-[rgba(138,153,173,0.24)] bg-[#0f1620] px-2 py-1 text-sm text-[#eef4fb]" value={s.goal} onChange={(e) => setGoal(Number(e.target.value))}>{[1, 2, 3, 4, 5, 7].map((n) => <option key={n} value={n}>{n}편</option>)}</select>
          </label>)}>
          {!s ? <Empty>블로그 아이디를 넣고 불러오면 최근 17주 발행 기록이 나옵니다.</Empty> : (
            <>
              <p id="posts-alert" className="rounded-xl px-4 py-3 text-sm font-semibold" style={{ color: alertColor[s.alert.level], background: `${alertColor[s.alert.level]}1f` }}>{s.alert.text}</p>
              <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
                {([["연속으로 쓴 주", `${s.weekStreak}주`, `가장 길었던 기록 ${s.bestWeekStreak}주`], ["이번 주", `${s.thisWeek} / ${s.goal}편`, `지난주 ${s.lastWeek}편`], ["목표 달성 연속", `${s.goalStreak}주`, `주 ${s.goal}편 이상`], ["최근 30일", `${s.posts30}편`, s.lastPostDays == null ? "" : s.lastPostDays === 0 ? "오늘 발행" : `마지막 글 ${s.lastPostDays}일 전`]] as const).map(([label, value, sub]) => (
                  <div key={label} className="rounded-xl bg-[#0f1620] px-4 py-3"><p className="text-xs text-[#8a99ad]">{label}</p><p className="mt-1 text-2xl font-bold text-[#eef4fb]">{value}</p><p className="text-[11px] text-[#56657a]">{sub}</p></div>
                ))}
              </div>
              <div className="mt-4 overflow-x-auto"><Calendar s={s} /></div>
              <p className="mt-2 text-xs text-[#56657a]">한 칸이 하루이고, 색이 진할수록 그날 올린 글이 많습니다. 한 주는 월요일에 시작합니다. 연속 기록이 끊길 것 같으면 이 화면과 주간 리포트에서 알려 드립니다.</p>
            </>
          )}
        </Card>

        <Card title="발행 후 노출 확인과 검색 순위 추적" right={<button id="watch-auto" type="button" className={btnGhostCls} onClick={toggleAuto} aria-pressed={autoOn}>새 글 자동 확인 {autoOn ? "켜짐" : "꺼짐"}</button>}>
          <p className="text-[13px] leading-relaxed text-[#c8d3e0]">글을 올린 다음 날부터 7일 동안 하루 한 번, 그 글이 네이버 블로그 검색에 잡히는지 자동으로 확인합니다. 검색어를 적어 두면 그 검색어로 몇 번째인지 30일 동안 매일 기록해 순위가 어떻게 움직이는지 보여 줍니다. 자동 확인을 켜 두면 내 블로그의 새 글이 알아서 목록에 올라옵니다.</p>
          <form className="mt-3 grid gap-2 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_auto]" onSubmit={(e) => { e.preventDefault(); if (wUrl.trim()) addWatch(wUrl, wKw); }}>
            <input id="watch-url" className={inputCls} value={wUrl} onChange={(e) => setWUrl(e.target.value)} placeholder="글 주소 (https://blog.naver.com/아이디/글번호)" aria-label="확인할 글 주소" />
            <input id="watch-kw" className={inputCls} value={wKw} onChange={(e) => setWKw(e.target.value)} placeholder="노린 검색어(선택)" aria-label="노린 검색어" />
            <button id="watch-add" className={btnCls} disabled={!!busy || !wUrl.trim()}>{busy === "w-add" ? "올리는 중" : "확인 목록에 올리기"}</button>
          </form>
          {view && view.recent.some((p) => !watched.has(p.logNo)) && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#8a99ad]">최근 글 바로 올리기:
              {view.recent.filter((p) => !watched.has(p.logNo)).slice(0, 4).map((p) => <button key={p.logNo} type="button" className="max-w-[220px] truncate rounded-lg border border-[rgba(138,153,173,0.28)] px-2.5 py-1.5 text-[#eef4fb] hover:border-[#22d3ee]" disabled={!!busy} onClick={() => addWatch(p.url)}>{p.title}</button>)}
            </div>
          )}
          {wErr && <p className={errBox}>{wErr}</p>}
          <div className="mt-4">
            {!watch.length ? <Empty>아직 확인 중인 글이 없습니다.</Empty> : (
              <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-sm">
                <thead><tr className="border-b border-[rgba(138,153,173,0.18)] text-left text-xs text-[#8a99ad]"><th className="py-2 font-medium">글</th><th className="px-2 font-medium">상태</th><th className="px-2 font-medium">검색어 순서</th><th className="px-2 font-medium">지난 확인</th><th /></tr></thead>
                <tbody>{watch.map((w) => {
                  const last = w.checks?.[w.checks.length - 1];
                  return (
                    <tr key={w.id} className="border-b border-[rgba(138,153,173,0.1)] align-top">
                      <td className="py-2.5 pr-2"><a href={w.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#eef4fb] hover:text-[#22d3ee]">{w.title}</a>
                        <p className="text-xs text-[#56657a]">{md(w.publishedAt)} 발행{w.auto ? " · 자동으로 올라옴" : ""}{w.done ? " · 확인 끝" : ""}</p></td>
                      <td className="px-2 py-2.5 font-bold" style={{ color: last ? stateColor[last.state] : C.dim }}>{last ? stateText[last.state] : "내일 첫 확인"}{last?.state === "found" && last.rank ? <span className="block text-xs font-normal text-[#8a99ad]">제목 검색 {last.rank}번째</span> : null}{last?.note && last.state !== "found" ? <span className="block max-w-[200px] text-xs font-normal text-[#8a99ad]">{last.note}</span> : null}</td>
                      <td className="px-2 py-2.5 text-[#eef4fb]">{w.keyword ? <>{w.keyword}<span className="block text-xs text-[#8a99ad]">{!last || last.kwRank === undefined ? "다음 확인 때 반영" : last.kwRank == null ? "100번째 밖" : `${last.kwRank}번째`}</span><RankTrend checks={w.checks || []} /></> : kwEdit?.id === w.id ? (
                        <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); if (kwEdit.value.trim()) wCall({ action: "keyword", id: w.id, keyword: kwEdit.value }, `w-${w.id}`).then(() => setKwEdit(null)); }}>
                          <input autoFocus className="w-28 rounded-lg border border-[rgba(138,153,173,0.24)] bg-[#0f1620] px-2 py-1 text-xs text-[#eef4fb]" value={kwEdit.value} onChange={(e) => setKwEdit({ id: w.id, value: e.target.value })} aria-label="순서를 볼 검색어" />
                          <button className="text-xs font-semibold text-[#22d3ee]">저장</button>
                        </form>
                      ) : <button type="button" className="text-xs text-[#22d3ee] underline" onClick={() => setKwEdit({ id: w.id, value: "" })}>검색어 정하기</button>}</td>
                      <td className="px-2 py-2.5"><div className="flex gap-1">{(w.checks || []).slice(-7).map((c) => <span key={c.at} title={`${md(c.at)} ${stateText[c.state]}${c.rank ? ` ${c.rank}번째` : ""}`} className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: stateColor[c.state] }} />)}</div>{last && <p className="mt-1 text-xs text-[#56657a]">{md(last.at)}</p>}</td>
                      <td className="whitespace-nowrap py-2.5 pl-2 text-right text-xs"><button type="button" className="font-semibold text-[#22d3ee]" disabled={!!busy} onClick={() => wCall({ action: "check", id: w.id }, `w-${w.id}`)}>{busy === `w-${w.id}` ? "확인 중" : "지금 확인"}</button><button type="button" className="ml-3 text-[#8a99ad] hover:text-[#fb7185]" onClick={() => removeWatch(w.id)}>지우기</button></td>
                    </tr>
                  );
                })}</tbody></table></div>
            )}
          </div>
          <p className="mt-3 text-xs text-[#56657a]">네이버 검색 API 결과로 확인하며, 실제 검색 화면의 순서와는 다를 수 있습니다. 지금 확인은 하루 5번까지입니다. 검색 자료로 만드는 기능이라 모든 요금제에서 무료입니다.</p>
        </Card>

        <Card title="손보면 점수가 많이 오를 예전 글" right={view && <button id="old-more" type="button" className={btnGhostCls} disabled={!!busy} onClick={readMore}>{busy === "old" ? "읽는 중" : "예전 글 6편 더 읽기"}</button>}>
          {!view ? <Empty>블로그를 불러오면 발행한 지 30일이 넘은 글 중 손볼 글을 골라 드립니다.</Empty> : (
            <>
              <p className="text-[13px] text-[#c8d3e0]">예전 글 {view.old.scored}편을 읽었고, 아직 읽지 않은 글이 {view.old.unscored}편 있습니다. 고칠 점을 모두 고쳤을 때 오르는 점수가 큰 순서입니다.</p>
              {msg && <p className="mt-2 text-xs text-[#22d3ee]">{msg}</p>}
              {!view.old.items.length ? <div className="mt-3"><Empty>{view.old.scored ? "읽은 예전 글 중에는 크게 손볼 글이 없습니다." : "아직 읽은 예전 글이 없습니다. 오른쪽 버튼을 눌러 읽어 보세요."}</Empty></div> : (
                <ul className="mt-3 divide-y divide-[rgba(138,153,173,0.12)]">{view.old.items.map((p, i) => (
                  <li key={p.logNo} className="py-3">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="text-xs text-[#56657a]">{i + 1}</span>
                      <a href={p.url} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate font-semibold text-[#eef4fb] hover:text-[#22d3ee]">{p.title}</a>
                      <GradeBadge grade={p.grade} score={p.total} />
                      <span className="rounded-md bg-[rgba(52,211,153,0.14)] px-2 py-0.5 text-xs font-bold text-[#34d399]">최대 +{p.gain}점</span>
                      <button type="button" className="text-xs font-semibold text-[#22d3ee]" aria-expanded={open === p.logNo} onClick={() => setOpen(open === p.logNo ? "" : p.logNo)}>{open === p.logNo ? "접기" : `고칠 점 ${p.fixes.length}개`}</button>
                    </div>
                    <p className="mt-0.5 pl-5 text-xs text-[#56657a]">{md(p.publishedAt)} 발행 · {p.ageDays}일 전{p.reactions != null ? ` · 댓글+공감 ${p.reactions}` : ""}</p>
                    {open === p.logNo && (
                      <div className="mt-2 space-y-2 pl-5">
                        {p.fixes.map((f) => <div key={f.label} className="rounded-xl bg-[#0f1620] px-3.5 py-2.5"><p className="text-xs font-bold text-[#22d3ee]">{fixLine(f)}</p><p className="mt-1 text-[13px] leading-relaxed text-[#c8d3e0]">{f.text}</p></div>)}
                        <Link href={`/blog-check/draft?url=${encodeURIComponent(p.url)}`} className="inline-block text-xs text-[#22d3ee] underline">글 진단에서 자세히 보기</Link>
                      </div>
                    )}
                  </li>
                ))}</ul>
              )}
              {!!view.old.locked && <p className="mt-3 rounded-xl border border-[rgba(34,211,238,0.28)] bg-[rgba(34,211,238,0.06)] px-4 py-3 text-[13px] text-[#c8d3e0]">손볼 글이 {view.old.locked}편 더 있습니다. 무료 요금제는 점수가 가장 많이 오를 {view.old.items.length}편까지 보여 드립니다. <PlanTag need="plus" />부터 전체 목록을 봅니다. <Link href="/blog-check/plan" className="font-semibold text-[#22d3ee] underline">요금제 보기</Link></p>}
              <p className="mt-3 text-xs text-[#56657a]">점수는 글 진단 규칙 점수(AI 없이 본문을 읽어 계산)입니다. 고친 뒤에는 네이버가 다시 읽는 데 며칠 걸릴 수 있습니다.</p>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
