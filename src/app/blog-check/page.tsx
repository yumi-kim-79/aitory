"use client";

import { Fragment, useEffect, useState } from "react";
import { BcLink as Link } from "@/components/blog-check/site";
import { Bar, btnCls, btnGhostCls, Card, Empty, Gauge, GradeBadge, inputCls, Radar, SelectionTiming, useApi, C, PageHead, InputPanel, Preview, QuotaLeft, scoreColor, SectionNav, Working } from "@/components/blog-check/ui";
import type { BlogDiagnosis, IndexScore, ManualStats } from "@/lib/blog-check/blog-score";
import type { PostFix } from "@/lib/blog-check/fixes";
import { ShareCard } from "@/components/blog-check/ShareCard";
import { rememberSource } from "@/components/blog-check/my-blog";
import { AXES, gradeOf } from "@/lib/blog-check/rubric";

interface Recent {
  logNo: string; url: string; title: string; category: string; publishedAt: string;
  quick: { ok: boolean; issues: string[] };
  pre: { total: number; grade: string } | null;
  post: { total: number; grade: string; findings: number | null; ai: boolean } | null;
  reactions: number | null;
  signals?: { chars: number; photos: number; heads: number | null } | null;
  fixes?: PostFix[] | null;
}
interface HistoryItem { id: string; blogId: string; title: string; createdAt: string; score: number; grade: string }
interface Result {
  blog: { blogId: string; title: string; nickname: string; topic: string; mateTopic: string; listCount: number; rssCount: number; storedCount: number; platform?: string; platformLabel?: string; home?: string; mate?: { is: boolean; topic?: string; year?: number; month?: number } | null; citations?: { total: number; month: number; selection: number; monthNo?: number; selectionMonthNo?: number } | null; influencer?: boolean | null };
  info: ManualStats;
  autoKeys: string[];
  failed: string[];
  visitorsByDay: { date: string; count: number }[];
  autoNotes: string[];
  diagnosis: BlogDiagnosis;
  scoredAvg: { count: number; total: number; ai: number; axes?: { key: string; label: string; ratio: number }[] } | null;
  recent: Recent[];
  debug?: unknown;
  analysisId?: string | null;
  analyzedAt?: string;
}
type Tab = "all" | "a" | "b";
const fmtWhen = (iso: string) => new Date(iso).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
const axisName = (k: string) => AXES.find((a) => a.key === k)?.label || k;

