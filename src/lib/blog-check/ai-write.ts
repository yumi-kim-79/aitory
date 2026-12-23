// AI가 글을 고쳐 쓰거나(수정 완성본) 초안을 쓰는(AI 초안 쓰기) 유료 기능.
// 겪지 않은 경험은 지어내지 않는다: 경험이 필요한 자리는 【경험: 질문】 표시로 남겨 글쓴이가 채우게 한다.
import Anthropic from "@anthropic-ai/sdk";
import { bumpClaudeUsage } from "./naver";
import { SCORING_MODEL } from "./prompt";
import { DraftInput, runRules, summarize } from "./rules";
import { kindOf } from "./kinds";

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
export const WRITE_MAX_CHARS = 12000;

// 이 모델은 답하기 전에 생각하는 분량도 출력 토큰에 들어가므로 한도를 넉넉히 준다. temperature는 받지 않는다.
async function ask(prompt: string, system: string): Promise<string> {
  const res = await client.messages.create({ model: SCORING_MODEL, max_tokens: 16000, system, messages: [{ role: "user", content: prompt }] });
  await bumpClaudeUsage(res.usage?.input_tokens || 0, res.usage?.output_tokens || 0);
  return res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
}

export const format = (kind?: string) => { const K = kindOf(kind); return `글의 틀:
- 제목: 공백 포함 ${K.title[0]}자 이내, 특수문자 없음, 목표 검색어가 있으면 그 검색어로 시작.
- 맨 앞에 핵심을 세 줄로 요약한다("3줄 요약" 소제목).
- 소제목은 ${K.heads[0]}~${K.heads[1]}개, 마크다운 "## "로 쓴다. 문단은 두세 문장마다 줄을 나눈다.
${K.order ? `- 따라 하는 순서는 "먼저", "그다음", "이어서", "마지막으로"로 잇고, 번호 목록이나 표를 쓸 수 있는 곳은 쓴다.` : "- 번호 목록이나 표로 정리할 수 있는 곳은 그렇게 쓴다."}
- 소제목마다 ${K.facts} 같은 확인할 수 있는 정보를 넣되, 원문이나 메모에 없는 값은 지어내지 않는다.
- "무조건", "최고", "완벽" 같은 과장 표현은 쓰지 않는다.
- 이미지가 들어갈 자리는 두 가지로 나눠 표시한다. 소제목 하나에 하나를 넘기지 않고, 글 전체에 3~6곳 둔다.
  · 【AI 이미지: 장면 설명】 분위기나 상황을 보여 주는 사진처럼 AI가 그려도 되는 자리. 그 소제목이 말하는 내용의 한 순간을 사진 한 장으로 찍는다고 생각하고 한 문장으로 구체적으로 적는다: 어디서(장소), 무엇이 놓여 있는지(본문에 나온 물건·재료·도구), 사람이 있다면 누가 무엇을 하는지. 어느 글에나 쓸 수 있는 장면(책상 위 노트북, 웃는 사람)은 쓰지 않는다. 글자, 로고, 실제 화면, 실제 제품의 정확한 모습이 필요한 장면도 여기에 쓰지 않는다.
  · 【캡처: 어떤 화면인지】 앱·웹·설정 화면, 결제 내역, 실제 제품·장소 사진처럼 글쓴이가 직접 캡처하거나 찍어야 하는 자리. 어떤 화면의 어느 부분인지 적는다. 순서를 따라 하는 글이면 단계마다 필요한 화면을 빠뜨리지 않는다.
- 글 끝에 "정리하면"으로 시작하는 정리 단락을 둔다.
경험에 대한 규칙(가장 중요):
- 글쓴이가 직접 한 일은 원문이나 메모에 적힌 것만 "제가 ~해 보니"처럼 1인칭으로 쓴다.
- 적혀 있지 않은 경험, 수치, 결과를 지어내지 않는다. 경험이 필요한 자리에는 【경험: 글쓴이에게 묻는 질문】을 넣는다.

출력 형식(이 세 구역만, 다른 말은 쓰지 않는다):
===제목===
(제목 한 줄)
===본문===
(본문 전체)
===바꾼 점===
- (무엇을 왜 바꿨는지 한 줄씩, 최대 8줄)`; };

