"use client";

import { BcLink as Link } from "@/components/blog-check/site";
import { useEffect, useState } from "react";
import { btnCls, btnGhostCls, C, Card, Empty, inputCls, scoreColor, useApi } from "@/components/blog-check/ui";
import { errBox, noteBox, useMyBlog } from "@/components/blog-check/my-blog";
import type { Idea, RivalResult, TitleResult } from "@/lib/blog-check/write-prep";
import { PlanTag, UpgradeHint, usePlan, WriteResultView } from "@/components/blog-check/plan-ui";
import type { WriteResult } from "@/lib/blog-check/ai-write";

const num = (n: number | null | undefined) => (n == null ? "–" : n.toLocaleString());
const th = "px-2 py-2 text-right font-medium";
const td = "px-2 py-2.5 text-right tabular-nums";

function Ideas({ onTitle }: { onTitle: (keyword: string) => void }) {
  const api = useApi();
  const my = useMyBlog();
  const [seeds, setSeeds] = useState("");
  const [found, setFound] = useState<number | null>(null);
  const [ideas, setIdeas] = useState<Idea[] | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const call = async (body: Record<string, unknown>) => {
    const r = await api("/api/blog-check/ideas", { body });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || "글감을 찾지 못했습니다.");
    return j;
  };
  const readSeeds = async (blog: string) => {
    setBusy("seed"); setError("");
    try { const j = await call({ blog }); setFound(j.titles); if (j.seeds?.length) setSeeds(j.seeds.slice(0, 3).join(", ")); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(""); }
  };
  const ready = my.loaded, firstBlog = my.loaded ? my.blog : "";
  useEffect(() => { if (ready && firstBlog) readSeeds(firstBlog); }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const [mode, setMode] = useState<"trend" | "gap">("trend");
  const run = async (m: "trend" | "gap" = "trend") => {
    setBusy(m === "gap" ? "gap" : "run"); setError("");
    try { const j = await call({ blog: my.blog, mode: m, seeds: seeds.split(/[,\n]/).map((s) => s.trim()).filter(Boolean) }); setIdeas(j.ideas); setNotes(j.notes || []); setMode(m); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(""); }
  };

  return (
    <Card title={ideas && mode === "gap" ? "경쟁이 적은 검색어 5개" : "이번 주 쓸 만한 글감 5개"}>
      <p className="text-[13px] leading-relaxed text-[#c8d3e0]">내 블로그가 다루는 주제의 연관 검색어 중에서, 아직 쓰지 않았고 요즘 검색이 오르는 것을 골라 드립니다.</p>
      <div className="mt-3 grid gap-2 md:grid-cols-[minmax(0,1fr)_auto]">
        <input id="idea-blog" className={inputCls} value={my.blog} onChange={(e) => my.setBlog(e.target.value)} placeholder="내 블로그 아이디 또는 주소" aria-label="내 블로그 아이디 또는 주소" />
        <button type="button" className={btnGhostCls} disabled={!!busy || !my.blog.trim()} onClick={() => readSeeds(my.blog)}>{busy === "seed" ? "읽는 중" : "내 글에서 주제 뽑기"}</button>
      </div>
      <form className="mt-2 grid gap-2 md:grid-cols-[minmax(0,1fr)_auto]" onSubmit={(e) => { e.preventDefault(); run(); }}>
        <input id="idea-seeds" className={inputCls} value={seeds} onChange={(e) => setSeeds(e.target.value)} placeholder="내 주제 낱말 (쉼표로 구분, 최대 3개) 예: 아이폰, 챗GPT, 엑셀" aria-label="내 주제 낱말" />
        <div className="flex flex-wrap gap-2">
          <button id="idea-run" className={btnCls} disabled={!!busy || !seeds.trim()}>{busy === "run" ? "찾는 중" : "글감 찾기"}</button>
          <button id="idea-gap" type="button" className={btnGhostCls + " !min-h-[44px]"} disabled={!!busy || !seeds.trim()} onClick={() => run("gap")}>{busy === "gap" ? "찾는 중" : "경쟁이 적은 검색어 추천받기"}</button>
        </div>
      </form>
      {found != null && <p className="mt-2 text-xs text-[#56657a]">내 글 {found}편의 제목과 태그에서 자주 나온 낱말을 넣어 두었습니다. 내 블로그 주제에 맞게 고쳐 쓰세요. 이미 쓴 글과 겹치는 검색어는 빼고 찾습니다.</p>}
      {error && <p className={errBox}>{error}</p>}
      <div className="mt-4">
        {!ideas ? <Empty>주제 낱말을 확인하고 글감 찾기를 누르세요. 20초쯤 걸립니다.</Empty> : !ideas.length ? <Empty>맞는 글감을 찾지 못했습니다. 주제 낱말을 바꿔 보세요.</Empty> : (
          <ol className="space-y-3">{ideas.map((x, i) => (
            <li key={x.keyword} className="rounded-xl bg-[#0f1620] px-4 py-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-sm font-bold text-[#22d3ee]">{i + 1}</span>
                <span className="text-[17px] font-bold text-[#eef4fb]">{x.keyword}</span>
                {x.match30d != null && x.match30d <= 3 && <span className="rounded-md bg-[rgba(52,211,153,0.14)] px-2 py-0.5 text-xs font-bold text-[#34d399]">빈틈</span>}
                {x.growth != null && Math.abs(x.growth) >= 10 && <span className="rounded-md px-2 py-0.5 text-xs font-bold" style={{ color: x.growth > 0 ? C.good : C.bad, background: `${x.growth > 0 ? C.good : C.bad}22` }}>{x.growth > 0 ? "+" : ""}{x.growth}%</span>}
                <span className="text-xs text-[#56657a]">{x.seed}에서 나온 검색어</span>
              </div>
              <p className="mt-1 text-[13px] text-[#c8d3e0]">{x.why}</p>
              {x.match30d == null && <p className="mt-1 text-xs text-[#8a99ad]">최근 30일 블로그 글 {num(x.monthlyPosts)}편{x.saturation != null ? ` · 포화율 ${x.saturation}%` : ""}</p>}
              <div className="mt-2 flex flex-wrap gap-3 text-xs font-semibold">
                <Link className="text-[#22d3ee] underline" href={`/blog-check/keyword?q=${encodeURIComponent(x.keyword)}`}>키워드 자세히 보기</Link>
                <button type="button" className="text-[#22d3ee] underline" onClick={() => onTitle(x.keyword)}>이 검색어로 제목 비교</button>
              </div>
            </li>
          ))}</ol>
        )}
      </div>
      {notes.map((n) => <p key={n} className="mt-2 text-xs text-[#fbbf24]">{n}</p>)}
      <p className="mt-3 text-xs text-[#56657a]">글감 찾기는 요즘 검색이 오르는 순서로, 경쟁이 적은 검색어 추천받기는 최근 30일 동안 같은 검색어를 제목에 쓴 글이 적은 순서로 고릅니다. 검색량은 네이버 검색광고의 월간 검색수입니다. 글을 대신 써 주지는 않습니다.</p>
    </Card>
  );
}

