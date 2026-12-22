"use client";

import { useEffect, useRef, useState } from "react";
import KindSelect, { useRememberedKind } from "@/components/blog-check/KindSelect";
import { btnCls, btnGhostCls, C, Card, inputCls, QuotaLeft, useApi, Working } from "@/components/blog-check/ui";
import { errBox, noteBox } from "@/components/blog-check/my-blog";
import { PlanTag, UpgradeHint, usePlan, WriteResultView } from "@/components/blog-check/plan-ui";
import { PREMIUM_COVERS, PREMIUM_REVISES } from "@/lib/blog-check/plans";
import type { MemoExample, PremiumResult } from "@/lib/blog-check/ai-premium";

type Left = { revise: number; cover: number };
const chip = (on: boolean) => `rounded-lg px-3 py-1.5 text-xs font-semibold ${on ? "bg-[#fbbf24] text-[#1a1203]" : "border border-[rgba(138,153,173,0.28)] text-[#8a99ad] hover:text-[#eef4fb]"}`;
const STYLES: [string, string][] = [["photo", "실사 사진"], ["illust", "일러스트"], ["three", "3D 그림"], ["minimal", "단순한 배경"]];
const LAYOUTS: [Layout, string][] = [["bar", "아래 검정 띠"], ["center", "가운데 제목"], ["plain", "글자 없이"]];
const ACCENTS = ["#22d3ee", "#fbbf24", "#34d399", "#fb7185", "#a78bfa", "#ffffff"];
type Layout = "bar" | "center" | "plain";
const FONT = `"Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif`;
const SIZE = 1080;

/** 낱말 단위로 줄을 나누되, 한 낱말이 너무 길면 글자 단위로 나눈다. */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth) { line = next; continue; }
    if (line) lines.push(line);
    line = "";
    for (const ch of word) {
      if (ctx.measureText(line + ch).width > maxWidth) { lines.push(line); line = ch; } else line += ch;
    }
  }
  if (line) lines.push(line);
  return lines;
}
/** 정해진 줄 수 안에 들어가는 가장 큰 글자 크기로 줄을 나눈다. */
function fit(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number, from: number, to: number): { size: number; lines: string[] } {
  for (let size = from; size >= to; size -= 4) {
    ctx.font = `900 ${size}px ${FONT}`;
    const lines = wrap(ctx, text, maxWidth);
    if (lines.length <= maxLines) return { size, lines };
  }
  ctx.font = `900 ${to}px ${FONT}`;
  return { size: to, lines: wrap(ctx, text, maxWidth).slice(0, maxLines) };
}

