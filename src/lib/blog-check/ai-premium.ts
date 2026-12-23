// 울트라 요금제의 "고급 글 만들기": 검색어에 맞는 메모 예시를 보여 주고, 고른 메모로 더 좋은 모델이 긴 글을 쓰고, 고쳐 달라는 말대로 다시 쓴다.
// 경험에 대한 원칙은 다른 AI 글쓰기와 같다: 메모 예시는 "이런 경험이 있다면" 고르라고 보여 주는 것이고, 글쓴이가 고르고 고친 메모만 경험으로 쓴다.
// 모델을 바꾸면 plans.ts의 가격 근거(한 건 원가)도 다시 계산한다. 환경변수 BLOGCHECK_PREMIUM_MODEL, BLOGCHECK_MEMO_MODEL로 바꿀 수 있다.
import Anthropic from "@anthropic-ai/sdk";
import { adminDb } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import { finish, format, parse, WriteResult } from "./ai-write";
import { parseJsonLoose } from "./prompt";
import { kindOf } from "./kinds";

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
/** 글과 수정본을 쓰는 모델(2026-12 기준 입력 100만 토큰 $4, 출력 $20) */
export const PREMIUM_MODEL = process.env.BLOGCHECK_PREMIUM_MODEL || "claude-opus-5-6";
/** 메모 예시를 만드는 모델(입력 $2, 출력 $10) */
export const MEMO_MODEL = process.env.BLOGCHECK_MEMO_MODEL || "claude-sonnet-5-6";
export const PREMIUM_MEMO_MAX = 6000;
export const PREMIUM_BODY_MAX = 14000;
export const PREMIUM_REQUEST_MAX = 600;

const kstToday = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);

// 이 모델들은 답하기 전에 생각하는 분량도 출력 토큰에 들어간다. max_tokens가 한 번 호출의 원가 상한이다.
// 응답이 길어 연결이 끊기지 않도록 스트리밍으로 받는다. 사용량은 저렴한 모델과 섞이지 않게 따로 적는다.
async function ask(model: string, maxTokens: number, prompt: string, system: string): Promise<string> {
  const res = await client.messages.stream({ model, max_tokens: maxTokens, output_config: { effort: "medium" }, system, messages: [{ role: "user", content: prompt }] }).finalMessage();
  // 원가를 실제 값으로 확인할 수 있게 호출마다 토큰 수를 남긴다
  console.log(`[blog-check/premium] ${model} 입력 ${res.usage?.input_tokens || 0} 출력 ${res.usage?.output_tokens || 0} 토큰 (${res.stop_reason})`);
  try {
    const tier = model === PREMIUM_MODEL ? "premium" : "memo";
    await adminDb.collection("blogcheck_usage").doc(kstToday()).set(
      { [`${tier}Calls`]: FieldValue.increment(1), [`${tier}InputTokens`]: FieldValue.increment(res.usage?.input_tokens || 0), [`${tier}OutputTokens`]: FieldValue.increment(res.usage?.output_tokens || 0) },
      { merge: true },
    );
  } catch { /* 사용량 기록 실패는 넘어간다 */ }
  if (res.stop_reason === "refusal") throw new Error("AI가 이 주제로는 글을 쓰지 않았습니다. 검색어나 메모를 바꿔 다시 해 주세요.");
  if (res.stop_reason === "max_tokens") throw new Error("글이 너무 길어져 끝까지 쓰지 못했습니다. 메모나 요청을 줄여 다시 해 주세요.");
  return res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
}

export interface MemoExample { title: string; text: string }

/**
 * 검색어에 맞는 메모 예시 4개. 서로 다른 상황·관점으로 만들고, 글쓴이가 자기 값으로 바꿔 쓸 자리는 ○○로 비워 둔다.
 * 글쓴이는 자기 경험과 맞는 것을 고르고 고쳐서 쓴다.
 */
