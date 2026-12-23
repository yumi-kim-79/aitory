"use client";

import KindSelect, { useRememberedKind } from "@/components/blog-check/KindSelect";
import { useState } from "react";
import { btnCls, C, Card, inputCls, scoreColor, useApi, PageHead, SectionNav } from "@/components/blog-check/ui";
import { errBox, noteBox } from "@/components/blog-check/my-blog";
import type { RivalResult, TitleResult } from "@/lib/blog-check/write-prep";
import MyRecommend from "@/components/blog-check/Recommend";
import Premium from "@/components/blog-check/Premium";
import { KeywordChips, PostChips } from "@/components/blog-check/quick";
import { ImageMaker, PlanTag, UpgradeHint, usePlan, WriteResultView } from "@/components/blog-check/plan-ui";
import type { WriteResult } from "@/lib/blog-check/ai-write";

const num = (n: number | null | undefined) => (n == null ? "–" : n.toLocaleString());
const th = "px-2 py-2 text-right font-medium";
const td = "px-2 py-2.5 text-right tabular-nums";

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
        <KeywordChips label="검색어는 눌러서 넣기" onPick={(k) => setRows((rs) => rs.map((r) => ({ ...r, keyword: k })))} />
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
  const run = async (kw: string = keyword) => {
    setBusy(true); setError("");
    try {
      const r = await api("/api/blog-check/rivals", { body: { keyword: kw, ...(mode === "url" ? { url } : { title, body, photos }) } });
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
        <KeywordChips label="눌러서 상위 글 바로 보기" disabled={busy} onPick={(k) => { setKeyword(k); run(k); }} />
        <div className="flex gap-2">{tab("paste", "초안 붙여넣기")}{tab("url", "올린 글 주소")}</div>
        {mode === "url" ? <><input id="rival-url" className={inputCls} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="내 글 주소 (https://blog.naver.com/아이디/글번호)" aria-label="내 글 주소" /><PostChips onPick={(p) => setUrl(p.url)} /></> : (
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
  useRememberedKind(kind, setKind);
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
      <p className="text-[13px] leading-relaxed text-[#c8d3e0]">검색어만 넣어도 글 진단 기준에 맞춘 초안을 써 드립니다. 내가 직접 해 본 일을 메모로 적으면 그 경험을 살려 더 좋은 글이 됩니다. 메모에 없는 경험은 지어내지 않고 【경험: 질문】으로 채울 자리를 남깁니다. 분위기 사진은 AI 이미지로 만들 수 있고, 화면 캡처가 필요한 곳은 본문에 【캡처: …】로 표시해 드립니다.</p>
      {!plan.can("pro") ? <div className="mt-3"><UpgradeHint need="pro" what="AI 초안 쓰기" /></div> : (
        <form className="mt-3 space-y-2" onSubmit={(e) => { e.preventDefault(); run(); }}>
          <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_auto]">
            <input id="compose-kw" className={inputCls} value={kw} onChange={(e) => setKw(e.target.value)} placeholder="쓸 글의 검색어 예: 아이폰 배터리 교체 비용" aria-label="쓸 글의 검색어" />
            <KindSelect id="compose-kind" className="md:!w-44" value={kind} onChange={setKind} />
          </div>
          <KeywordChips label="검색어는 눌러서 넣기" onPick={setKw} />
          <textarea id="compose-memo" rows={6} className={inputCls} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={"(선택) 직접 해 본 일과 알고 있는 사실을 적으면 더 좋은 글이 됩니다. 문장이 아니어도 됩니다.\n예: 12월 10일 공식 서비스센터 방문, 예약은 앱에서, 대기 40분, 비용 14만 9천 원, 교체 뒤 최대 용량 100%"} aria-label="내 경험 메모 (선택)" />
          <button id="compose-run" className={btnCls} disabled={busy || !kw.trim()}>{busy ? "쓰는 중 (30초~1분)" : memo.trim() ? "초안 쓰기" : "검색어만으로 초안 쓰기"}</button>
          <span className="ml-3 text-xs text-[#56657a]">{memo.trim() ? "메모에 적은 경험만 내 경험으로 씁니다." : "메모 없이 쓰면 경험이 들어갈 자리를 질문으로 남겨 드립니다. 발행 전에 채워 주세요."} 초안은 서버에 저장하지 않습니다.</span>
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
      <PageHead title="글쓰기 준비" desc="글을 쓰기 전에 내 블로그에 맞는 검색어와 글 주제를 추천받고, 제목과 상위 글을 견줘 봅니다." />
      <div className="mt-4"><SectionNav items={[{ id: "write-recommend", label: "맞춤 추천" }, { id: "write-titles", label: "제목 비교" }, { id: "write-rivals", label: "경쟁 글 비교" }, { id: "write-compose", label: "AI 초안 쓰기" }, { id: "write-premium", label: "고급 글·표지" }, { id: "write-image", label: "AI 이미지" }]} /></div>
      <div className="mt-6 space-y-5">
        <div id="write-recommend" className="scroll-mt-20" />
        <MyRecommend actions={[
          { label: "이 검색어로 제목 비교", run: (k) => { setKw(k); document.getElementById("write-titles")?.scrollIntoView({ behavior: "smooth" }); } },
          { label: "이 검색어로 AI 초안 쓰기", run: (k) => { setKw(k); document.getElementById("write-compose")?.scrollIntoView({ behavior: "smooth" }); setTimeout(() => document.getElementById("compose-run")?.focus({ preventScroll: true }), 400); } },
          { label: "이 검색어로 고급 글 만들기", run: (k) => { setKw(k); document.getElementById("write-premium")?.scrollIntoView({ behavior: "smooth" }); setTimeout(() => document.getElementById("premium-memos")?.focus({ preventScroll: true }), 400); } },
        ]} />
        <div id="write-titles" className="scroll-mt-20"><Titles keyword={kw} /></div>
        <div id="write-rivals" className="scroll-mt-20"><Rivals /></div>
        <div id="write-compose" className="scroll-mt-20"><Compose keyword={kw} /></div>
        <div id="write-premium" className="scroll-mt-20"><Premium keyword={kw} /></div>
        <div id="write-image" className="scroll-mt-20"><Card title={<>AI 이미지 만들기 <PlanTag need="pro" /></>}><ImageMaker /></Card></div>
      </div>
    </div>
  );
}
