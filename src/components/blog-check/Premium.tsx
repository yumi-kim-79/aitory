"use client";

import { KeywordChips } from "@/components/blog-check/quick";
import { useEffect, useRef, useState } from "react";
import KindSelect, { useRememberedKind } from "@/components/blog-check/KindSelect";
import { btnCls, btnGhostCls, C, Card, inputCls, QuotaLeft, useApi, Working } from "@/components/blog-check/ui";
import { errBox, noteBox } from "@/components/blog-check/my-blog";
import { PlanTag, UpgradeHint, usePlan, WriteResultView } from "@/components/blog-check/plan-ui";
import { PREMIUM_COVERS, PREMIUM_REVISES } from "@/lib/blog-check/plans";
import type { CoverText, MemoExample, PremiumResult } from "@/lib/blog-check/ai-premium";

type Left = { revise: number; cover: number };
const chip = (on: boolean) => `rounded-lg px-3 py-1.5 text-xs font-semibold ${on ? "bg-[#fbbf24] text-[#1a1203]" : "border border-[rgba(138,153,173,0.28)] text-[#8a99ad] hover:text-[#eef4fb]"}`;
const STYLES: [string, string][] = [["photo", "실사 사진"], ["illust", "일러스트"], ["three", "3D 그림"], ["minimal", "단순한 배경"]];
type Layout = "thumb" | "center" | "plain";
const LAYOUTS: [Layout, string][] = [["thumb", "썸네일형"], ["center", "가운데 제목"], ["plain", "글자 없이"]];
/** 강조색: 띠 색, 띠 위 글자색, 라벨 배지 색, 어울리는 글. 글의 분위기에 맞춰 AI가 하나를 고르고 화면에서 바꿀 수 있다. */
const ACCENTS: Record<string, { acc: string; on: string; tag: string; fits: string }> = {
  연두: { acc: "#9BFF2E", on: "#000000", tag: "#1E8C3A", fits: "해결·성장" },
  노랑: { acc: "#FFD400", on: "#000000", tag: "#1E5BFF", fits: "생활 꿀팁" },
  주황: { acc: "#FF8A00", on: "#000000", tag: "#111111", fits: "가격·음식" },
  빨강: { acc: "#FF3B3B", on: "#ffffff", tag: "#D7263D", fits: "주의·경고" },
  하늘: { acc: "#4FD1FF", on: "#000000", tag: "#0B4FA8", fits: "새 소식·기술" },
  핑크: { acc: "#FF4FA3", on: "#ffffff", tag: "#B0005A", fits: "유행·뷰티·육아" },
  민트: { acc: "#2EF2C2", on: "#000000", tag: "#0E7C66", fits: "야외·여행" },
  보라: { acc: "#B983FF", on: "#ffffff", tag: "#5B2BB5", fits: "심층·취미" },
};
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
const spacing = (ctx: CanvasRenderingContext2D, px: number) => { try { (ctx as unknown as { letterSpacing: string }).letterSpacing = `${px}px`; } catch { /* 지원하지 않는 브라우저는 기본 자간 */ } };

interface CoverOpts { lines: string[]; band: number; label: string; layout: Layout; color: string }
/**
 * 표지 한 장을 그린다. 글자·색·배치를 바꾸는 데는 AI를 쓰지 않는다.
 * 썸네일형: 위쪽은 사진, 아래쪽은 검정으로 자연스럽게 가라앉히고 그 위에 큰 제목 세 줄. 한 줄은 강조색 띠, 왼쪽 위에 작은 라벨.
 */