/** 표지 한 장을 그린다: 배경 그림 위에 제목과 작은 문구를 얹는다. 글자·색·배치를 바꾸는 데는 AI를 쓰지 않는다. */
function drawCover(canvas: HTMLCanvasElement, img: HTMLImageElement | null, o: { title: string; sub: string; layout: Layout; accent: string }) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  canvas.width = SIZE; canvas.height = SIZE;
  ctx.fillStyle = "#131b28"; ctx.fillRect(0, 0, SIZE, SIZE);
  if (img) {
    const s = Math.max(SIZE / img.width, SIZE / img.height), w = img.width * s, h = img.height * s;
    ctx.drawImage(img, (SIZE - w) / 2, (SIZE - h) / 2, w, h);
  }
  const title = o.title.trim(), sub = o.sub.trim(), pad = 72;
  if (o.layout === "plain" || !title) return;
  ctx.textBaseline = "top";
  if (o.layout === "bar") {
    const t = fit(ctx, title, SIZE - pad * 2, 3, 92, 56), lh = t.size * 1.22;
    const barH = Math.round(t.lines.length * lh + (sub ? 64 : 0) + 96), top = SIZE - barH;
    ctx.fillStyle = "rgba(8,11,16,0.94)"; ctx.fillRect(0, top, SIZE, barH);
    ctx.fillStyle = o.accent; ctx.fillRect(0, top, SIZE, 14);
    let y = top + 52;
    if (sub) { ctx.font = `700 38px ${FONT}`; ctx.fillStyle = o.accent; ctx.fillText(sub.slice(0, 30), pad, y); y += 62; }
    ctx.font = `900 ${t.size}px ${FONT}`; ctx.fillStyle = "#ffffff";
    t.lines.forEach((l, i) => ctx.fillText(l, pad, y + i * lh));
    return;
  }
  ctx.fillStyle = "rgba(8,11,16,0.55)"; ctx.fillRect(0, 0, SIZE, SIZE);
  const t = fit(ctx, title, SIZE - pad * 2, 4, 104, 60), lh = t.size * 1.24, blockH = t.lines.length * lh + (sub ? 78 : 0);
  let y = (SIZE - blockH) / 2;
  ctx.textAlign = "center";
  if (sub) { ctx.font = `700 40px ${FONT}`; ctx.fillStyle = o.accent; ctx.fillText(sub.slice(0, 30), SIZE / 2, y); y += 78; }
  ctx.font = `900 ${t.size}px ${FONT}`; ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "rgba(0,0,0,0.5)"; ctx.shadowBlur = 18;
  t.lines.forEach((l, i) => ctx.fillText(l, SIZE / 2, y + i * lh));
  ctx.shadowBlur = 0; ctx.textAlign = "left";
  ctx.fillStyle = o.accent; ctx.fillRect(SIZE / 2 - 60, y + t.lines.length * lh + 18, 120, 10);
}

