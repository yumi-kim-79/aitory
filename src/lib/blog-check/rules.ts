import { AXES, AxisKey, FIRST_PERSON, HYPE_WORDS, ITEMS, LINE_CHARS, ORDER_WORDS, TITLE_SPECIAL, gradeOf } from "./rubric";
import { parseDraft, ParsedDraft } from "./parse-draft";
import { kindOf } from "./kinds";

export interface DraftInput {
  title: string;
  body: string;
  keyword?: string;
  stage: "pre" | "post";
  kind?: string;
  photosManual?: number | null;
}
export interface Finding {
  axis: AxisKey;
  by: "rule" | "ai";
  reason: string;
  quote?: string;
  fix?: string;
  ask?: string;
}
export interface SectionSignal {
  head: string;
  meta: boolean;
  chars: number;
  fpN: number;
  ord: number;
  facts: number;
  first: string;
}
export interface RuleMetrics {
  chars: number;
  heads: number;
  headGuess: boolean;
  paras: number;
  longParas: number;
  imgN: number;
  expMarks: number;
  imgMarks: number;
  leftMarks: number;
  fpTotal: number;
  ordTotal: number;
  facts: number;
  hype: number;
  hasList: boolean;
  hasTable: boolean;
  hasSummary: boolean;
  hasEnd: boolean;
  tLen: number;
}
export interface RuleResult {
  scores: Record<string, number>;
  findings: Finding[];
  metrics: RuleMetrics;
  sections: SectionSignal[];
  cleanText: string;
  /** 경험 문장·구체 사실·순서 표현을 센 구간. 소제목이 없으면 본문을 나눈 부분들이다. */
  scored?: SectionSignal[];
  /** 소제목을 찾지 못해 본문을 나눠서 본 글 */
  noHeads?: boolean;
  /** 채점에 쓴 글 종류 */
  kind: string;
  /** 이 글 종류에서는 보지 않아 뺀 항목 */
  skip: string[];
}