function drawCover(canvas: HTMLCanvasElement, img: HTMLImageElement | null, o: CoverOpts) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const A = ACCENTS[o.color] || ACCENTS.노랑;
  canvas.width = SIZE; canvas.height = SIZE;
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, SIZE, SIZE);
  if (img) {
    // 가로는 가운데, 세로는 위쪽에 맞춘다(주제가 위쪽 절반에 있다)
    const s = Math.max(SIZE / img.width, SIZE / img.height), w = img.width * s, h = img.height * s;
    ctx.drawImage(img, (SIZE - w) / 2, 0, w, h);
  }
  const lines = o.lines.map((l) => l.trim()).filter(Boolean).slice(0, 3), pad = 52;
  if (o.layout === "plain" || !lines.length) return;
  ctx.textBaseline = "alphabetic";
  if (o.layout === "thumb") {
    const fadeTop = SIZE * 0.46, g = ctx.createLinearGradient(0, fadeTop, 0, SIZE);
    g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.38, "rgba(0,0,0,0.85)"); g.addColorStop(0.7, "#000"); g.addColorStop(1, "#000");
    ctx.fillStyle = g; ctx.fillRect(0, fadeTop, SIZE, SIZE - fadeTop);
    // 가장 긴 줄이 폭 안에 들어가는 가장 큰 글자 크기(띠가 있는 줄은 띠 여백만큼 더 좁게 본다)
    let size = 112;
    for (; size > 60; size -= 4) {
      ctx.font = `900 ${size}px ${FONT}`; spacing(ctx, -size * 0.045);
      if (lines.every((l, i) => ctx.measureText(l).width <= SIZE - pad * 2 - (i + 1 === o.band ? 36 : 0))) break;
    }
    ctx.font = `900 ${size}px ${FONT}`; spacing(ctx, -size * 0.045);
    const lh = size * 1.2;
    let base = SIZE - 76 - (lines.length - 1) * lh;
    lines.forEach((l, i) => {
      const hit = i + 1 === o.band;
      if (hit) { ctx.fillStyle = A.acc; ctx.fillRect(pad - 8, base - size * 0.9, ctx.measureText(l).width + 36, size * 1.14); }
      ctx.fillStyle = hit ? A.on : "#fff";
      ctx.fillText(l, pad + (hit ? 10 : 0), base);
      base += lh;
    });
    const label = o.label.trim();
    if (label) {
      ctx.font = `900 40px ${FONT}`; spacing(ctx, -1);
      const w = ctx.measureText(label).width + 44;
      ctx.fillStyle = A.tag; ctx.beginPath(); ctx.roundRect(56, 52, w, 60, 4); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.fillText(label, 78, 96);
    }
    spacing(ctx, 0);
    return;
  }
  ctx.fillStyle = "rgba(8,11,16,0.55)"; ctx.fillRect(0, 0, SIZE, SIZE);
  const size = 96;
  ctx.font = `900 ${size}px ${FONT}`; spacing(ctx, -3);
  const all = lines.flatMap((l) => wrap(ctx, l, SIZE - 144)).slice(0, 4), lh = size * 1.24;
  let y = (SIZE - all.length * lh) / 2 + size * 0.85;
  ctx.textAlign = "center"; ctx.fillStyle = "#fff"; ctx.shadowColor = "rgba(0,0,0,0.5)"; ctx.shadowBlur = 18;
  all.forEach((l) => { ctx.fillText(l, SIZE / 2, y); y += lh; });
  ctx.shadowBlur = 0; ctx.textAlign = "left"; spacing(ctx, 0);
  ctx.fillStyle = A.acc; ctx.fillRect(SIZE / 2 - 60, y - size * 0.6, 120, 10);
}