export async function suggestMemos(o: { keyword: string; kind?: string }): Promise<MemoExample[]> {
  const K = kindOf(o.kind);
  const raw = await ask(MEMO_MODEL, 4000, `검색어 "${o.keyword}"로 블로그 글을 쓰려는 사람에게 보여 줄 "경험 메모 예시" 4개를 만든다.
글 종류: ${K.label}(${K.hint})

메모 예시는 글쓴이가 자기 경험과 가장 가까운 것을 골라 고쳐 쓰는 밑그림이다.
- 4개는 서로 다른 상황이나 관점이어야 한다(예: 처음 해 본 사람, 비용을 아끼려던 사람, 문제를 겪고 해결한 사람, 여러 가지를 견줘 본 사람). 이 검색어에 실제로 있을 법한 상황으로 고른다.
- 각 메모는 문장이 아니라 짧은 메모 5~7줄로 쓴다. 한 줄에 하나씩: 언제·어디서, 무엇을 했는지, 걸린 시간이나 비용, 막혔던 점, 결과, 다른 사람에게 해 주고 싶은 말.
- 글쓴이만 아는 값(날짜, 금액, 장소, 기간, 제품 이름, 수치)은 지어내지 않고 ○○로 비워 둔다. 예: "○월 ○일 방문", "비용 ○만 원".
- title은 그 메모가 어떤 상황인지 15자 안팎으로 쓴다.
- 과장하거나 광고처럼 쓰지 않는다.

JSON 배열 하나만 출력한다. 형식: [{"title":"...","text":"줄1\\n줄2\\n..."}]`, "너는 블로그 글쓴이의 경험을 끌어내는 편집자다. 글쓴이가 직접 겪은 일을 떠올리고 적기 쉽게 밑그림을 준다. 모든 문장은 한국어로 쓴다.");
  const list = parseJsonLoose<MemoExample[]>(raw, "[");
  const out = (Array.isArray(list) ? list : [])
    .map((m) => ({ title: String(m?.title || "").trim().slice(0, 40), text: String(m?.text || "").trim().slice(0, 700) }))
    .filter((m) => m.title && m.text.length >= 20)
    .slice(0, 4);
  if (out.length < 2) throw new Error("메모 예시를 만들지 못했습니다. 잠시 뒤 다시 해 주세요.");
  return out;
}

const SYSTEM = "너는 네이버 블로그에서 오래 읽히는 글을 쓰는 전문 작가다. 검색한 사람이 궁금해하는 것을 빠짐없이, 그러나 군더더기 없이 답한다. 글쓴이의 메모에 있는 경험과 사실만 글쓴이의 것으로 쓰고, 없는 경험과 수치는 지어내지 않는다. 모든 문장은 한국어 존댓말로 쓴다.";