export function sentencesOf(t: string): string[] {
  return t
    .split(/(?<=[.!?。])\s+|\n+/)
    .map((s) => s.replace(/^[#>\-*•\s\d.)]+/, "").trim())
    .filter((s) => s.length > 1);
}
export const hasFirstPerson = (s: string) => FIRST_PERSON.some(([, re]) => re.test(s));
export const orderCount = (s: string) => ORDER_WORDS.reduce((n, w) => n + (s.split(w).length - 1), 0);
export const factCount = (s: string) => (s.match(/\d+(?:[.,:]\d+)*|v\d|버전|\s>\s|→|설정\s?>|메뉴/g) || []).length;
export const hypeCount = (s: string) => HYPE_WORDS.reduce((n, w) => n + (s.split(w).length - 1), 0);
const clip = (s: string, n = 110) => {
  s = s.replace(/\s+/g, " ").trim();
  return s.length > n ? s.slice(0, n) + "…" : s;
};

/** 규칙 검사. Claude 호출 없이 코드로만 센다. */
export function runRules(input: DraftInput): RuleResult {
  const { title, stage } = input;
  const K = kindOf(input.kind);
  const kw = (input.keyword || "").trim();
  const P: ParsedDraft = parseDraft(input.body);
  const lines = P.text.split("\n");

  const heads: { i: number; text: string }[] = [];
  lines.forEach((l, i) => {
    const m = l.match(/^(#{2,3})\s+(.+)$/);
    if (m) heads.push({ i, text: m[2].replace(/[*_`]/g, "").trim() });
  });
  let headGuess = false;
  if (!heads.length) {
    headGuess = true;
    lines.forEach((l, i) => {
      const t = l.trim();
      if (t && t.length <= 28 && !/[.!?다요죠,]$/.test(t) && !/^[-*•\d]/.test(t) && (i === 0 || !lines[i - 1].trim()) && lines[i + 1]?.trim()) heads.push({ i, text: t });
    });
  }
  const metaHead = /요약|정리|마무리|결론|마치며|FAQ|자주\s?묻는|함께\s?보면/;
  const secs = heads.map((h, k) => {
    const end = k + 1 < heads.length ? heads[k + 1].i : lines.length;
    const body = lines.slice(h.i + 1, end).join("\n");
    const ss = sentencesOf(body);
    return {
      head: h.text,
      meta: metaHead.test(h.text),
      chars: body.replace(/\s/g, "").length,
      fpN: ss.filter(hasFirstPerson).length,
      ord: orderCount(body),
      facts: factCount(body),
      first: ss[0] || h.text,
    };
  });
  let core = secs.filter((s) => !s.meta && s.chars > 40);
  // 소제목을 찾지 못한 글은 0점으로 두지 않고, 본문을 최대 4부분으로 나눠 부분마다 같은 기준으로 본다
  const noHeads = !core.length;
  if (noHeads) {
    let ps = P.text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    if (ps.length < 2) ps = P.text.split("\n").map((p) => p.trim()).filter(Boolean);
    const n = Math.min(4, ps.length);
    core = Array.from({ length: n }, (_, k) => {
      const body = ps.slice(Math.floor((k * ps.length) / n), Math.floor(((k + 1) * ps.length) / n)).join("\n");
      const ss = sentencesOf(body);
      return { head: n > 1 ? `본문 ${k + 1}번째 부분` : "본문", meta: false, chars: body.replace(/\s/g, "").length, fpN: ss.filter(hasFirstPerson).length, ord: orderCount(body), facts: factCount(body), first: ss[0] || "" };
    }).filter((s) => s.chars > 40);
  }
  const at = (s: SectionSignal) => (noHeads ? `${s.head}에` : `"${s.head}" 소제목에`);
  const plain = P.text.replace(/^#{1,6}\s+/gm, "").replace(/[*_`>|]/g, "");
  const chars = plain.replace(/\s/g, "").length;
  const allS = sentencesOf(P.text);

  const paras = P.text
    .split(/\n\s*\n/)
    .map((p) => p.split("\n").filter((l) => l.trim() && !/^\s*(\||[-*•]\s|\d+[.)]\s|#{1,6}\s)/.test(l)).join("\n").trim())
    .filter(Boolean);
  const pLines = (p: string) => p.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.trim().length / LINE_CHARS)), 0);
  const longParas = paras.filter((p) => pLines(p) > 3);
  const hasList = /^\s*(\d+[.)]|[-*•])\s+/m.test(P.text);
  const hasTable = /^\s*\|.*\|\s*$/m.test(P.text) || P.marks.table > 0;
  const head30 = P.text.slice(0, Math.max(200, P.text.length * 0.3));
  const tail = P.text.slice(-Math.max(300, P.text.length * 0.25));
  const hasSummary = /3\s?줄\s?요약|세\s?줄\s?요약|한눈에|핵심\s?요약|요약/.test(head30);
  const hasEnd = heads.some((h) => /정리|마무리|결론|마치며/.test(h.text)) || /정리하면|정리하자면|요약하면|마무리하면/.test(tail);
  const hype: { w: string; s: string }[] = [];
  allS.forEach((s) => HYPE_WORDS.forEach((w) => { if (s.includes(w)) hype.push({ w, s }); }));
  const imgN = input.photosManual != null && stage === "post" ? input.photosManual : P.marks.img.length + P.mdImgs;
  const expMarks = P.marks.exp.length + P.marks.draft.length;
  const tLen = [...title].length;
  const tBad = [...new Set(title.match(TITLE_SPECIAL) || [])];
  const tKwExact = kw ? title.startsWith(kw) : null;
  const tKwLoose = kw ? title.replace(/\s/g, "").startsWith(kw.replace(/\s/g, "")) : null;

  const frac = <T,>(arr: T[], ok: (x: T) => boolean) => (arr.length ? arr.filter(ok).length / arr.length : 0);
  const hN = heads.length;
  const [tFull, tHalf] = K.title, [pFull, pGood, pSome] = K.photos, [hMin, hMax] = K.heads;
  // 글 종류에 따라 보지 않는 항목: 순서 표현(따라 하는 글만), 발행 전 초안 표시(표시를 쓰는 작업 방식만)
  const skip = [...(K.order ? [] : ["order"]), ...(K.drafts || stage === "post" ? [] : ["drafts"])];
  const S: Record<string, number> = {
    fpPerSec: 10 * frac(core, (s) => s.fpN >= K.fpMin),
    photos: imgN >= pFull ? 5 : imgN >= pGood ? 4 : imgN >= pSome ? 2 : imgN >= 1 ? 1 : 0,
    drafts: stage === "post" ? (P.marks.all.length ? 0 : 5) : expMarks >= 3 && expMarks <= 4 ? 5 : expMarks <= 6 ? 3 : 1,
    factsRule: 5 * frac(core, (s) => s.facts >= 1),
    summary: (hasSummary ? 2 : 0) + (hasEnd ? 2 : 0),
    structure: (paras.length ? 2 * (1 - longParas.length / paras.length) : 2) + (hN >= hMin && hN <= hMax ? 2 : hN === hMin - 1 || hN === hMax + 1 ? 1 : 0),
    order: 6 * frac(core, (s) => s.ord >= 2),
    hype: Math.max(0, 3 - hype.length),
    tLen: tLen <= tFull ? 4 : tLen <= tHalf ? 2 : 0,
    tChar: Math.max(0, 3 - tBad.length * 1.5),
    tKw: kw ? (tKwExact ? 3 : tKwLoose ? 2 : 0) : 3,
  };

  const F: Finding[] = [];
  const add = (f: Omit<Finding, "by">) => F.push({ ...f, by: "rule" });
  if (tLen > tFull) add({ axis: "title", reason: `제목이 공백 포함 ${tLen}자입니다. ${tFull}자 이내로 줄이세요.`, quote: title });
  if (tBad.length) add({ axis: "title", reason: `제목에 특수문자 ${tBad.map((c) => `"${c}"`).join(" ")}가 있습니다. 고유 명칭의 기호가 아니면 빼세요.`, quote: title });
  if (kw && !tKwExact) add({ axis: "title", reason: `목표 검색어 "${kw}"가 제목 맨 앞에 그대로 있지 않습니다.`, quote: title });
  core.filter((s) => s.fpN < K.fpMin).forEach((s) => add({ axis: "experience", reason: `${at(s)} 1인칭 문장이 ${s.fpN}개뿐입니다(기준 ${K.fpMin}개).`, quote: s.first, ask: K.fpAsk }));
  core.filter((s) => s.facts < 1).forEach((s) => add({ axis: "expertise", reason: `${at(s)} ${K.facts} 같은 구체 사실이 없습니다.`, quote: s.first }));
  if (K.order) core.filter((s) => s.ord < 2).forEach((s) => add({ axis: "readability", reason: `${at(s)} 순서 표현(먼저, 그다음, 이어서, 마지막으로)이 ${s.ord}개입니다.`, quote: s.first }));
  longParas.slice(0, 5).forEach((p) => add({ axis: "readability", reason: `3줄을 넘는 문단입니다(약 ${pLines(p)}줄). 두 문단으로 나누세요.`, quote: clip(p) }));
  hype.forEach((h) => add({ axis: "accuracy", reason: `과장 표현 "${h.w}"이 있습니다.`, quote: h.s }));
  if (!hasSummary) add({ axis: "readability", reason: "글 앞부분에 3줄 요약이 없습니다." });
  if (!hasEnd) add({ axis: "readability", reason: "글 끝에 정리 단락이 없습니다." });
  if (hN < hMin || hN > hMax) add({ axis: "readability", reason: `소제목이 ${hN}개입니다. ${hMin}~${hMax}개가 읽기 좋습니다.` });
  if (imgN < pGood) add({ axis: "experience", reason: `사진·캡처가 ${imgN}장입니다. ${K.label} 글은 ${pFull}장 이상을 권장하고 ${pGood}장 미만은 감점됩니다.` });
  if (stage === "post") P.marks.all.forEach((m) => add({ axis: "experience", reason: "지우지 않고 발행한 표시가 있습니다.", quote: m }));

  return {
    scores: S,
    findings: F,
    sections: secs,
    scored: core,
    noHeads,
    cleanText: P.text,
    kind: K.label,
    skip,
    metrics: {
      chars, heads: hN, headGuess, paras: paras.length, longParas: longParas.length, imgN, expMarks,
      imgMarks: P.marks.img.length, leftMarks: P.marks.all.length,
      fpTotal: allS.filter(hasFirstPerson).length, ordTotal: orderCount(P.text), facts: factCount(P.text),
      hype: hype.length, hasList, hasTable, hasSummary, hasEnd, tLen,
    },
  };
}

export interface ScoredItem { id: string; axis: AxisKey; label: string; by: "rule" | "ai"; max: number; got: number | null }
export interface ScoreSummary {
  total: number;
  grade: string;
  axes: Record<AxisKey, number>;
  items: ScoredItem[];
  ai: boolean;
}

/** 규칙 점수와 AI 점수(항목별 0~10)를 합산한다. AI 점수가 없으면 규칙 항목 비율로 추정한다. */
export function summarize(rule: RuleResult, aiScores: Record<string, number> | null, hasKeyword: boolean): ScoreSummary {
  const items: ScoredItem[] = ITEMS.map((it) => {
    const max = !hasKeyword && it.noKw != null ? it.noKw : it.max;
    let got: number | null = null;
    if (it.by === "rule") got = rule.scores[it.id] ?? 0;
    else if (aiScores && aiScores[it.id] != null) got = (max * Math.max(0, Math.min(10, Number(aiScores[it.id]) || 0))) / 10;
    return { id: it.id, axis: it.axis, label: it.label, by: it.by, max, got };
  }).filter((it) => it.max > 0 && !rule.skip.includes(it.id));
  const axes = {} as Record<AxisKey, number>;
  for (const a of AXES) {
    const its = items.filter((i) => i.axis === a.key);
    // 이 글 종류에서 뺀 항목이 있는 축은 남은 항목의 비율로 축 만점에 맞춘다
    const cut = ITEMS.some((it) => it.axis === a.key && rule.skip.includes(it.id));
    if (aiScores) {
      // AI가 점수를 주지 않은 항목은 0점으로 치지 않고 빼고 계산한다
      const known = its.filter((i) => i.got != null);
      const kMax = known.reduce((s, i) => s + i.max, 0);
      const sum = known.reduce((s, i) => s + (i.got || 0), 0);
      axes[a.key] = cut || known.length < its.length ? (kMax ? (sum / kMax) * a.max : 0) : sum;
    }
    else {
      const r = its.filter((i) => i.by === "rule");
      const rMax = r.reduce((s, i) => s + i.max, 0);
      axes[a.key] = rMax ? (r.reduce((s, i) => s + (i.got || 0), 0) / rMax) * a.max : 0;
    }
    axes[a.key] = Math.round(axes[a.key] * 10) / 10;
  }
  const total = Math.round(Object.values(axes).reduce((s, v) => s + v, 0) * 10) / 10;
  return { total, grade: gradeOf(total), axes, items, ai: !!aiScores };
}