function Titles({ keyword }: { keyword: string }) {
  const api = useApi();
  const [rows, setRows] = useState([{ title: "", keyword: "" }, { title: "", keyword: "" }, { title: "", keyword: "" }]);
  const [res, setRes] = useState<{ results: TitleResult[]; best: number; notes: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // 글감에서 넘어온 검색어를 비어 있는 검색어 칸에 채운다
  const [seen, setSeen] = useState("");
  if (keyword && keyword !== seen) { setSeen(keyword); setRows((rs) => rs.map((r) => ({ ...r, keyword }))); }
  const set = (i: number, k: "title" | "keyword", v: string) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const filled = rows.filter((r) => r.title.trim());
  const run = async () => {
    setBusy(true); setError("");
    try {
      const r = await api("/api/blog-check/titles", { body: { titles: filled } });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "비교하지 못했습니다.");
      setRes(j);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  return (
    <Card title="제목 비교">
      <p className="text-[13px] leading-relaxed text-[#c8d3e0]">제목 후보를 2~3개 넣으면 검색량, 최근 경쟁 글 수, 제목 규칙으로 어느 쪽이 나은지 알려 드립니다. 검색어를 비워 두면 제목 앞 두 낱말을 검색어로 봅니다.</p>
      <form id="title-form" className="mt-3 space-y-2" onSubmit={(e) => { e.preventDefault(); run(); }}>
        {rows.map((r, i) => (
          <div key={i} className="grid gap-2 md:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
            <input id={`title-${i}`} className={inputCls} value={r.title} onChange={(e) => set(i, "title", e.target.value)} placeholder={`제목 후보 ${i + 1}${i === 2 ? " (선택)" : ""}`} aria-label={`제목 후보 ${i + 1}`} />
            <input id={`title-kw-${i}`} className={inputCls} value={r.keyword} onChange={(e) => set(i, "keyword", e.target.value)} placeholder="노리는 검색어(선택)" aria-label={`제목 후보 ${i + 1}의 검색어`} />
          </div>
        ))}
        <button id="title-run" className={btnCls} disabled={busy || filled.length < 2}>{busy ? "비교 중" : "제목 비교하기"}</button>
      </form>
      {error && <p className={errBox}>{error}</p>}
      {res && (
        <div className="mt-4 grid gap-3 md:grid-cols-3">{res.results.map((t, i) => (
          <div key={i} className="rounded-xl px-4 py-3" style={{ background: "#0f1620", border: `1px solid ${i === res.best ? C.good : "transparent"}` }}>
            {i === res.best && <p className="text-xs font-bold text-[#34d399]">가장 나은 제목</p>}
            <p className="mt-0.5 font-bold leading-snug text-[#eef4fb]">{t.title}</p>
            <p className="mt-2 text-3xl font-bold" style={{ color: scoreColor(t.score) }}>{t.score}<span className="ml-1 text-xs font-normal text-[#8a99ad]">점</span></p>
            <dl className="mt-2 space-y-1 text-[13px] text-[#c8d3e0]">
              <div className="flex justify-between gap-2"><dt className="text-[#8a99ad]">검색어</dt><dd className="text-right">{t.keyword || "–"}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-[#8a99ad]">월간 검색량</dt><dd>{num(t.volume)}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-[#8a99ad]">30일 경쟁 글</dt><dd>{t.match30d == null ? "–" : `${t.match30d}편`}</dd></div>
            </dl>
            <ul className="mt-2 space-y-1 text-xs leading-relaxed">{t.checks.map((c) => <li key={c.label} style={{ color: c.ok ? C.dim : C.warn }}>{c.ok ? "좋음" : "고칠 점"} · {c.label}: {c.note}</li>)}</ul>
          </div>
        ))}</div>
      )}
      {res?.notes.map((n) => <p key={n} className="mt-2 text-xs text-[#fbbf24]">{n}</p>)}
      <p className="mt-3 text-xs text-[#56657a]">점수는 제목 규칙 40, 검색량 30, 경쟁 30으로 우리가 정한 기준입니다. 경쟁 글은 블로그 검색 상위 100건 중 최근 30일 안에 같은 검색어를 제목에 쓴 글 수입니다.</p>
    </Card>
  );
}

function Rivals() {
  const api = useApi();
  const [keyword, setKeyword] = useState("");
  const [mode, setMode] = useState<"paste" | "url">("paste");
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [photos, setPhotos] = useState("");
  const [res, setRes] = useState<RivalResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async () => {
    setBusy(true); setError("");
    try {
      const r = await api("/api/blog-check/rivals", { body: { keyword, ...(mode === "url" ? { url } : { title, body, photos }) } });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "비교하지 못했습니다.");
      setRes(j);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const tab = (m: "paste" | "url", label: string) => <button type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${mode === m ? "bg-[#22d3ee] text-[#04141a]" : "border border-[rgba(138,153,173,0.28)] text-[#8a99ad]"}`}>{label}</button>;
  const cmp = (mine: number, avg: number) => (mine >= avg * 0.8 ? C.good : mine >= avg * 0.5 ? C.warn : C.bad);
  return (
    <Card title="경쟁 글 비교">
      <p className="text-[13px] leading-relaxed text-[#c8d3e0]">같은 검색어의 상위 블로그 글 5편과 내 초안의 글자 수, 사진 수, 소제목 수를 나란히 보여 드립니다. 내 글을 비워 두면 상위 글만 봅니다.</p>
      <form className="mt-3 space-y-2" onSubmit={(e) => { e.preventDefault(); run(); }}>
        <input id="rival-kw" className={inputCls} value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="노리는 검색어" aria-label="노리는 검색어" />
        <div className="flex gap-2">{tab("paste", "초안 붙여넣기")}{tab("url", "올린 글 주소")}</div>
        {mode === "url" ? <input id="rival-url" className={inputCls} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="내 글 주소 (https://blog.naver.com/아이디/글번호)" aria-label="내 글 주소" /> : (
          <>
            <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_160px]">
              <input id="rival-title" className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="초안 제목(선택)" aria-label="초안 제목" />
              <input id="rival-photos" type="number" min={0} className={inputCls} value={photos} onChange={(e) => setPhotos(e.target.value)} placeholder="넣을 사진 수" aria-label="넣을 사진 수" />
            </div>
            <textarea id="rival-body" rows={6} className={inputCls} value={body} onChange={(e) => setBody(e.target.value)} placeholder="초안 본문을 붙여넣으세요. 소제목 줄은 앞에 ## 를 붙이면 정확히 셉니다." aria-label="초안 본문" />
          </>
        )}
        <button id="rival-run" className={btnCls} disabled={busy || !keyword.trim()}>{busy ? "상위 글 읽는 중" : "비교하기"}</button>
      </form>
      {error && <p className={errBox}>{error}</p>}
      {res && (
        <div className="mt-4">
          <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-sm">
            <thead><tr className="border-b border-[rgba(138,153,173,0.18)] text-xs text-[#8a99ad]"><th className="py-2 text-left font-medium">글</th><th className={th}>글자 수</th><th className={th}>사진</th><th className={th}>소제목</th><th className={th}>영상</th><th className={th}>목록·표</th></tr></thead>
            <tbody>
              {res.mine && res.avg && (
                <tr id="rival-mine" className="border-b border-[rgba(34,211,238,0.3)] bg-[rgba(34,211,238,0.06)] font-semibold"><td className="py-2.5 pl-2 text-left text-[#22d3ee]">내 글 · {res.mine.title}</td>
                  <td className={td} style={{ color: cmp(res.mine.chars, res.avg.chars) }}>{num(res.mine.chars)}</td><td className={td} style={{ color: cmp(res.mine.photos, res.avg.photos) }}>{res.mine.photos}</td><td className={td} style={{ color: cmp(res.mine.heads, res.avg.heads) }}>{res.mine.heads}</td><td className={`${td} text-[#eef4fb]`}>{res.mine.videos}</td><td className={`${td} text-[#eef4fb]`}>{res.mine.list ? "있음" : "없음"}</td></tr>
              )}
              {res.avg && <tr className="border-b border-[rgba(138,153,173,0.18)] font-semibold text-[#eef4fb]"><td className="py-2.5 text-left">상위 {res.rivals.length}편 평균</td><td className={td}>{num(res.avg.chars)}</td><td className={td}>{res.avg.photos}</td><td className={td}>{res.avg.heads}</td><td className={td}>{res.avg.videos}</td><td className={td}>{res.avg.list ? "절반 이상" : "절반 미만"}</td></tr>}
              {res.rivals.map((r) => (
                <tr key={r.url} className="border-b border-[rgba(138,153,173,0.1)] text-[#c8d3e0]"><td className="max-w-[320px] py-2.5 text-left"><a href={r.url} target="_blank" rel="noopener noreferrer" className="line-clamp-1 hover:text-[#22d3ee]">{r.rank}. {r.title}</a><span className="text-xs text-[#56657a]">{r.blogger}{r.ageDays != null ? ` · ${r.ageDays}일 전` : ""}</span></td>
                  <td className={td}>{num(r.chars)}</td><td className={td}>{r.photos}</td><td className={td}>{r.heads}</td><td className={td}>{r.videos}</td><td className={td}>{r.list ? "있음" : "없음"}</td></tr>
              ))}
            </tbody></table></div>
          {res.tips.length > 0 && <ul id="rival-tips" className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[#eef4fb]">{res.tips.map((t) => <li key={t}>{t}</li>)}</ul>}
          {res.notes.length > 0 && <div className={`${noteBox} mt-3`}>{res.notes.map((n) => <p key={n}>{n}</p>)}</div>}
        </div>
      )}
      <p className="mt-3 text-xs text-[#56657a]">순서는 네이버 검색 API의 정확도순이며 실제 검색 화면과 다를 수 있습니다. 길이와 사진 수를 맞추는 것이 목적이 아니라, 상위 글이 어느 정도 깊이로 쓰였는지 가늠하는 용도입니다.</p>
    </Card>
  );
}

function Compose({ keyword }: { keyword: string }) {
  const api = useApi();
  const plan = usePlan();
  const [kw, setKw] = useState("");
  const [memo, setMemo] = useState("");
  const [kind, setKind] = useState("사용법");
  const [res, setRes] = useState<WriteResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [seen, setSeen] = useState("");
  // 글감 목록에서 고른 검색어가 바뀌면 입력 칸에 넣어 준다
  if (keyword && keyword !== seen) { setSeen(keyword); setKw(keyword); }
  const run = async () => {
    setBusy(true); setError(""); setRes(null);
    try {
      const r = await api("/api/blog-check/compose", { body: { keyword: kw, memo, kind } });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "초안을 쓰지 못했습니다.");
      setRes(j.result);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  return (
    <Card title={<>AI 초안 쓰기 <PlanTag need="pro" /></>}>
      <p className="text-[13px] leading-relaxed text-[#c8d3e0]">검색어와 내가 직접 해 본 일을 메모로 적으면, 글 진단 기준에 맞춘 초안을 써 드립니다. 메모에 없는 경험은 지어내지 않고 채울 자리로 남깁니다.</p>
      {!plan.can("pro") ? <div className="mt-3"><UpgradeHint need="pro" what="AI 초안 쓰기" /></div> : (
        <form className="mt-3 space-y-2" onSubmit={(e) => { e.preventDefault(); run(); }}>
          <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_auto]">
            <input id="compose-kw" className={inputCls} value={kw} onChange={(e) => setKw(e.target.value)} placeholder="쓸 글의 검색어 예: 아이폰 배터리 교체 비용" aria-label="쓸 글의 검색어" />
            <select id="compose-kind" className={inputCls + " md:!w-40"} value={kind} onChange={(e) => setKind(e.target.value)} aria-label="글 종류">{["사용법", "사고·소식", "AI·비교", "개발 사례"].map((k) => <option key={k}>{k}</option>)}</select>
          </div>
          <textarea id="compose-memo" rows={6} className={inputCls} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={"직접 해 본 일과 알고 있는 사실을 적어 주세요. 문장이 아니어도 됩니다.\n예: 12월 10일 공식 서비스센터 방문, 예약은 앱에서, 대기 40분, 비용 14만 9천 원, 교체 뒤 최대 용량 100%"} aria-label="내 경험 메모" />
          <button id="compose-run" className={btnCls} disabled={busy || !kw.trim() || memo.trim().length < 50}>{busy ? "쓰는 중 (30초~1분)" : "초안 쓰기"}</button>
          <span className="ml-3 text-xs text-[#56657a]">메모는 50자 이상 적어 주세요. 초안은 서버에 저장하지 않습니다.</span>
        </form>
      )}
      {error && <p className={errBox}>{error}</p>}
      {res && <WriteResultView r={res} kind="compose" />}
    </Card>
  );
}

export default function WritePage() {
  const [kw, setKw] = useState("");
  return (
    <div>
      <h1 className="mt-8 text-3xl font-bold text-[#eef4fb]">글쓰기 준비</h1>
      <p className="mt-2 text-sm text-[#8a99ad]">글을 쓰기 전에 무엇을 쓸지, 제목을 어떻게 달지, 상위 글은 어느 정도로 썼는지 확인합니다.</p>
      <div className="mt-6 space-y-5">
        <Ideas onTitle={(k) => { setKw(k); document.getElementById("write-titles")?.scrollIntoView({ behavior: "smooth" }); }} />
        <div id="write-titles" className="scroll-mt-20"><Titles keyword={kw} /></div>
        <Rivals />
        <Compose keyword={kw} />
      </div>
    </div>
  );
}