/** 고급 글의 틀: 일반 초안의 틀에 깊이를 더하는 항목과 표지 구역을 붙인다. */
const premiumFormat = (kind: string | undefined, last: string) => `${format(kind).replace("- (무엇을 왜 바꿨는지 한 줄씩, 최대 8줄)", last)}
===표지===
장면: (표지 배경으로 쓸 사진 한 장을 한 문장으로. 뒤에는 이 주제가 벌어지는 장소, 앞에는 주제를 상징하는 실제 물건을 크게, 필요하면 옆에 그 일을 하는 사람의 옆모습이나 손. 본문에 나온 물건과 장소에서 고르고, 어느 글에나 쓸 수 있는 책상·노트북 장면은 쓰지 않는다. 글자·로고·실제 화면·실존 인물, 그리고 지도·간판·번호판·책 표지처럼 글자가 적히는 물건은 넣지 않는다)
문구: (표지에 크게 얹을 세 줄을 " / "로 나눠 쓴다. 한 줄에 10자 안팎. 첫 줄에 검색어의 핵심 낱말, 질문형이나 대조형으로 궁금하게. 숫자는 본문에 있는 것만. 느낌표와 과장 표현은 쓰지 않는다. 예: 에어프라이어 통삼겹 / 35분에 꺼내면 안 됩니다 / 속 확인하는 법 3가지)
강조: (위 세 줄 가운데 강조색 띠를 칠 한 줄의 번호. 1, 2, 3 중 하나)
라벨: (왼쪽 위 작은 배지에 넣을 2~5자. 예: 레시피, 육아 꿀팁, 살까 말까, 여행 코스)
색: (글의 분위기에 맞는 강조색 하나. 연두=해결·성장, 노랑=생활 꿀팁, 주황=가격·비용·음식, 빨강=주의·경고, 하늘=새 소식·기술, 핑크=유행·뷰티·육아, 민트=야외·여행·제도, 보라=심층·취미)

고급 글에서 더 지킬 것:
- 글은 답을 주는 첫 문단으로 시작한다. 첫 문단 두세 문장 안에 검색한 사람이 가장 궁금해하는 답을 먼저 주고, 그다음에 목차, 그 뒤에 "3줄 요약" 소제목 순서로 둔다("3줄 요약"을 글 맨 앞에 두지 않는다).
- 첫 문단 바로 다음, 첫 소제목 앞에 "목차" 한 줄과 번호 목록을 둔다. 항목은 본문 소제목과 글자까지 같게 쓰고("3줄 요약", "자주 묻는 질문", "정리하면"은 목차에 넣지 않는다), 이 목록에는 "## "를 붙이지 않는다.
- 소제목은 이 검색어로 찾아온 사람이 이어서 검색할 만한 말로 쓴다. 절반 이상은 질문형("얼마나 걸리나요?", "어떻게 확인하나요?")으로 하고, 소제목 바로 아래 첫 문장이 그 답이다.
- 다른 글에 흔히 빠져 있는 답 하나(실패했을 때의 대처, 조건이 다를 때 달라지는 점, 흔한 오해)를 한 소제목의 중심으로 다룬다.
- 소제목마다 "무엇을, 왜, 어떻게, 주의할 점"이 드러나게 쓰고, 같은 말을 되풀이해 분량을 채우지 않는다.
- 견줄 것이 둘 이상이면 표로 정리한다. 고르는 기준이 있으면 "이런 분께는 이것"처럼 상황별로 나눠 준다.
- "정리하면" 앞에 "자주 묻는 질문" 소제목을 두고, 이 검색어로 실제로 궁금해할 질문 3~4개에 두세 문장씩 답한다.
- 문장은 짧게 쓰고, 한 문단은 두세 문장을 넘기지 않는다. 뻔한 서론("안녕하세요, 오늘은 ~에 대해 알아보겠습니다")은 쓰지 않는다.
- 글쓴이의 메모에 있는 경험은 해당하는 소제목에 자연스럽게 녹이고, 한곳에 몰아 쓰지 않는다.
- 【경험: …】, 【AI 이미지: …】, 【캡처: …】 표시는 표의 칸 안에 넣지 않고 혼자 한 줄로 쓴다. 표에 넣을 값을 모르면 그 줄을 표에서 빼고 표 아래에 【경험: …】으로 묻는다.`;

/** 표지에 얹을 글자 제안. 화면에서 모두 고칠 수 있다. */
export interface CoverText { lines: string[]; band: number; label: string; color: string }
export interface PremiumResult extends WriteResult { cover: string; coverText: CoverText }
const COLORS = ["연두", "노랑", "주황", "빨강", "하늘", "핑크", "민트", "보라"];
function coverOf(raw: string, title: string): { cover: string; coverText: CoverText } {
  const block = raw.split("===표지===")[1] || "";
  const pick = (name: string) => (block.match(new RegExp(`(?:^|\\n)\\s*${name}\\s*[:：]\\s*([^\\n]+)`))?.[1] || "").replace(/^[(（]|[)）]$/g, "").trim();
  const lines = pick("문구").split("/").map((l) => l.trim().slice(0, 16)).filter(Boolean).slice(0, 3);
  const band = Number(pick("강조").match(/[123]/)?.[0] || 2);
  const color = COLORS.find((c) => pick("색").includes(c)) || "노랑";
  // 장면 줄에 이름표가 없으면(예전 형식) 구역의 첫 줄을 장면으로 본다
  const scene = pick("장면") || block.trim().split("\n")[0].replace(/^[(（]|[)）]$/g, "").trim();
  return { cover: scene.slice(0, 300), coverText: { lines: lines.length ? lines : [title.slice(0, 16)], band: Math.min(band, Math.max(1, lines.length)), label: pick("라벨").slice(0, 8), color } };
}
function done(raw: string, base: { keyword?: string; kind?: string }, fail: string): PremiumResult {
  const p = parse(raw.split("===표지===")[0]);
  if (!p) throw new Error(fail);
  return { ...finish(p, base), ...coverOf(raw, p.title) };
}