export interface WriteResult {
  title: string; body: string; changes: string[];
  /** 글쓴이가 채워야 할 【경험: …】 자리 수와 이미지 자리 수(AI 이미지 + 캡처) */
  expMarks: number; imgMarks: number; chars: number;
  /** 이미지 자리 목록. ai는 AI로 만들 수 있는 장면, capture는 글쓴이가 직접 캡처하거나 찍어야 하는 화면. */
  slots: ImageSlot[];
  /** 규칙 점수(AI 채점 없이 추정). 고쳐 쓰기에서는 고치기 전 점수도 함께 준다. */
  ruleTotal: number; ruleBefore?: number;
}

export interface ImageSlot { kind: "ai" | "capture"; text: string; /** 이 자리가 들어 있는 소제목과 바로 앞 문단. 이미지를 글 내용에 맞추는 데 쓴다. */ context?: string }
/** 본문에서 이미지 자리 표시를 순서대로 뽑는다. 예전 표시(【이미지: …】)는 직접 넣을 자리로 본다. */
export function imageSlots(body: string): ImageSlot[] {
  const out: ImageSlot[] = [];
  for (const m of body.matchAll(/【\s*(AI\s*이미지|캡처|캡쳐|이미지|사진)\s*[:：]\s*([^】]+)】/g)) {
    const kind = /^AI/i.test(m[1]) ? "ai" : "capture";
    const before = body.slice(0, m.index).replace(/【[^】]*】/g, "");
    const head = (before.match(/(?:^|\n)##\s*([^\n]+)(?![\s\S]*\n##\s)/)?.[1] || "").trim();
    const near = before.slice(before.lastIndexOf("\n## ") + 1).replace(/^##[^\n]*\n/, "").replace(/[|*#>-]+/g, " ").replace(/\s+/g, " ").trim().slice(-260);
    out.push({ kind, text: m[2].trim().slice(0, 300), ...(kind === "ai" ? { context: [head && `소제목: ${head}`, near].filter(Boolean).join(" / ").slice(0, 360) } : {}) });
  }
  return out;
}

export function parse(text: string): { title: string; body: string; changes: string[] } | null {
  const t = text.split("===제목===")[1], b = text.split("===본문===")[1];
  if (!t || !b) return null;
  const title = t.split("===본문===")[0].trim().split("\n")[0].replace(/^#+\s*/, "").trim();
  const [bodyRaw, changesRaw = ""] = b.split("===바꾼 점===");
  const body = bodyRaw.trim();
  if (!title || body.length < 200) return null;
  return { title, body, changes: changesRaw.split("\n").map((l) => l.replace(/^[-•\s]+/, "").trim()).filter(Boolean).slice(0, 8) };
}

const ruleTotal = (input: DraftInput) => summarize(runRules(input), null, !!input.keyword).total;
export const finish = (p: { title: string; body: string; changes: string[] }, base: Pick<DraftInput, "keyword" | "kind">, before?: number, slots = imageSlots(p.body)): WriteResult => ({
  ...p, slots,
  expMarks: (p.body.match(/【경험/g) || []).length, imgMarks: slots.length, chars: p.body.replace(/\s/g, "").length,
  ruleTotal: ruleTotal({ title: p.title, body: p.body, keyword: base.keyword, kind: base.kind, stage: "pre", photosManual: null }),
  ...(before != null ? { ruleBefore: before } : {}),
});

/** 진단에서 나온 고칠 점을 반영해 글 전체를 다시 쓴다. 글쓴이가 쓴 사실과 경험은 그대로 둔다. */
export async function rewritePost(input: DraftInput, extraFixes: string[] = []): Promise<WriteResult> {
  const rule = runRules(input);
  const before = summarize(rule, null, !!input.keyword).total;
  const fixes = [...rule.findings.map((f) => f.reason), ...extraFixes].filter(Boolean).slice(0, 14);
  const raw = await ask(`아래 블로그 글을 고쳐 써서 완성본을 만든다.
목표 검색어: ${input.keyword?.trim() || "없음"}
글 종류: ${kindOf(input.kind).label}(${kindOf(input.kind).hint})
진단에서 나온 고칠 점:
${fixes.length ? fixes.map((f) => `- ${f}`).join("\n") : "- 없음(틀과 읽기 흐름만 다듬는다)"}

원문 제목: ${input.title}
원문 본문:
"""
${rule.cleanText.slice(0, WRITE_MAX_CHARS)}
"""

원문에 있는 사실·수치·경험·말투는 그대로 살리고, 빠뜨리지 않는다. 분량은 원문보다 줄이지 않는다.

${format(input.kind)}`, "너는 네이버 블로그 글을 다듬는 편집자다. 글쓴이의 사실과 경험을 지키면서 읽기 좋고 검색 의도에 맞는 글로 고친다. 겪지 않은 일을 지어내지 않는다. 모든 문장은 한국어 존댓말로 쓴다.");
  const p = parse(raw);
  if (!p) throw new Error("AI가 완성본을 끝까지 쓰지 못했습니다. 잠시 뒤 다시 해 주세요.");
  return finish(p, input, before);
}

/**
 * 검색어와 글쓴이의 경험 메모로 초안을 쓴다. 메모에 없는 경험은 질문 표시로 남긴다.
 * 메모가 없으면 검색어만으로 쓴다: 경험 문장은 하나도 쓰지 않고, 경험이 들어갈 자리를 소제목마다 질문 표시로 남긴다.
 */
export async function composeDraft(o: { keyword: string; memo?: string; kind?: string; answerItems?: string[] }): Promise<WriteResult> {
  const memo = (o.memo || "").trim();
  const raw = await ask(`검색어 "${o.keyword}"로 찾아오는 사람이 읽을 네이버 블로그 글의 초안을 쓴다.
글 종류: ${kindOf(o.kind).label}(${kindOf(o.kind).hint})
${o.answerItems?.length ? `이 검색어의 상위 글이 공통으로 다루는 항목(빠뜨리지 않는다):\n${o.answerItems.map((x) => `- ${x}`).join("\n")}\n` : ""}
${memo ? `글쓴이가 직접 겪은 일과 알고 있는 사실 메모:
"""
${memo.slice(0, 4000)}
"""

메모에 적힌 내용만 글쓴이의 경험과 사실로 쓴다.` : `글쓴이의 메모는 없다. 글쓴이가 무엇을 겪었는지 전혀 모르므로 "제가 ~해 보니" 같은 1인칭 경험 문장은 한 문장도 쓰지 않는다.
대신 소제목마다 글쓴이의 경험이 들어가면 좋은 자리에 【경험: 글쓴이에게 묻는 질문】을 넣는다(글 전체에 4~6곳). 질문은 글쓴이가 한두 문장으로 답할 수 있게 구체적으로 쓴다(언제, 어디서, 얼마, 결과가 어땠는지).
"3줄 요약"도 경험이 아니라 이 글이 알려 주는 내용으로 쓴다.`}
분량: 본문은 공백을 빼고 1,800자 이상으로 쓴다(표시 【…】는 글자 수에 넣지 않는다). 소제목마다 네 문장 이상 쓴다.
메모가 짧거나 없어도 분량을 줄이지 않는다. 경험을 지어내는 대신, 이 검색어로 찾아온 사람이 알아야 할 절차·선택 기준·주의할 점·자주 묻는 질문처럼 경험 없이도 쓸 수 있는 설명으로 채운다. 정확한 값을 모르는 가격·기간·수치는 쓰지 않고 "발행 전에 확인할 것"에 적는다.

${format(o.kind).replace("- (무엇을 왜 바꿨는지 한 줄씩, 최대 8줄)", "- (발행 전에 글쓴이가 채우거나 확인할 것을 한 줄씩, 최대 8줄)")}`, "너는 네이버 블로그 글의 초안을 쓰는 작가다. 글쓴이의 메모에 있는 경험과 사실만 쓰고, 없는 경험은 지어내지 않고 질문 표시로 남긴다. 모든 문장은 한국어 존댓말로 쓴다.");
  const p = parse(raw);
  if (!p) throw new Error("AI가 초안을 끝까지 쓰지 못했습니다. 잠시 뒤 다시 해 주세요.");
  return finish(p, { keyword: o.keyword, kind: o.kind });
}
