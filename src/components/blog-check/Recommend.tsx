"use client";

import { useEffect, useState } from "react";
import { btnCls, btnGhostCls, C, Card, Empty, inputCls, QuotaLeft, useApi } from "@/components/blog-check/ui";
import { errBox, noteBox, useMySource } from "@/components/blog-check/my-blog";
import { BcLink } from "@/components/blog-check/site";
import { rememberRecKeywords } from "@/components/blog-check/quick";
import type { RecKeyword, Recommendation, SourceInfo } from "@/lib/blog-check/recommend";

export interface RecAction { label: string; run: (keyword: string) => void }
type Result = Recommendation & { source: SourceInfo; input: string; auto?: string[] };
type Tab = "keywords" | "topics" | "seeds";

const num = (n: number | null | undefined) => (n == null ? "–" : n.toLocaleString("ko-KR"));
const levelColor = (l: RecKeyword["level"]) => (l === "빈틈" ? C.good : l === "경쟁 많음" ? C.bad : l === "보통" ? C.cyan : C.dim);
const short = (s: string) => { const t = s.replace(/^https?:\/\/(www\.)?/, ""); return t.length > 34 ? `${t.slice(0, 34)}…` : t; };
const chip = (on: boolean) => `rounded-lg px-3 py-1.5 text-xs font-semibold ${on ? "bg-[#22d3ee] text-[#04141a]" : "border border-[rgba(138,153,173,0.28)] text-[#8a99ad] hover:text-[#eef4fb]"}`;

/**
 * 내 블로그 맞춤 추천. 블로그 진단·글 진단에서 넣은 블로그 아이디나 글 주소를 그대로 가져와
 * 그 블로그의 주제에 맞는 검색어와 글 주제를 추천한다. 키워드 분석과 글쓰기 준비 화면이 함께 쓴다.
 */