function Cover({ ticket, keyword, title, scene: firstScene, left, onLeft }: { ticket: string; keyword: string; title: string; scene: string; left: number; onLeft: (l: Left) => void }) {
  const api = useApi();
  const ref = useRef<HTMLCanvasElement>(null);
  const [scene, setScene] = useState(firstScene);
  const [style, setStyle] = useState("photo");
  const [tone, setTone] = useState("");
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [text, setText] = useState(title);
  const [sub, setSub] = useState(keyword);
  const [layout, setLayout] = useState<Layout>("bar");
  const [accent, setAccent] = useState(ACCENTS[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { if (ref.current && img) drawCover(ref.current, img, { title: text, sub, layout, accent }); }, [img, text, sub, layout, accent]);
  const make = async () => {
    setBusy(true); setError("");
    try {
      const r = await api("/api/blog-check/premium", { body: { step: "cover", ticket, keyword, title: text || title, scene, style, tone } });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "표지를 만들지 못했습니다.");
      onLeft(j.left);
      const el = new Image();
      el.onload = () => setImg(el);
      el.src = `data:${j.image.mime};base64,${j.image.data}`;
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const save = () => ref.current?.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${title.replace(/[\\/:*?"<>|]/g, " ").slice(0, 30)}-표지.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }, "image/png");
  return (
    <div id="premium-cover" className="mt-5 rounded-xl bg-[#0f1620] p-4">
      <p className="text-sm font-bold text-[#eef4fb]">주제에 맞는 표지 만들기 <span className="ml-2 text-xs font-normal text-[#8a99ad]">배경 만들기 남은 횟수 <b className="text-[#eef4fb]">{left}</b> / {PREMIUM_COVERS}</span></p>
      <p className="mt-1 text-xs leading-relaxed text-[#8a99ad]">배경 그림은 AI가 글 주제에 맞춰 그리고, 제목 글자는 그 위에 또렷하게 얹습니다. 배경은 처음 1장과 다시 만들기 {PREMIUM_COVERS - 1}번까지, 제목·문구·색·배치는 횟수와 상관없이 바꿀 수 있습니다. 1080×1080 정사각형으로 내려받습니다.</p>
      <div className="mt-3 space-y-2">
        <input id="cover-scene" className={inputCls + " !text-[13px]"} value={scene} maxLength={300} onChange={(e) => setScene(e.target.value)} placeholder="표지에 넣을 장면 예: 책상 위에 놓인 노트북과 커피잔, 창가의 아침 햇살" aria-label="표지 장면 설명" />
        <div className="flex flex-wrap items-center gap-2">
          {STYLES.map(([k, label]) => <button key={k} type="button" aria-pressed={style === k} className={chip(style === k)} onClick={() => setStyle(k)}>{label}</button>)}
          <input id="cover-tone" className={inputCls + " !w-56 !py-1.5 !text-[13px]"} value={tone} maxLength={80} onChange={(e) => setTone(e.target.value)} placeholder="색·분위기(선택) 예: 따뜻한 베이지" aria-label="표지 색과 분위기" />
        </div>
        <button id="cover-run" type="button" className={btnGhostCls} disabled={busy || left <= 0 || scene.trim().length < 5} onClick={make}>{busy ? "그리는 중 (10~30초)" : img ? "배경 다시 만들기" : "표지 배경 만들기"}</button>
      </div>
      {error && <p className="mt-2 text-[13px] text-[#fb7185]">{error}</p>}
      {img && (
        <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
          <canvas ref={ref} className="aspect-square w-full rounded-xl" aria-label="표지 미리보기" />
          <div className="space-y-2">
            <input id="cover-title" className={inputCls} value={text} maxLength={60} onChange={(e) => setText(e.target.value)} placeholder="표지 제목" aria-label="표지 제목" />
            <input id="cover-sub" className={inputCls + " !text-[13px]"} value={sub} maxLength={30} onChange={(e) => setSub(e.target.value)} placeholder="제목 위 작은 문구(선택)" aria-label="제목 위 작은 문구" />
            <div className="flex flex-wrap gap-2">{LAYOUTS.map(([k, label]) => <button key={k} type="button" aria-pressed={layout === k} className={chip(layout === k)} onClick={() => setLayout(k)}>{label}</button>)}</div>
            <div className="flex items-center gap-2" role="group" aria-label="강조색">
              <span className="text-xs text-[#8a99ad]">강조색</span>
              {ACCENTS.map((c) => <button key={c} type="button" aria-label={`강조색 ${c}`} aria-pressed={accent === c} onClick={() => setAccent(c)} className="h-7 w-7 rounded-full" style={{ background: c, outline: accent === c ? "2px solid #eef4fb" : "none", outlineOffset: 2 }} />)}
            </div>
            <button id="cover-save" type="button" className={btnCls} onClick={save}>표지 내려받기</button>
            <p className="text-xs leading-relaxed text-[#56657a]">표지는 서버에 저장하지 않으니 바로 내려받으세요. 배경은 AI로 만든 이미지입니다.</p>
          </div>
        </div>
      )}
    </div>
  );
}

/** 울트라의 고급 글 만들기: 검색어 → 메모 예시 고르기 → 글 → 고쳐 달라고 하기 → 표지. */
export default function Premium({ keyword }: { keyword: string }) {
  const api = useApi();
  const plan = usePlan();
  const [kw, setKw] = useState("");
  const [kind, setKind] = useState("사용법");
  useRememberedKind(kind, setKind);
  const [memos, setMemos] = useState<(MemoExample & { on: boolean })[]>([]);
  const [own, setOwn] = useState("");
  const [res, setRes] = useState<PremiumResult | null>(null);
  const [ticket, setTicket] = useState("");
  const [left, setLeft] = useState<Left>({ revise: PREMIUM_REVISES, cover: PREMIUM_COVERS });
  const [ask, setAsk] = useState("");
  const [busy, setBusy] = useState<"" | "memos" | "write" | "revise">("");
  const [error, setError] = useState("");
  const [seen, setSeen] = useState("");
  // 추천 목록에서 고른 검색어가 바뀌면 입력 칸에 넣고, 앞 검색어의 메모 예시는 지운다
  if (keyword && keyword !== seen) { setSeen(keyword); setKw(keyword); setMemos([]); }

  const call = async (step: string, body: Record<string, unknown>, fail: string) => {
    const r = await api("/api/blog-check/premium", { body: { step, keyword: kw, kind, ...body } });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || fail);
    return j;
  };
  const run = async (step: "memos" | "write" | "revise", fn: () => Promise<void>) => {
    setBusy(step); setError("");
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(""); }
  };
  const getMemos = () => run("memos", async () => {
    const j = await call("memos", {}, "메모 예시를 만들지 못했습니다.");
    setMemos((j.memos as MemoExample[]).map((m) => ({ ...m, on: false })));
  });
  const picked = memos.filter((m) => m.on);
  const memoText = [...picked.map((m) => m.text.trim()), own.trim()].filter(Boolean).join("\n\n");
  const blanks = (memoText.match(/○/g) || []).length;
  const write = () => run("write", async () => {
    setRes(null);
    const j = await call("write", { memo: memoText }, "글을 쓰지 못했습니다.");
    setRes(j.result); setTicket(j.ticket); setLeft(j.left); setAsk("");
  });
  const revise = () => run("revise", async () => {
    if (!res) return;
    const j = await call("revise", { ticket, title: res.title, body: res.body, request: ask }, "글을 고치지 못했습니다.");
    setRes({ ...j.result, cover: j.result.cover || res.cover }); setLeft(j.left); setAsk("");
  });
  const setMemo = (i: number, patch: Partial<MemoExample & { on: boolean }>) => setMemos((ms) => ms.map((m, j) => (j === i ? { ...m, ...patch } : m)));

  return (
    <Card title={<>고급 글 만들기 <PlanTag need="ultra" /></>}>
      <p className="text-[13px] leading-relaxed text-[#c8d3e0]">검색어를 넣으면 그 검색어에 맞는 경험 메모 예시를 보여 드립니다. 내 경험과 가까운 것을 골라 내 이야기로 고치면, 더 좋은 AI가 자주 묻는 질문과 비교 정리까지 담은 긴 글을 씁니다. 글은 {PREMIUM_REVISES}번까지 고쳐 달라고 할 수 있고, 주제에 맞는 표지도 함께 만듭니다.</p>
      {!plan.can("ultra") ? <div className="mt-3"><UpgradeHint need="ultra" what="고급 글 만들기" /></div> : (
        <>
          <p className="mt-2 px-1 text-xs text-[#8a99ad]"><QuotaLeft kind="premium" /></p>
          <form className="mt-2 grid gap-2 md:grid-cols-[minmax(0,1fr)_auto_auto]" onSubmit={(e) => { e.preventDefault(); getMemos(); }}>
            <input id="premium-kw" className={inputCls} value={kw} onChange={(e) => { setKw(e.target.value); }} placeholder="쓸 글의 검색어 예: 아이폰 배터리 교체 비용" aria-label="쓸 글의 검색어" />
            <KindSelect id="premium-kind" className="md:!w-44" value={kind} onChange={setKind} />
            <button id="premium-memos" className={btnGhostCls + " !min-h-[44px]"} disabled={!!busy || !kw.trim()}>{busy === "memos" ? "예시 만드는 중 (10~20초)" : memos.length ? "메모 예시 다시 받기" : "1. 메모 예시 받기"}</button>
          </form>

          {memos.length > 0 && (
            <div id="premium-memo-list" className="mt-4">
              <p className="text-xs font-bold text-[#eef4fb]">내 경험과 가까운 메모를 고르고, 내 이야기로 고쳐 주세요 <span className="ml-1 font-normal text-[#8a99ad]">여러 개 골라도 됩니다</span></p>
              <ul className="mt-2 grid gap-2.5 md:grid-cols-2">{memos.map((m, i) => (
                <li key={i} className="rounded-xl bg-[#0f1620] p-3" style={{ border: `1px solid ${m.on ? C.warn : "transparent"}` }}>
                  <label className="flex cursor-pointer items-center gap-2 text-sm font-bold text-[#eef4fb]">
                    <input type="checkbox" className="h-4 w-4 accent-[#fbbf24]" checked={m.on} onChange={(e) => setMemo(i, { on: e.target.checked })} />{m.title}
                  </label>
                  <textarea rows={7} className={inputCls + " mt-2 !text-[13px] leading-relaxed"} value={m.text} onChange={(e) => setMemo(i, { text: e.target.value, on: true })} aria-label={`메모 예시 ${i + 1}: ${m.title}`} />
                </li>
              ))}</ul>
              <p className={`${noteBox} mt-3`}>메모 예시는 떠올리기 쉽게 만든 밑그림입니다. 실제로 겪은 것만 고르고, ○○로 비어 있는 날짜·금액·장소는 내 값으로 바꿔 주세요. 비워 둔 곳은 글에서 【경험: 질문】으로 남습니다.</p>
            </div>
          )}

          <textarea id="premium-own" rows={3} className={inputCls + " mt-3"} value={own} onChange={(e) => setOwn(e.target.value)} placeholder="(선택) 예시에 없는 내 경험이나 꼭 넣고 싶은 내용을 더 적어 주세요." aria-label="더 넣을 내 경험 메모 (선택)" />
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
            <button id="premium-run" type="button" className={btnCls} disabled={!!busy || !kw.trim()} onClick={write}>{busy === "write" ? "쓰는 중 (1~3분)" : res ? "새 글로 다시 만들기 (1건 사용)" : "2. 고급 글 만들기"}</button>
            <span className="text-xs text-[#56657a]">{memoText ? `고른 메모 ${picked.length}개${own.trim() ? "와 내 메모" : ""}를 내 경험으로 씁니다.${blanks ? ` ○ 표시가 ${blanks}개 남아 있습니다.` : ""}` : "메모 없이 만들면 경험이 들어갈 자리를 질문으로 남깁니다."} 한 번에 이번 달 1건을 씁니다. 글은 서버에 저장하지 않습니다.</span>
          </div>
          {busy === "write" && <Working className="mt-3" steps={["검색한 사람이 궁금해할 것을 정리하고 있습니다", "소제목과 글의 흐름을 잡고 있습니다", "메모의 경험을 소제목마다 녹이고 있습니다", "자주 묻는 질문과 정리 단락을 쓰고 있습니다"]} every={20000} />}
        </>
      )}
      {error && <p className={errBox}>{error}</p>}
      {res && (
        <div id="premium-result">
          <WriteResultView r={res} kind="compose" />
          <div id="premium-revise" className="mt-5 rounded-xl bg-[#0f1620] p-4">
            <p className="text-sm font-bold text-[#eef4fb]">고쳐 달라고 하기 <span className="ml-2 text-xs font-normal text-[#8a99ad]">남은 횟수 <b className="text-[#eef4fb]">{left.revise}</b> / {PREMIUM_REVISES}</span></p>
            <textarea id="premium-ask" rows={3} className={inputCls + " mt-2 !text-[14px]"} value={ask} maxLength={600} onChange={(e) => setAsk(e.target.value)} placeholder={"어디를 어떻게 고칠지 적어 주세요. 한 번에 여러 가지를 적으면 횟수를 아낄 수 있습니다.\n예: 도입부를 더 짧게, 비용 비교 표 추가, 말투를 더 편하게. 그리고 대기 시간은 40분이었어요."} aria-label="고칠 내용" />
            <button id="premium-revise-run" type="button" className={btnGhostCls + " mt-2"} disabled={!!busy || left.revise <= 0 || ask.trim().length < 5} onClick={revise}>{busy === "revise" ? "고치는 중 (1~3분)" : left.revise > 0 ? "이대로 고쳐 쓰기" : "고칠 수 있는 횟수를 다 썼습니다"}</button>
            <p className="mt-2 text-xs text-[#56657a]">요청하지 않은 부분은 그대로 두고 글 전체를 다시 씁니다. 고쳐 쓰기를 먼저 끝낸 뒤 복사해서 직접 다듬어 주세요.</p>
          </div>
          <Cover key={ticket} ticket={ticket} keyword={kw} title={res.title} scene={res.cover} left={left.cover} onLeft={setLeft} />
        </div>
      )}
    </Card>
  );
}
