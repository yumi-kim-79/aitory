"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bar, btnCls, btnGhostCls, Card, Empty, Gauge, GradeBadge, inputCls, Radar, useApi, C } from "@/components/blog-check/ui";
import type { BlogDiagnosis, IndexScore, ManualStats } from "@/lib/blog-check/blog-score";

interface Recent {
  logNo: string; url: string; title: string; category: string; publishedAt: string;
  quick: { ok: boolean; issues: string[] };
  pre: { total: number; grade: string } | null;
  post: { total: number; grade: string; findings: number | null } | null;
}
interface Result {
  blog: { blogId: string; title: string; description: string; rssCount: number; storedCount: number };
  diagnosis: BlogDiagnosis;
  scoredAvg: { count: number; total: number } | null;
  recent: Recent[];
}
type Tab = "all" | "a" | "b" | "c";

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

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("blogcheck-blog") || "null");
      if (saved?.blog) { setBlog(saved.blog); setManual(saved.manual || {}); }
    } catch { /* 저장된 값 없음 */ }
  }, []);

  const run = async (m: ManualStats = manual) => {
    if (!blog.trim() || loading) return;
    setLoading(true); setError("");
    try {
      const res = await api("/api/blog-check/blog", { body: { blog, manual: m } });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "분석에 실패했습니다.");
      setData(json);
      try { localStorage.setItem("blogcheck-blog", JSON.stringify({ blog, manual: m })); } catch { /* 무시 */ }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setLoading(false); }
  };

  const d = data?.diagnosis;
  const setM = (k: keyof ManualStats, v: string, type: string) =>
    setManual((p) => ({ ...p, [k]: v === "" ? undefined : type === "number" ? Number(v) : v }));
  const maxCal = d ? Math.max(1, ...d.calendar.map((c) => c.count)) : 1;
  const maxTopic = d ? Math.max(1, ...d.topics.map((t) => t.count)) : 1;
  const info = d && [
    ["이웃 수", manual.neighbors?.toLocaleString()],
    ["최근 30일 발행량", `${d.stats.posts30d}건`],
    ["총 게시물 수", manual.totalPosts?.toLocaleString()],
    ["오늘 방문자 수", manual.todayVisitors?.toLocaleString()],
    ["총 방문자 수", manual.totalVisitors?.toLocaleString()],
    ["첫 게시물 발행일", manual.firstPostDate],
  ];

  return (
    <div>
      <h1 className="mt-8 text-3xl font-bold text-[#eef4fb]">블로그 분석</h1>
      <p className="mt-2 text-sm text-[#8a99ad]">블로그 아이디만 넣으면 최근 글을 읽어 등급, 두 지수, 발행 현황, 글별 진단을 한 화면에 보여 줍니다.</p>

      <form className="mt-5 flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); run(); }}>
        <input id="blog-id" className={inputCls} value={blog} onChange={(e) => setBlog(e.target.value)} placeholder="블로그 아이디 또는 주소 (예: blog.naver.com/아이디)" aria-label="블로그 아이디 또는 주소" />
        <button className={`${btnCls} flex-none`} disabled={loading}>{loading ? "분석 중" : "분석하기"}</button>
      </form>
      {error && <p className="mt-3 rounded-xl bg-[rgba(251,113,133,0.12)] px-4 py-3 text-sm text-[#fb7185]">{error}</p>}

      {!data && !loading && <div className="mt-8"><Empty>아직 분석한 블로그가 없습니다. 위에 아이디를 넣고 분석하기를 누르세요.</Empty></div>}

      {data && d && info && (
        <div className="mt-6 space-y-5">
          <Card title={<>{data.blog.title || data.blog.blogId} <span className="ml-1 text-xs font-normal text-[#8a99ad]">{data.blog.blogId}</span></>}
            right={<button type="button" className={btnGhostCls} onClick={() => setShowManual((v) => !v)}>{showManual ? "입력 닫기" : "블로그 정보 직접 입력"}</button>}>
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
                  <label key={f.key} className="text-xs text-[#8a99ad]">{f.label}
                    <input id={`m-${f.key}`} type={f.type} min={0} className={`${inputCls} mt-1`} value={manual[f.key] ?? ""} onChange={(e) => setM(f.key, e.target.value, f.type)} />
                  </label>
                ))}
                <div className="col-span-full flex flex-wrap items-center gap-3">
                  <button className={btnCls}>반영해서 다시 계산</button>
                  <span className="text-xs text-[#56657a]">이웃 수와 방문자 수는 네이버가 공개 자료로 주지 않아 블로그 통계에서 보고 넣습니다. 이 브라우저에 기억됩니다.</span>
                </div>
              </form>
            )}
            <p className="mt-3 text-xs text-[#56657a]">공개 RSS의 최근 {data.blog.rssCount}건을 읽었고, 지금까지 쌓아 둔 글은 {data.blog.storedCount}건입니다. 발행 현황은 최근 {d.stats.coverageDays}일을 기준으로 계산했습니다.</p>
          </Card>

          <div className="grid gap-5 lg:grid-cols-3">
            <Card title="블로그 진단 등급 (종합)">
              <Gauge value={d.overall.score} grade={d.overall.grade} note={d.overall.estimated ? "추정" : undefined} />
              <p className="mt-1 text-center text-xs text-[#8a99ad]">최적화 지수 70% + 메이트 적합도 30%</p>
            </Card>
            {(["a", "b"] as const).map((k) => (
              <Card key={k} title={d[k].label}>
                <Gauge value={d[k].score} grade={d[k].grade} note={d[k].estimated ? "추정" : undefined} />
                <div className="mt-2 text-center"><button type="button" className={btnGhostCls} onClick={() => { setTab(k); document.getElementById("detail")?.scrollIntoView({ behavior: "smooth" }); }}>자세히 보기</button></div>
              </Card>
            ))}
          </div>

          <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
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
            </Card>
            <Card title="주제별 발행 건수">
              {d.topics.map((t) => <Bar key={t.name} label={t.name} got={t.count} max={maxTopic} right={`${t.count}건`} />)}
            </Card>
          </div>

          <div id="detail" className="scroll-mt-20">
            <Card title="진단 상세">
              <div className="mb-5 flex flex-wrap gap-2" role="tablist">
                {([["all", "종합"], ["a", "A. 최적화 지수"], ["b", "B. 메이트 적합도"], ["c", "C. 게시글 진단"]] as [Tab, string][]).map(([k, l]) => (
                  <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                    className={`min-h-[40px] rounded-xl px-4 text-sm font-semibold ${tab === k ? "bg-[#22d3ee] text-[#04141a]" : "bg-[#0f1620] text-[#8a99ad] hover:text-[#eef4fb]"}`}>{l}</button>
                ))}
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
              {tab === "c" && (
                data.scoredAvg
                  ? <div className="mx-auto max-w-sm text-center"><Gauge value={data.scoredAvg.total} size={260} /><p className="text-sm text-[#8a99ad]">발행 후 진단한 글 {data.scoredAvg.count}편의 평균입니다. 글별 점수는 아래 표에 있습니다.</p></div>
                  : <Empty>아직 발행 후 진단한 글이 없습니다. 아래 표에서 글을 골라 진단하면 평균이 여기에 나옵니다.</Empty>
              )}
            </Card>
          </div>

          <Card title="최근 게시글 진단" right={<Link href="/blog-check/draft" className={btnGhostCls}>새 초안 진단</Link>}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead><tr className="border-b border-[rgba(138,153,173,0.18)] text-left text-xs text-[#8a99ad]">
                  <th className="py-2 pr-3 font-medium">제목</th><th className="px-2 font-medium">발행 전</th><th className="px-2 font-medium">발행 후</th><th className="px-2 font-medium">제목 점검</th><th className="px-2 font-medium">발행일</th><th /></tr></thead>
                <tbody>
                  {data.recent.map((p) => (
                    <tr key={p.url} className="border-b border-[rgba(138,153,173,0.1)]">
                      <td className="py-2.5 pr-3"><a href={p.url} target="_blank" rel="noopener noreferrer" className="text-[#eef4fb] hover:text-[#22d3ee]">{p.title}</a><span className="ml-2 text-xs text-[#56657a]">{p.category}</span></td>
                      <td className="px-2">{p.pre ? <GradeBadge grade={p.pre.grade} score={p.pre.total} /> : <span className="text-[#56657a]">–</span>}</td>
                      <td className="px-2">{p.post ? <GradeBadge grade={p.post.grade} score={p.post.total} /> : <span className="text-[#56657a]">–</span>}</td>
                      <td className="px-2 text-xs" style={{ color: p.quick.ok ? C.good : C.warn }}>{p.quick.ok ? "좋음" : p.quick.issues.join(", ")}</td>
                      <td className="whitespace-nowrap px-2 text-[#8a99ad]">{fmtDate(p.publishedAt)}</td>
                      <td className="pl-2 text-right"><Link className="whitespace-nowrap font-semibold text-[#22d3ee]" href={`/blog-check/draft?stage=post&title=${encodeURIComponent(p.title)}&url=${encodeURIComponent(p.url)}`}>진단</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-[#56657a]">{data.recent.length}건 표시 중. 글 본문은 자동으로 가져오지 않습니다. 진단을 누른 뒤 본문을 붙여넣으면 발행 후 점수가 이 표에 채워집니다.</p>
          </Card>
        </div>
      )}
    </div>
  );
}