/** 검색어와 글쓴이가 고른 메모로 고급 글을 쓴다. */
export async function composePremium(o: { keyword: string; memo: string; kind?: string }): Promise<PremiumResult> {
  const memo = o.memo.trim();
  const raw = await ask(PREMIUM_MODEL, 16000, `검색어 "${o.keyword}"로 찾아오는 사람이 끝까지 읽고 저장해 둘 만한 네이버 블로그 글을 쓴다.
글 종류: ${kindOf(o.kind).label}(${kindOf(o.kind).hint})

${memo ? `글쓴이가 직접 겪은 일과 알고 있는 사실 메모:
"""
${memo.slice(0, PREMIUM_MEMO_MAX)}
"""

메모에 적힌 내용만 글쓴이의 경험과 사실로 쓴다. 메모에 ○○처럼 비어 있는 값은 채워 넣지 않고 그 자리에 【경험: 글쓴이에게 묻는 질문】을 둔다.` : `글쓴이의 메모는 없다. 1인칭 경험 문장은 한 문장도 쓰지 않고, 경험이 들어가면 좋은 자리에 【경험: 글쓴이에게 묻는 질문】을 넣는다(글 전체에 4~6곳).`}
분량: 본문은 공백을 빼고 2,500자 이상 3,500자 이하로 쓴다(표시 【…】는 글자 수에 넣지 않는다).
정확한 값을 모르는 가격·기간·수치는 쓰지 않고 "발행 전에 확인할 것"에 적는다.

${premiumFormat(o.kind, "- (발행 전에 글쓴이가 채우거나 확인할 것을 한 줄씩, 최대 8줄)")}`, SYSTEM);
  return done(raw, o, "AI가 글을 끝까지 쓰지 못했습니다. 잠시 뒤 다시 해 주세요.");
}

/** 글쓴이가 고쳐 달라고 한 말대로 글 전체를 다시 쓴다. 요청하지 않은 부분은 그대로 둔다. */
export async function revisePremium(o: { keyword: string; kind?: string; title: string; body: string; request: string }): Promise<PremiumResult> {
  const raw = await ask(PREMIUM_MODEL, 16000, `아래 블로그 글을 글쓴이의 요청대로 고쳐 쓴다.
검색어: ${o.keyword}
글 종류: ${kindOf(o.kind).label}

글쓴이의 요청:
"""
${o.request.slice(0, PREMIUM_REQUEST_MAX)}
"""

지금 글의 제목: ${o.title.slice(0, 100)}
지금 글의 본문:
"""
${o.body.slice(0, PREMIUM_BODY_MAX)}
"""

- 요청한 부분을 고치고, 요청하지 않은 부분의 사실·경험·표시(【경험: …】, 【AI 이미지: …】, 【캡처: …】)는 그대로 둔다. 글 전체를 처음부터 끝까지 다시 출력한다.
- 요청에 새 경험이나 사실이 적혀 있으면 글쓴이의 것으로 반영한다. 적혀 있지 않은 경험과 수치는 지어내지 않는다.
- 분량은 요청이 없으면 줄이지 않는다.

${premiumFormat(o.kind, "- (요청에 따라 무엇을 어떻게 바꿨는지 한 줄씩, 최대 8줄)")}`, SYSTEM);
  return done(raw, o, "AI가 수정본을 끝까지 쓰지 못했습니다. 잠시 뒤 다시 해 주세요.");
}