export default function MyRecommend({ actions = [], keywordLink = true }: { actions?: RecAction[]; keywordLink?: boolean }) {
  const api = useApi();
  const saved = useMySource();
  const [source, setSource] = useState("");
  const [seeds, setSeeds] = useState("");
  const [info, setInfo] = useState<SourceInfo | null>(null);
  const [res, setRes] = useState<Result | null>(null);
  const [tab, setTab] = useState<Tab>("keywords");
  const [busy, setBusy] = useState<"" | "seed" | "run">("");
  const [error, setError] = useState("");
  const [notes, setNotes] = useState<string[]>([]);

  const call = async (body: Record<string, unknown>) => {
    const r = await api("/api/blog-check/recommend", { body });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || "추천을 가져오지 못했습니다.");
    return j;
  };
  const readSeeds = async (input: string) => {
    if (!input.trim()) return;
    setBusy("seed"); setError("");
    try {
      const j = await call({ source: input, step: "seeds" });
      setInfo(j.source); setNotes(j.notes || []);
      if (j.seeds?.length) setSeeds(j.seeds.join(", "));
      else setNotes((n) => [...n, "주제 낱말을 찾지 못했습니다. 내 블로그가 다루는 낱말을 직접 넣어 주세요."]);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(""); }
  };
  // 진단에서 넣은 값이 있으면 바로 주제 낱말까지 읽어 둔다(네이버 API를 쓰지 않아 횟수가 줄지 않는다)
  const loaded = saved.loaded;
  useEffect(() => {
    if (!loaded) return;
    const first = saved.blog || saved.post || "";
    if (first) { setSource(first); readSeeds(first); }
  }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (v: string) => { setSource(v); setRes(null); readSeeds(v); };
  const run = async () => {
    setBusy("run"); setError("");
    try {
      const j = (await call({ source, seeds: seeds.split(/[,\n]/).map((s) => s.trim()).filter(Boolean) })) as Result;
      setRes(j); setInfo(j.source); setNotes(j.notes || []);
      // 다른 화면에서 눌러서 고를 수 있게 추천 검색어를 남겨 둔다
      rememberRecKeywords(j.keywords.map((k) => k.keyword));
      // 연관 검색어가 없어 자동으로 바뀐 낱말을 볼 수 있게, 실제로 쓴 낱말로 칸을 바꿔 보여 준다
      if (j.seeds?.length) setSeeds(j.seeds.join(", "));
      setTab("keywords");
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(""); }
  };

  const Acts = ({ k }: { k: string }) => (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold">
      {actions.map((a) => <button key={a.label} type="button" className="text-[#22d3ee] underline" onClick={() => a.run(k)}>{a.label}</button>)}
      {keywordLink && <BcLink className="text-[#22d3ee] underline" href={`/blog-check/keyword?q=${encodeURIComponent(k)}`}>키워드 분석에서 보기</BcLink>}
    </div>
  );
  const both = !!saved.blog && !!saved.post;
  const tabs: [Tab, string][] = [["keywords", `추천 검색어 ${res?.keywords.length ?? 0}`], ["topics", `글 주제 ${res?.topics.length ?? 0}`], ["seeds", "내 주제 낱말"]];

  return (
    <Card title="내 블로그 맞춤 추천">
      <p className="text-[13px] leading-relaxed text-[#c8d3e0]">진단에서 넣은 블로그나 글을 읽어, 내 블로그 주제에 맞고 아직 쓰지 않은 검색어와 글 주제를 골라 드립니다. 네이버 블로그, 티스토리, 워드프레스 모두 됩니다.</p>
      {both && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-[#8a99ad]">진단에서 넣은 값</span>
          <button type="button" aria-pressed={source === saved.blog} className={chip(source === saved.blog)} onClick={() => pick(saved.blog!)}>블로그 · {short(saved.blog!)}</button>
          <button type="button" aria-pressed={source === saved.post} className={chip(source === saved.post)} onClick={() => pick(saved.post!)}>글 · {short(saved.post!)}</button>
        </div>
      )}
      <form className="mt-3 grid gap-2 md:grid-cols-[minmax(0,1fr)_auto]" onSubmit={(e) => { e.preventDefault(); readSeeds(source); }}>
        <input id="rec-source" className={inputCls} value={source} onChange={(e) => setSource(e.target.value)} placeholder="블로그 아이디·주소 또는 글 주소 (예: 아이디, 이름.tistory.com, 글 주소)" aria-label="블로그 아이디, 블로그 주소 또는 글 주소" />
        <button id="rec-read" className={btnGhostCls} disabled={!!busy || !source.trim()}>{busy === "seed" ? "읽는 중" : "주제 다시 읽기"}</button>
      </form>
      {info && info.kind !== "none" && (
        <p id="rec-info" className="mt-2 text-xs text-[#8a99ad]">
          {info.kind === "post" ? <>글 「{info.postTitle}」과 {info.label}의 글 {info.posts}편을 읽었습니다.</> : <>{info.label}의 글 {info.posts}편을 읽었습니다.</>} 아래 주제 낱말은 고쳐 쓸 수 있습니다.
        </p>
      )}
      {loaded && !saved.blog && !saved.post && !info && <p className="mt-2 text-xs text-[#8a99ad]">블로그 분석이나 글 진단을 한 번 하면 여기에 자동으로 채워집니다. 지금 직접 넣어도 됩니다.</p>}
      <form className="mt-2 grid gap-2 md:grid-cols-[minmax(0,1fr)_auto]" onSubmit={(e) => { e.preventDefault(); run(); }}>
        <input id="rec-seeds" className={inputCls} value={seeds} onChange={(e) => setSeeds(e.target.value)} placeholder="내 주제 낱말 (쉼표로 구분, 최대 5개) 예: 아이폰, 챗GPT, 엑셀" aria-label="내 주제 낱말" />
        <button id="rec-run" className={btnCls} disabled={!!busy || (!seeds.trim() && !source.trim())}>{busy === "run" ? "찾는 중 (20초쯤)" : "맞춤 추천 받기"}</button>
      </form>
      <p className="mt-2 px-1 text-xs text-[#8a99ad]"><QuotaLeft kind="keyword" /> <span className="text-[#56657a]">추천 한 번에 키워드 조회 5회를 씁니다.</span></p>
      {error && <p className={errBox}>{error}</p>}

      {res && (
        <div id="rec-result" className="mt-4">
          <div className="flex flex-wrap gap-2" role="tablist">{tabs.map(([t, label]) => <button key={t} type="button" role="tab" aria-selected={tab === t} className={chip(tab === t)} onClick={() => setTab(t)}>{label}</button>)}</div>
          {tab === "keywords" && (!res.keywords.length ? <div className="mt-3"><Empty>아직 쓰지 않은 연관 검색어를 찾지 못했습니다. 주제 낱말을 바꿔 보세요.</Empty></div> : (
            <ol className="mt-3 space-y-2.5">{res.keywords.map((k, i) => (
              <li key={k.keyword} className="rounded-xl bg-[#0f1620] px-4 py-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="text-sm font-bold text-[#22d3ee]">{i + 1}</span>
                  <span className="text-[16px] font-bold text-[#eef4fb]">{k.keyword}</span>
                  <span className="rounded-md px-2 py-0.5 text-xs font-bold" style={{ color: levelColor(k.level), background: `${levelColor(k.level)}22` }}>{k.level}</span>
                  {k.growth != null && Math.abs(k.growth) >= 10 && <span className="rounded-md px-2 py-0.5 text-xs font-bold" style={{ color: k.growth > 0 ? C.good : C.bad, background: `${k.growth > 0 ? C.good : C.bad}22` }}>{k.growth > 0 ? "+" : ""}{k.growth}%</span>}
                  <span className="ml-auto text-xs text-[#8a99ad]">추천 점수 <b className="text-[#eef4fb]">{k.score}</b></span>
                </div>
                <p className="mt-1 text-[13px] text-[#c8d3e0]">{k.why}</p>
                <p className="mt-0.5 text-xs text-[#56657a]">내 주제 「{k.seed}」에서 나온 검색어</p>
                <Acts k={k.keyword} />
              </li>
            ))}</ol>
          ))}
          {tab === "topics" && (!res.topics.length ? <div className="mt-3"><Empty>글 주제를 만들 검색어가 없습니다. 주제 낱말을 바꿔 보세요.</Empty></div> : (
            <ol className="mt-3 space-y-2.5">{res.topics.map((t) => (
              <li key={t.topic} className="rounded-xl bg-[#0f1620] px-4 py-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="text-[16px] font-bold text-[#eef4fb]">{t.topic}</span>
                  <span className="rounded-md bg-[rgba(34,211,238,0.14)] px-2 py-0.5 text-xs font-bold text-[#22d3ee]">{t.angle}</span>
                </div>
                <p className="mt-1 text-[13px] text-[#c8d3e0]">{t.why}</p>
                {t.followUp && <p className="mt-0.5 text-xs text-[#8a99ad]">{t.followUp}</p>}
                <p className="mt-0.5 text-xs text-[#56657a]">노리는 검색어: {t.keyword}</p>
                <Acts k={t.keyword} />
              </li>
            ))}</ol>
          ))}
          {tab === "seeds" && (
            <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[480px] text-sm">
              <thead><tr className="border-b border-[rgba(138,153,173,0.18)] text-left text-xs text-[#8a99ad]"><th className="py-2 font-medium">주제 낱말</th><th className="px-2 text-right font-medium">월간 검색수</th><th className="px-2 text-right font-medium">내가 쓴 글</th><th className="px-2 text-right font-medium">아직 안 쓴 연관 검색어</th></tr></thead>
              <tbody>{res.seedStats.map((s) => (
                <tr key={s.seed} className="border-b border-[rgba(138,153,173,0.1)] tabular-nums"><td className="py-2.5 font-semibold text-[#eef4fb]">{s.seed}</td><td className="px-2 text-right text-[#eef4fb]">{num(s.volume)}</td><td className="px-2 text-right text-[#eef4fb]">{s.myPosts}편</td><td className="px-2 text-right text-[#eef4fb]">{s.found}개</td></tr>
              ))}</tbody></table>
              <p className="mt-2 text-xs text-[#56657a]">내가 쓴 글은 읽은 글 제목에 그 낱말이 들어간 편수입니다. 글이 많은 낱말이 내 블로그의 중심 주제이고, 안 쓴 연관 검색어가 많은 낱말이 더 쓸 거리가 남은 주제입니다.</p>
            </div>
          )}
          {res.skipped > 0 && <p className="mt-3 text-xs text-[#8a99ad]">이미 내 글 제목에 있는 검색어 {res.skipped}개는 뺐습니다.</p>}
        </div>
      )}
      {!res && !error && <div className="mt-4"><Empty>{busy === "run" ? "연관 검색어의 검색량, 경쟁 글 수, 검색 흐름을 확인하고 있습니다." : "주제 낱말을 확인하고 맞춤 추천 받기를 누르세요. 추천 검색어와 글 주제가 함께 나옵니다."}</Empty></div>}
      {notes.length > 0 && <div className={`${noteBox} mt-3`}>{notes.map((n) => <p key={n}>{n}</p>)}</div>}
      <p className="mt-3 text-xs text-[#56657a]">추천 점수는 검색량 35점, 경쟁(최근 30일 같은 제목 글 수) 40점, 최근 검색 흐름 25점으로 매긴 우리 기준입니다. 내 글과 겹치는 검색어는 8점을 더합니다(최대 100점). 검색량과 경쟁은 네이버 기준이라 티스토리·워드프레스 글은 참고용으로 보세요. 글 주제는 검색어의 성격에 맞춘 글 형태 제안이며, 글을 대신 써 주지는 않습니다.</p>
    </Card>
  );
}