function Cover({ ticket, keyword, title, scene: firstScene, text: first, left, onLeft }: { ticket: string; keyword: string; title: string; scene: string; text: CoverText; left: number; onLeft: (l: Left) => void }) {
  const api = useApi();
  const ref = useRef<HTMLCanvasElement>(null);
  const [scene, setScene] = useState(firstScene);
  const [style, setStyle] = useState("photo");
  const [tone, setTone] = useState("");
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [text, setText] = useState(first.lines.join("\n"));
  const [band, setBand] = useState(first.band);
  const [label, setLabel] = useState(first.label);
  const [color, setColor] = useState(first.color in ACCENTS ? first.color : "노랑");
  const [layout, setLayout] = useState<Layout>("thumb");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { if (ref.current && img) drawCover(ref.current, img, { lines: text.split("\n"), band, label, layout, color }); }, [img, text, band, label, layout, color]);
  const make = async () => {
    setBusy(true); setError("");
    try {
      const r = await api("/api/blog-check/premium", { body: { step: "cover", ticket, keyword, title, scene, style, tone } });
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
      <p className="mt-1 text-xs leading-relaxed text-[#8a99ad]">배경 사진은 AI가 이 글의 장소와 물건으로 찍은 듯이 만들고, 큰 제목 세 줄은 그 위에 또렷하게 얹습니다. 배경은 처음 1장과 다시 만들기 {PREMIUM_COVERS - 1}번까지, 문구·강조 줄·라벨·색·배치는 횟수와 상관없이 바꿀 수 있습니다. 1080×1080 정사각형으로 내려받습니다.</p>
      <div className="mt-3 space-y-2">
        <textarea id="cover-scene" rows={2} className={inputCls + " !text-[13px]"} value={scene} maxLength={300} onChange={(e) => setScene(e.target.value)} placeholder="표지에 넣을 장면: 뒤에는 장소, 앞에는 주제를 나타내는 물건. 예: 주방 조리대 위 나무 도마에 놓인 노릇한 통삼겹, 뒤로 흐릿한 에어프라이어" aria-label="표지 장면 설명" />
        <div className="flex flex-wrap items-center gap-2">
          {STYLES.map(([k, name]) => <button key={k} type="button" aria-pressed={style === k} className={chip(style === k)} onClick={() => setStyle(k)}>{name}</button>)}
          <input id="cover-tone" className={inputCls + " !w-56 !py-1.5 !text-[13px]"} value={tone} maxLength={80} onChange={(e) => setTone(e.target.value)} placeholder="색·분위기(선택) 예: 따뜻한 저녁 조명" aria-label="표지 색과 분위기" />
        </div>
        <button id="cover-run" type="button" className={btnGhostCls} disabled={busy || left <= 0 || scene.trim().length < 5} onClick={make}>{busy ? "만드는 중 (10~30초)" : img ? "배경 다시 만들기" : "표지 배경 만들기"}</button>
      </div>
      {error && <p className="mt-2 text-[13px] text-[#fb7185]">{error}</p>}
      {img && (
        <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
          <canvas ref={ref} className="aspect-square w-full rounded-xl" aria-label="표지 미리보기" />
          <div className="space-y-2.5">
            <div className="flex flex-wrap gap-2">{LAYOUTS.map(([k, name]) => <button key={k} type="button" aria-pressed={layout === k} className={chip(layout === k)} onClick={() => setLayout(k)}>{name}</button>)}</div>
            <textarea id="cover-text" rows={3} className={inputCls} value={text} onChange={(e) => setText(e.target.value.split("\n").slice(0, 3).join("\n"))} placeholder={"표지 문구 (한 줄에 10자 안팎, 세 줄까지)"} aria-label="표지 문구 세 줄" />
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#8a99ad]">
              <span>강조 띠</span>
              {[1, 2, 3, 0].map((n) => <button key={n} type="button" aria-pressed={band === n} className={chip(band === n)} onClick={() => setBand(n)}>{n ? `${n}번째 줄` : "없음"}</button>)}
            </div>
            <input id="cover-label" className={inputCls + " !w-48 !py-1.5 !text-[13px]"} value={label} maxLength={8} onChange={(e) => setLabel(e.target.value)} placeholder="라벨(선택) 예: 레시피" aria-label="왼쪽 위 라벨" />
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="강조색">
              <span className="text-xs text-[#8a99ad]">강조색</span>
              {Object.entries(ACCENTS).map(([name, a]) => <button key={name} type="button" title={`${name} · ${a.fits}`} aria-label={`강조색 ${name} (${a.fits})`} aria-pressed={color === name} onClick={() => setColor(name)} className="h-7 w-7 rounded-full" style={{ background: a.acc, outline: color === name ? "2px solid #eef4fb" : "none", outlineOffset: 2 }} />)}
              <span className="text-xs text-[#56657a]">{color} · {ACCENTS[color]?.fits}</span>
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
      {!plan.can("ultra") && !plan.has("premium") ? <div className="mt-3"><UpgradeHint need="ultra" what="고급 글 만들기" /></div> : (
        <>
          <p className="mt-2 px-1 text-xs text-[#8a99ad]"><QuotaLeft kind="premium" /></p>
          <form className="mt-2 grid gap-2 md:grid-cols-[minmax(0,1fr)_auto_auto]" onSubmit={(e) => { e.preventDefault(); getMemos(); }}>
            <input id="premium-kw" className={inputCls} value={kw} onChange={(e) => { setKw(e.target.value); }} placeholder="쓸 글의 검색어 예: 아이폰 배터리 교체 비용" aria-label="쓸 글의 검색어" />
            <KindSelect id="premium-kind" className="md:!w-44" value={kind} onChange={setKind} />
            <button id="premium-memos" className={btnGhostCls + " !min-h-[44px]"} disabled={!!busy || !kw.trim()}>{busy === "memos" ? "예시 만드는 중 (10~20초)" : memos.length ? "메모 예시 다시 받기" : "1. 메모 예시 받기"}</button>
          </form>
          <KeywordChips className="mt-2" label="검색어는 눌러서 넣기" onPick={(k) => { setKw(k); setMemos([]); }} />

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
          <Cover key={ticket} ticket={ticket} keyword={kw} title={res.title} scene={res.cover} text={res.coverText} left={left.cover} onLeft={setLeft} />
        </div>
      )}
    </Card>
  );
}