const MANUAL: { key: keyof ManualStats; label: string; type: "number" | "date" }[] = [
  { key: "neighbors", label: "이웃 수", type: "number" },
  { key: "todayVisitors", label: "오늘 방문자 수", type: "number" },
  { key: "totalVisitors", label: "총 방문자 수", type: "number" },
  { key: "totalPosts", label: "총 게시물 수", type: "number" },
  { key: "firstPostDate", label: "첫 게시물 발행일", type: "date" },
  { key: "avgReactions", label: "글당 댓글+공감", type: "number" },
];
const fmtDate = (iso: string) => (iso ? new Date(iso).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" }) : "");

function IndexDetail({ idx }: { idx: IndexScore }) {
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <div>
        <Gauge value={idx.score} grade={idx.grade} note={idx.estimated ? "추정" : undefined} size={260} />
        <Radar labels={idx.axes.map((a) => a.label)} sets={[{ v: idx.axes.map((a) => (a.got ?? 0) / a.max), color: C.cyan }]} />
      </div>
      <div className="space-y-4">
        {idx.axes.map((a) => (
          <div key={a.key} className="rounded-xl bg-[#0f1620] p-4">
            <Bar label={a.label} got={a.got} max={a.max} right={a.got == null ? "입력 필요" : undefined} />
            <ul className="mt-2 space-y-1.5 text-[13px] text-[#8a99ad]">
              {a.subs.map((s) => (
                <li key={s.label} className="flex justify-between gap-3">
                  <span>{s.label}{s.note ? <span className="text-[#56657a]"> · {s.note}</span> : null}</span>
                  <span className="flex-none text-[#c8d3e0]">{s.value}{s.got != null ? ` (${s.got}/${s.max})` : ""}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function BlogAnalysisPage() {
  const api = useApi();
  const [blog, setBlog] = useState("");
  const [manual, setManual] = useState<ManualStats>({});
  const [data, setData] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("all");
  const [showManual, setShowManual] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [openFix, setOpenFix] = useState("");
  const [more, setMore] = useState(false);
  const [expo, setExpo] = useState<Record<string, { state: string; rank?: number; note?: string }>>({});
  const [expoBusy, setExpoBusy] = useState(false);
  const [expoMsg, setExpoMsg] = useState("");
  const checkExposure = async () => {
    if (!data || expoBusy) return;
    setExpoBusy(true); setExpoMsg("");
    try {
      const res = await api("/api/blog-check/missing", { body: { posts: data.recent.slice(0, 8).map((p) => ({ url: p.url, title: p.title, publishedAt: p.publishedAt })) } });
      const j = await res.json();
      if (!res.ok) { setExpoMsg(j.error || "확인하지 못했습니다."); return; }
      const next: Record<string, { state: string; rank?: number; note?: string }> = {};
      (j.results as { url: string; state: string; rank?: number; note?: string }[]).forEach((r) => { next[r.url] = r; });
      setExpo(next);
      const miss = Object.values(next).filter((r) => r.state === "missing").length;
      setExpoMsg(miss ? `최근 글 ${Object.keys(next).length}편 중 ${miss}편이 제목 검색에 잡히지 않습니다.` : `최근 글 ${Object.keys(next).length}편을 확인했습니다. 누락으로 보이는 글은 없습니다.`);
    } catch { setExpoMsg("확인하지 못했습니다. 잠시 뒤 다시 눌러 주세요."); } finally { setExpoBusy(false); }
  };

  const loadHistory = async () => {
    try { const j = await (await api("/api/blog-check/blog")).json(); if (j.items) setHistory(j.items); return (j.items || []) as HistoryItem[]; } catch { return []; }
  };
  const openRecord = async (id: string) => {
    if (!id) return;
    setLoading(true); setError("");
    try {
      const res = await api(`/api/blog-check/blog?id=${encodeURIComponent(id)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "분석 기록을 열지 못했습니다.");
      setData(json); setBlog((b) => b || json.blog?.blogId || ""); setOpenFix(""); setMore(false);
      try { if (json.blog?.mateTopic) localStorage.setItem("blogcheck-mate-topic", json.blog.mateTopic); } catch { /* 무시 */ }
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setLoading(false); }
  };
  const removeRecord = async (id: string) => {
    await api(`/api/blog-check/blog?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {});
    const left = history.filter((h) => h.id !== id);
    setHistory(left);
    if (data?.analysisId === id) { if (left[0]) openRecord(left[0].id); else setData(null); }
  };

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("blogcheck-blog") || "null");
      if (saved?.blog) { setBlog(saved.blog); setManual(saved.manual || {}); }
    } catch { /* 저장된 값 없음 */ }
    // 마지막 분석 기록을 바로 연다. 다른 메뉴에 다녀와도 다시 분석할 필요가 없다.
    loadHistory().then((items) => { if (items[0]) openRecord(items[0].id); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = async (m: ManualStats = manual) => {
    if (!blog.trim() || loading) return;
    setLoading(true); setError("");
    try {
      const debug = new URLSearchParams(window.location.search).get("debug") === "1";
      const res = await api("/api/blog-check/blog", { body: { blog, manual: m, ...(debug ? { debug: true } : {}) } });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "분석에 실패했습니다.");
      setData(json); setOpenFix(""); setMore(false);
      loadHistory();
      try {
        localStorage.setItem("blogcheck-blog", JSON.stringify({ blog, manual: m }));
        rememberSource(api, { blog });
        if (json.blog?.mateTopic) localStorage.setItem("blogcheck-mate-topic", json.blog.mateTopic);
      } catch { /* 무시 */ }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setLoading(false); }
  };

  const d = data?.diagnosis;
  const setM = (k: keyof ManualStats, v: string, type: string) =>
    setManual((p) => ({ ...p, [k]: v === "" ? undefined : type === "number" ? Number(v) : v }));
  const maxCal = d ? Math.max(1, ...d.calendar.map((c) => c.count)) : 1;
  const maxTopic = d ? Math.max(1, ...d.topics.map((t) => t.count)) : 1;
  const st = data?.info || {};
  const other = !!data?.blog.platform && data.blog.platform !== "naver";
  const info = d && [
    [other ? "구독자 수" : "이웃 수", st.neighbors?.toLocaleString()],
    ["최근 30일 발행량", `${d.stats.posts30d}건`],
    ["총 게시물 수", st.totalPosts?.toLocaleString()],
    ["오늘 방문자 수", st.todayVisitors?.toLocaleString()],
    ["총 방문자 수", st.totalVisitors?.toLocaleString()],
    ["첫 게시물 발행일", st.firstPostDate],
  ];
  // 점수 비율이 가장 낮은 항목 셋. 결과 맨 위에 먼저 보여 준다.
  const weak = d
    ? [...d.a.axes.map((a) => ({ ...a, of: d.a.label, tab: "a" as Tab })), ...d.b.axes.map((a) => ({ ...a, of: d.b.label, tab: "b" as Tab }))]
        .filter((a) => a.got != null && a.got < a.max).sort((x, y) => (x.got! / x.max) - (y.got! / y.max)).slice(0, 3)
    : [];
  const maxVis = data ? Math.max(1, ...data.visitorsByDay.map((v) => v.count)) : 1;

  return (
    <div>
      <PageHead title="블로그 분석" desc="블로그 아이디나 주소만 넣으면 블로그 정보와 최근 글을 자동으로 읽어 등급, 두 지수, 발행 현황, 글별 진단을 한 화면에 보여 줍니다." />

      <InputPanel foot={<><QuotaLeft kind="blog" /><span>네이버 블로그는 아이디나 주소, 티스토리와 워드프레스는 블로그 주소를 넣어 주세요. 처음 분석은 글 본문을 읽느라 30초쯤 걸립니다.</span></>}>
        <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); run(); }}>
          <input id="blog-id" className={`${inputCls} !min-h-[52px] !text-base`} value={blog} onChange={(e) => setBlog(e.target.value)} placeholder="블로그 아이디 또는 주소 (예: blog.naver.com/아이디, 이름.tistory.com)" aria-label="블로그 아이디 또는 주소" autoComplete="off" spellCheck={false} />
          <button className={`${btnCls} !min-h-[52px] flex-none sm:!px-8`} disabled={loading || !blog.trim()}>{loading ? "분석 중" : "분석하기"}</button>
        </form>
      </InputPanel>
      {error && <p className="mt-3 rounded-xl bg-[rgba(251,113,133,0.12)] px-4 py-3 text-sm text-[#fb7185]">{error}</p>}

      {history.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <label htmlFor="blog-history" className="text-xs text-[#8a99ad]">분석 기록</label>
          <select id="blog-history" className={`${inputCls} !w-auto min-w-[17em] !py-2`} value={data?.analysisId || ""} onChange={(e) => openRecord(e.target.value)}>
            {!data?.analysisId && <option value="">기록 선택</option>}
            {history.map((h) => <option key={h.id} value={h.id}>{fmtWhen(h.createdAt)} · {h.blogId.replace(/^[a-z]+~/, "")} · {h.score}점 {h.grade}</option>)}
          </select>
          {data?.analysisId && <button type="button" className="text-xs text-[#8a99ad] underline-offset-2 hover:text-[#fb7185] hover:underline" onClick={() => removeRecord(data.analysisId!)}>이 기록 지우기</button>}
          {data?.analyzedAt && <span className="text-xs text-[#56657a]">지금 보는 결과는 {fmtWhen(data.analyzedAt)}에 분석한 것입니다. 새로 보려면 분석하기를 누르세요.</span>}
        </div>
      )}

      {loading && <Working className="mt-6" steps={["블로그 정보와 글 목록을 읽는 중", "최근 글 본문을 읽는 중", "글마다 점수를 매기는 중", "등급과 지수를 계산하는 중", "거의 다 됐습니다. 글이 많으면 조금 더 걸립니다"]} every={6000} />}
      {!data && !loading && (
        <div className="mt-6">
          <Preview title="아이디나 주소만 넣으면 이런 결과가 나옵니다" note="네이버나 구글의 공식 등급이 아니라 공개된 자료로 직접 계산한 점수입니다. 결과는 기록으로 남아 다음에 다시 분석하지 않아도 볼 수 있습니다."
            items={[
              { label: "종합 등급과 두 지수", desc: "최적화 지수와 메이트 적합도를 100점 만점으로 보여 줍니다." },
              { label: "발행 현황", desc: "최근 37일 캘린더, 요일·시간대 습관, 주제별 발행 건수." },
              { label: "먼저 고칠 곳", desc: "점수가 가장 낮은 항목부터 무엇을 하면 오르는지 알려 줍니다." },
              { label: "글별 진단", desc: "최근 글마다 등급, 고칠 점, 검색에 잡혔는지를 확인합니다." },
            ]} />
        </div>
      )}

      {data?.debug != null && <pre id="blog-debug" className="mt-4 max-h-96 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-[#0f1620] p-4 text-xs text-[#c8d3e0]">{JSON.stringify(data.debug, null, 1)}</pre>}
      {data && d && info && (
        <div className="mt-4 space-y-5">
          <SectionNav items={[{ id: "sec-blog", label: "블로그 정보" }, { id: "sec-grade", label: "등급" }, { id: "sec-publish", label: "발행 현황" }, { id: "detail", label: "진단 상세" }, { id: "posts", label: "게시글 진단" }]} />
          {weak.length > 0 && (
            <section id="sec-first" aria-label="먼저 고칠 곳" className="rounded-2xl border border-[rgba(34,211,238,0.28)] bg-[rgba(34,211,238,0.05)] p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-[15px] font-bold text-[#eef4fb]">먼저 고칠 곳 {weak.length}가지</h2>
                <button type="button" className="text-xs font-semibold text-[#22d3ee] underline-offset-2 hover:underline" onClick={() => { setTab("all"); document.getElementById("detail")?.scrollIntoView({ behavior: "smooth" }); }}>항목별 점수 모두 보기</button>
              </div>
              <ol className="mt-3 grid gap-3 md:grid-cols-3">
                {weak.map((a, i) => (
                  <li key={a.of + a.key}>
                    <button type="button" className="h-full w-full rounded-xl bg-[#131b28] p-4 text-left transition-colors hover:bg-[#1a2333]" onClick={() => { setTab(a.tab); document.getElementById("detail")?.scrollIntoView({ behavior: "smooth" }); }}>
                      <p className="text-xs text-[#8a99ad]">{i + 1}. {a.of}</p>
                      <p className="mt-1 flex items-baseline justify-between gap-2"><b className="text-[15px] text-[#eef4fb]">{a.label}</b><span className="flex-none text-sm font-bold tabular-nums" style={{ color: scoreColor((a.got! / a.max) * 100) }}>{a.got} / {a.max}</span></p>
                      <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-[#1a2333]"><span className="block h-full rounded-full" style={{ width: `${(a.got! / a.max) * 100}%`, background: scoreColor((a.got! / a.max) * 100) }} /></span>
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          )}
          <div id="sec-blog" className="scroll-mt-28">
          <Card title={<>{data.blog.title || data.blog.blogId} <span className="ml-1 text-xs font-normal text-[#8a99ad]">{[data.blog.platformLabel, data.blog.nickname, data.blog.home ? data.blog.home.replace(/^https?:\/\//, "") : data.blog.blogId, data.blog.topic].filter(Boolean).join(" · ")}</span></>}
            right={<button type="button" className={btnGhostCls} onClick={() => setShowManual((v) => !v)}>{showManual ? "닫기" : "값 직접 고치기"}</button>}>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
              {info.map(([k, v]) => (
                <div key={k} className="rounded-xl bg-[#0f1620] px-3.5 py-3">
                  <p className="text-xs text-[#8a99ad]">{k}</p>
                  <p className={`mt-1 text-lg font-bold ${v ? "text-[#eef4fb]" : "text-[#56657a]"}`}>{v || "입력 필요"}</p>
                </div>
              ))}
            </div>
            {showManual && (
              <form className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3" onSubmit={(e) => { e.preventDefault(); run(manual); }}>
                {MANUAL.map((f) => (
                  <label key={f.key} className="text-xs text-[#8a99ad]">{other && f.key === "neighbors" ? "구독자 수" : f.label}
                    <input id={`m-${f.key}`} type={f.type} min={0} className={`${inputCls} mt-1`} placeholder={st[f.key] != null ? `자동: ${st[f.key]}` : "자동 수집 실패"} value={manual[f.key] ?? ""} onChange={(e) => setM(f.key, e.target.value, f.type)} />
                  </label>
                ))}
                <div className="col-span-full flex flex-wrap items-center gap-3">
                  <button className={btnCls}>반영해서 다시 계산</button>
                  <span className="text-xs text-[#56657a]">비워 두면 자동으로 읽은 값을 씁니다. 자동 값이 틀리거나 비어 있을 때만 넣으세요. 이 브라우저에 기억됩니다.</span>
                </div>
              </form>
            )}
            {data.visitorsByDay.length > 0 && (
              <div className="mt-4 flex items-end gap-2" aria-label="최근 일별 방문자">
                {data.visitorsByDay.map((v) => (
                  <div key={v.date} className="flex-1 text-center">
                    <p className="text-xs font-semibold text-[#eef4fb]">{v.count.toLocaleString()}</p>
                    <div className="mx-auto mt-1 w-full max-w-[56px] rounded-t bg-[#22d3ee]" style={{ height: `${6 + 34 * (v.count / maxVis)}px`, opacity: 0.85 }} />
                    <p className="mt-1 text-[11px] text-[#8a99ad]">{Number(v.date.slice(5, 7))}/{Number(v.date.slice(8))}</p>
                  </div>
                ))}
              </div>
            )}
            {(data.failed.length > 0 || data.autoNotes.length > 0) && (
              <p className="mt-3 rounded-xl bg-[rgba(251,191,36,0.12)] px-4 py-2.5 text-xs text-[#fbbf24]">
                {data.failed.length > 0 && <>자동으로 읽지 못한 항목: {data.failed.join(", ")}. 값 직접 고치기에서 넣을 수 있습니다. </>}
                {data.autoNotes.length > 0 && <>본문을 읽지 못한 글이 있습니다: {data.autoNotes[0]}</>}
              </p>
            )}
            {data.blog.platform && data.blog.platform !== "naver" && (
              <p id="platform-note" className="mt-3 rounded-xl bg-[#0f1620] px-4 py-3 text-xs leading-relaxed text-[#8a99ad]">
                <b className="text-[#c8d3e0]">{data.blog.platformLabel} 블로그는 공개된 글 목록(RSS)과 글 화면으로 분석합니다.</b> 방문자 수, 구독자 수, 댓글과 공감은 밖에서 읽을 수 없어 빼고 계산했습니다. 알고 있는 값은 값 직접 고치기에서 넣으면 점수에 들어갑니다. 블로그 메이트와 AI 브리핑 인용은 네이버 블로그 전용이라 여기에는 나오지 않습니다. 글마다 구글 기준 점검은 글 진단에서 글 주소로 볼 수 있습니다.
              </p>
            )}
            {data.blog.mateTopic && (
              <p className="mt-3 text-sm text-[#c8d3e0]">이 블로그의 주제는 {data.blog.topic}이고, 메이트 선정 주제로는 <b className="text-[#eef4fb]">{data.blog.mateTopic}</b>에 해당합니다. <Link href="/blog-check/mate" className="font-semibold text-[#22d3ee]">{data.blog.mateTopic} 메이트 순위 보기</Link></p>
            )}
            {(data.blog.mate || data.blog.citations || data.blog.influencer) && (
              <div id="mate-status" className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-[#c8d3e0]">
                {data.blog.mate?.is && <span className="rounded-md bg-[rgba(34,211,238,0.14)] px-2 py-1 font-bold text-[#22d3ee]">블로그 메이트{data.blog.mate.topic ? ` · ${data.blog.mate.topic}` : ""}{data.blog.mate.month ? ` · ${data.blog.mate.month}월 선정` : ""}</span>}
                {data.blog.mate && !data.blog.mate.is && <span className="rounded-md bg-[#0f1620] px-2 py-1 text-[#8a99ad]">아직 블로그 메이트가 아닙니다</span>}
                {data.blog.influencer && <span className="rounded-md bg-[rgba(167,139,250,0.16)] px-2 py-1 font-bold text-[#c4b5fd]">인플루언서</span>}
                {data.blog.citations && <span>AI 브리핑 인용 누적 <b className="text-[#eef4fb]">{data.blog.citations.total.toLocaleString()}</b>회 · {data.blog.citations.monthNo ? `${data.blog.citations.monthNo}월` : "이번 달"} <b className="text-[#eef4fb]">{data.blog.citations.month.toLocaleString()}</b>회 · {data.blog.citations.selectionMonthNo ? `${data.blog.citations.selectionMonthNo}월(선정 기준)` : "선정 기준 달"} <b className="text-[#eef4fb]">{data.blog.citations.selection.toLocaleString()}</b>회</span>}
              </div>
            )}
            {(!data.blog.platform || data.blog.platform === "naver") && <SelectionTiming className="mt-3" />}
            <p className="mt-3 text-xs text-[#56657a]">{other ? `공개된 글 목록(RSS)에서 ${data.blog.listCount}건을 읽었고,` : `공개 글 목록 ${data.blog.listCount}건과 RSS ${data.blog.rssCount}건을 읽었고,`} 쌓아 둔 글은 모두 {data.blog.storedCount}건입니다. 발행 현황은 최근 {d.stats.coverageDays}일 기준입니다.</p>
          </Card>
          </div>

          <div id="sec-grade" className="grid scroll-mt-28 gap-5 lg:grid-cols-3">
            <Card title="블로그 점수 (종합)" right={<ShareCard data={{ title: data.blog.title, blogId: data.blog.blogId, score: d.overall.score, grade: d.overall.grade, a: d.a.score, aGrade: d.a.grade, b: d.b.score, bGrade: d.b.grade, date: (data.analyzedAt ? new Date(data.analyzedAt) : new Date()).toLocaleDateString("ko-KR"), estimated: d.overall.estimated }} />}>
              <Gauge value={d.overall.score} grade={d.overall.grade} note={d.overall.estimated ? "추정" : undefined} />
              <p className="mt-1 text-center text-xs text-[#8a99ad]">이 화면의 대표 점수입니다. 옆의 두 지수를 7:3으로 합쳤습니다.</p>
            </Card>
            {(["a", "b"] as const).map((k) => (
              <Card key={k} title={d[k].label}>
                <Gauge value={d[k].score} grade={d[k].grade} note={d[k].estimated ? "추정" : undefined} />
                <p className="mt-1 text-center text-xs text-[#8a99ad]">{k === "a" ? "블로그 운영 상태: 운영 기간, 발행, 반응, 최신성" : "최근 글의 모양: 경험, 주제 일관성, 가독성"}</p>
                <div className="mt-2 text-center"><button type="button" className={btnGhostCls} onClick={() => { setTab(k); document.getElementById("detail")?.scrollIntoView({ behavior: "smooth" }); }}>자세히 보기</button></div>
              </Card>
            ))}
          </div>
          <details id="score-help" className="rounded-2xl border border-[rgba(138,153,173,0.18)] bg-[#131b28] px-5 py-3.5 text-sm text-[#c8d3e0]">
            <summary className="cursor-pointer font-semibold text-[#eef4fb]">점수가 여러 개인데 무엇을 보면 되나요</summary>
            <ul className="mt-3 space-y-1.5 leading-relaxed">
              <li><b className="text-[#eef4fb]">블로그 점수</b> · 블로그 전체의 대표 점수입니다. 이 점수 하나만 따라가도 됩니다.</li>
              <li><b className="text-[#eef4fb]">최적화 지수, {data.diagnosis.b.label}</b> · 블로그 점수를 이루는 두 세부 지수입니다. 어느 쪽이 낮은지 볼 때만 씁니다.</li>
              <li><b className="text-[#eef4fb]">글 점수</b> · 글 한 편의 품질입니다. &quot;추정&quot;이 붙은 점수는 본문을 규칙으로만 본 값이라, 문장을 읽고 채점하는 AI 정밀 채점보다 높게 나올 수 있습니다.</li>
              {(!data.blog.platform || data.blog.platform === "naver") && <li><b className="text-[#eef4fb]">메이트 준비도</b> · 같은 주제의 메이트 블로그들과 견준 별도 점수입니다. 메이트 적합도는 내 글의 모양만 보고, 준비도는 인용수와 발행량까지 메이트와 비교합니다. <Link href="/blog-check/ready" className="font-semibold text-[#22d3ee] underline">메이트 준비도 보기</Link></li>}
            </ul>
          </details>

          <div id="sec-publish" className="grid scroll-mt-28 gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Card title="발행 캘린더 (최근 37일)" right={<span className="text-xs text-[#8a99ad]">발행한 날 {d.stats.activeDays30}일 · 하루 평균 {d.stats.perDay}건</span>}>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(38px,1fr))] gap-1.5">
                {d.calendar.map((c) => (
                  <div key={c.date} title={`${c.date} ${c.count}건`} className="rounded-lg px-1 py-1.5 text-center"
                    style={{ background: c.count ? `rgba(34,211,238,${0.18 + 0.6 * (c.count / maxCal)})` : "#0f1620" }}>
                    <p className="text-[10px] text-[#8a99ad]">{Number(c.date.slice(5, 7))}/{Number(c.date.slice(8))}</p>
                    <p className={`text-sm font-bold ${c.count ? "text-[#eef4fb]" : "text-[#56657a]"}`}>{c.count}</p>
                  </div>
                ))}
              </div>
              {d.rhythm && d.rhythm.total > 0 && (() => {
                const names = ["월", "화", "수", "목", "금", "토", "일"];
                const wMax = Math.max(1, ...d.rhythm.weekdays);
                const sMax = Math.max(1, ...d.rhythm.slots.map((x) => x.count));
                const bestDay = names[d.rhythm.weekdays.indexOf(wMax)];
                const quiet = names.filter((_, i) => d.rhythm!.weekdays[i] === 0);
                const bestSlot = d.rhythm.slots.find((x) => x.count === sMax)!;
                return (
                  <div id="rhythm" className="mt-5 border-t border-[rgba(138,153,173,0.14)] pt-4">
                    <p className="text-[13px] font-bold text-[#eef4fb]">발행 습관</p>
                    <div className="mt-2 grid gap-4 sm:grid-cols-2">
                      <div className="flex items-end gap-1.5" role="img" aria-label={`요일별 발행 건수: ${names.map((n, i) => `${n} ${d.rhythm!.weekdays[i]}건`).join(", ")}`}>
                        {d.rhythm.weekdays.map((c, i) => (
                          <div key={names[i]} className="flex-1 text-center">
                            <p className="text-[11px] text-[#c8d3e0]">{c}</p>
                            <div className="mx-auto mt-0.5 w-full rounded-t" style={{ height: `${6 + 44 * (c / wMax)}px`, background: c ? C.cyan : "#1a2333", opacity: c ? 0.35 + 0.65 * (c / wMax) : 1 }} />
                            <p className="mt-1 text-[11px] text-[#8a99ad]">{names[i]}</p>
                          </div>
                        ))}
                      </div>
                      <div className="space-y-1.5">
                        {d.rhythm.slots.map((x) => (
                          <div key={x.label} className="flex items-center gap-2 text-[11px]">
                            <span className="w-20 flex-none text-[#8a99ad]">{x.label}</span>
                            <span className="h-2.5 flex-1 overflow-hidden rounded bg-[#1a2333]"><span className="block h-full rounded" style={{ width: `${(x.count / sMax) * 100}%`, background: C.cyan }} /></span>
                            <span className="w-8 flex-none text-right text-[#c8d3e0]">{x.count}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <p className="mt-3 text-xs leading-relaxed text-[#8a99ad]">
                      가장 많이 올린 요일은 <b className="text-[#eef4fb]">{bestDay}요일</b>, 시간대는 <b className="text-[#eef4fb]">{bestSlot.label}</b>입니다.
                      {quiet.length > 0 && quiet.length < 7 && <> {quiet.join("·")}요일에는 올린 글이 없습니다.</>}
                      {" "}{d.rhythm.maxGap === 0 ? "쉰 날 없이 매일 올렸습니다." : <>가장 길게 쉰 기간은 <b style={{ color: d.rhythm.maxGap >= 4 ? C.warn : "#eef4fb" }}>{d.rhythm.maxGap}일</b>입니다{d.rhythm.maxGap >= 4 ? ". 활동성 점수는 쉬는 날이 길수록 깎이니 빈 요일부터 채워 보세요." : "."}</>}
                    </p>
                  </div>
                );
              })()}
            </Card>
            <Card title="주제별 발행 건수">
              {d.topics.map((t) => <Bar key={t.name} label={t.name} got={t.count} max={maxTopic} right={`${t.count}건`} />)}
            </Card>
          </div>

          <div id="detail" className="scroll-mt-28">
            <Card title="진단 상세">
              <div className="mb-5 flex flex-wrap gap-2" role="tablist">
                {([["all", "종합"], ["a", "A. 최적화 지수"], ["b", `B. ${data.diagnosis.b.label}`]] as [Tab, string][]).map(([k, l]) => (
                  <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                    className={`min-h-[40px] rounded-xl px-4 text-sm font-semibold ${tab === k ? "bg-[#22d3ee] text-[#04141a]" : "bg-[#0f1620] text-[#8a99ad] hover:text-[#eef4fb]"}`}>{l}</button>
                ))}
                <button type="button" onClick={() => document.getElementById("posts")?.scrollIntoView({ behavior: "smooth" })} className="min-h-[40px] rounded-xl bg-[#0f1620] px-4 text-sm font-semibold text-[#8a99ad] hover:text-[#eef4fb]">C. 게시글 진단 ↓</button>
              </div>
              {tab === "all" && (
                <div className="grid gap-5 md:grid-cols-2">
                  <div><Gauge value={d.overall.score} grade={d.overall.grade} size={260} />
                    <Radar labels={[...d.a.axes, ...d.b.axes].map((a) => a.label)} sets={[{ v: [...d.a.axes, ...d.b.axes].map((a) => (a.got ?? 0) / a.max), color: C.cyan }]} /></div>
                  <div>
                    <p className="mb-2 text-sm font-bold text-[#eef4fb]">가장 먼저 올릴 곳</p>
                    {[...d.a.axes.map((a) => ({ ...a, of: d.a.label })), ...d.b.axes.map((a) => ({ ...a, of: d.b.label }))]
                      .filter((a) => a.got != null).sort((x, y) => (x.got! / x.max) - (y.got! / y.max)).slice(0, 4)
                      .map((a) => <Bar key={a.of + a.key} label={a.label} got={a.got} max={a.max} />)}
                    <p className="mt-4 text-xs text-[#56657a]">이 점수는 네이버 공식 등급이 아니라 공개 자료로 직접 계산한 값입니다. 직접 입력하지 않은 항목은 빼고 계산해 추정으로 표시합니다.</p>
                  </div>
                </div>
              )}
              {tab === "a" && <IndexDetail idx={d.a} />}
              {tab === "b" && <IndexDetail idx={d.b} />}
            </Card>
          </div>

          <div id="posts" className="scroll-mt-28">
            <Card title="C. 게시글 진단" right={<Link href="/blog-check/draft" className={btnGhostCls}>새 초안 진단</Link>}>
              {data.scoredAvg ? (
                <div className="grid items-center gap-4 md:grid-cols-2">
                  <div className="mx-auto w-full max-w-[300px]"><Gauge value={data.scoredAvg.total} grade={gradeOf(data.scoredAvg.total)} size={300} /></div>
                  {data.scoredAvg.axes && <div className="mx-auto w-full max-w-[320px]"><Radar labels={data.scoredAvg.axes.map((a) => a.label)} sets={[{ v: data.scoredAvg.axes.map((a) => a.ratio), color: C.cyan }]} /></div>}
                </div>
              ) : <Empty>아직 채점한 글이 없습니다. 분석하기를 누르면 최근 글의 본문을 읽어 채점합니다.</Empty>}
              {data.scoredAvg && <p className="mt-2 text-xs text-[#8a99ad]">※ 최근 글 {data.scoredAvg.count}편의 평균입니다. 요즘 글을 더 크게 반영합니다(최신 10편 3배, 그다음 10편 2배). {data.scoredAvg.ai > 0 ? `${data.scoredAvg.ai}편은 AI 정밀 채점, 나머지는 본문을 읽어 규칙만으로 낸 추정 점수입니다.` : "모두 본문을 읽어 규칙만으로 낸 추정 점수라, 문장을 읽고 채점하는 AI 정밀 채점보다 높게 나올 수 있습니다. 글마다 \"진단\"을 누르면 AI 정밀 채점을 받을 수 있습니다."}</p>}
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button type="button" id="expo-check" onClick={checkExposure} disabled={expoBusy} className={btnGhostCls}>{expoBusy ? "확인하는 중" : "글 누락 확인 (최근 8편)"}</button>
                {expoMsg && <span id="expo-msg" className="text-xs text-[#8a99ad]">{expoMsg}</span>}
              </div>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[800px] text-sm">
                  <thead><tr className="border-b border-[rgba(138,153,173,0.24)] text-left text-xs text-[#8a99ad]">
                    <th className="py-2.5 pr-3 font-semibold">제목</th><th className="px-2 font-semibold">등급</th><th className="px-2 font-semibold">본문 신호</th><th className="px-2 font-semibold">고칠 점</th><th className="px-2 font-semibold">검색 노출</th><th className="px-2 font-semibold">댓글+공감</th><th className="px-2 text-right font-semibold">진단</th></tr></thead>
                  <tbody>
                    {data.recent.slice(0, more ? 30 : 8).map((p) => {
                      const n = p.fixes ? p.fixes.length : null;
                      const open = openFix === p.url;
                      const href = `/blog-check/draft?stage=post&auto=1&title=${encodeURIComponent(p.title)}&url=${encodeURIComponent(p.url)}`;
                      return (
                        <Fragment key={p.url}>
                          <tr className={`border-b border-[rgba(138,153,173,0.1)] ${open ? "bg-[#0f1620]" : ""}`}>
                            <td className="py-3 pr-3">
                              <a href={p.url} target="_blank" rel="noopener noreferrer" className="font-bold text-[#eef4fb] hover:text-[#22d3ee]">{p.title}</a>
                              <p className="mt-0.5 text-xs text-[#56657a]">{[fmtDate(p.publishedAt), p.category, p.pre ? `발행 전 ${p.pre.grade} ${p.pre.total}` : ""].filter(Boolean).join(" · ")}</p>
                            </td>
                            <td className="whitespace-nowrap px-2">{p.post ? <><GradeBadge grade={p.post.grade} score={p.post.total} />{!p.post.ai && <span className="ml-1 text-[11px] text-[#56657a]">추정</span>}</> : <span className="text-[#56657a]">–</span>}</td>
                            <td className="whitespace-nowrap px-2 text-xs text-[#8a99ad]">{p.signals ? <><b className="text-[#c8d3e0]">{p.signals.chars.toLocaleString()}</b>자 · 사진 <b className="text-[#c8d3e0]">{p.signals.photos}</b>{p.signals.heads != null && <> · 소제목 <b className="text-[#c8d3e0]">{p.signals.heads}</b></>}</> : "–"}</td>
                            <td className="px-2">{n == null ? <span className="text-xs text-[#56657a]">{p.post ? "다시 분석 필요" : "–"}</span> : n === 0 ? <span className="text-xs font-bold" style={{ color: C.good }}>없음</span> : (
                              <button type="button" aria-expanded={open} onClick={() => setOpenFix(open ? "" : p.url)} className="whitespace-nowrap rounded-md px-2 py-1 text-xs font-bold hover:bg-[#1a2333]" style={{ color: n >= 3 ? C.bad : C.warn }}>{n}건 {open ? "▴" : "▾"}</button>
                            )}</td>
                            <td className="whitespace-nowrap px-2 text-xs" title={expo[p.url]?.note}>{(() => {
                              const x = expo[p.url];
                              if (!x) return <span className="text-[#56657a]">–</span>;
                              if (x.state === "found") return <b style={{ color: C.good }}>검색됨 · {x.rank}번째</b>;
                              if (x.state === "missing") return <b style={{ color: C.bad }}>안 잡힘</b>;
                              if (x.state === "wait") return <b style={{ color: C.warn }}>반영 대기</b>;
                              if (x.state === "unsure") return <span className="text-[#8a99ad]">블로그 검색엔 없음</span>;
                              return <span className="text-[#56657a]">확인 실패</span>;
                            })()}</td>
                            <td className="px-2 text-[#8a99ad]">{p.reactions ?? "–"}</td>
                            <td className="pl-2 text-right"><Link className="whitespace-nowrap font-semibold text-[#22d3ee]" href={href}>진단</Link></td>
                          </tr>
                          {open && p.fixes && (
                            <tr className="border-b border-[rgba(138,153,173,0.1)] bg-[#0f1620]">
                              <td colSpan={7} className="px-4 pb-4 pt-1">
                                <p className="text-xs font-bold" style={{ color: C.bad }}>고칠 점 {p.fixes.length}개</p>
                                <ol className="mt-2 space-y-2.5 text-[13px] leading-relaxed text-[#c8d3e0]">
                                  {p.fixes.map((f, i) => (
                                    <li key={f.label} className="flex gap-2">
                                      <b className="flex-none text-[#eef4fb]">{i + 1}.</b>
                                      <span><b className="text-[#eef4fb]">{axisName(f.axis)} · {f.label}</b> <span className="text-[#8a99ad]">({f.got}/{f.max}점)</span><br />{f.text}</span>
                                    </li>
                                  ))}
                                  {!p.quick.ok && <li className="flex gap-2"><b className="flex-none text-[#eef4fb]">+</b><span><b className="text-[#eef4fb]">제목 점검</b><br />{p.quick.issues.join(", ")}</span></li>}
                                </ol>
                                <p className="mt-3 text-xs text-[#8a99ad]">글쓰기 화면에서 위 내용을 고친 뒤 다시 분석하면 점수가 갱신됩니다. <Link href={href} className="font-semibold text-[#22d3ee]">문장별 고친 예시까지 보기 (글 진단)</Link></p>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {data.recent.length > 8 && <button type="button" className={`${btnGhostCls} mt-4`} onClick={() => setMore((v) => !v)}>{more ? "접기" : `최신글 더보기 (+${Math.min(30, data.recent.length) - 8})`}</button>}
              <p className="mt-3 text-xs text-[#56657a]">고칠 점은 본문을 읽어 규칙으로 찾은 것입니다. 분석할 때마다 새 글을 15편까지 더 읽습니다. 글 누락 확인은 글 제목 그대로 네이버 블로그 검색을 해서 결과 100건 안에 그 글이 있는지 봅니다. 실제 검색 화면의 순위와는 다를 수 있고, &quot;안 잡힘&quot;이 이틀 넘게 이어지면 누락을 의심해 볼 만합니다.</p>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
