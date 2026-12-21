import type { DraftInput, RuleResult } from "./rules";
import { kindOf } from "./kinds";

export interface AiResult {
  scores: Record<string, number>;
  findings: { axis: string; reason: string; quote?: string; fix?: string; ask?: string }[];
  titleAlternatives: string[];
  missingAnswerItems: string[];
  experienceQuestions: string[];
}

export const SCORING_SYSTEM = `너는 네이버 블로그 글 품질 채점자다. 주어진 기준의 "AI 판정" 항목만 0~10 정수로 채점하고, 본문 문장을 인용해 개선점을 낸다.
규칙:
- quote는 반드시 본문에 실제로 있는 문장을 그대로 복사한다. 지어내지 않는다.
- fix(고친 문장 예시)에 글쓴이가 겪지 않은 경험을 지어 넣지 않는다. 경험이 부족하다는 지적은 fix 대신 ask에 "어떤 경험을 넣으면 좋은지" 질문으로 쓴다.
- 같은 글은 언제 채점해도 같은 점수가 나오도록 일관되게 판단한다.
- 점수 기준: 10은 글 전체에서 빠짐없이 충족, 8은 대부분 충족하고 한두 곳만 부족, 6은 절반 넘게 충족, 4는 일부에서만 충족, 2는 거의 없음, 0은 전혀 없음. 본문에서 근거를 찾지 못했을 때만 낮게 주고, 막연한 인상으로 깎지 않는다.
- 깎은 항목은 반드시 findings에 그 이유와 본문 문장을 적는다. 이유를 댈 수 없으면 깎지 않는다.
- 모든 문장은 한국어로 쓴다. JSON 하나만 출력한다.`;

export function buildScoringPrompt(input: DraftInput, rule: RuleResult, answerItems: string[] | null, today: string): string {
  const kw = (input.keyword || "").trim();
  const m = rule.metrics;
  const K = kindOf(input.kind);
  return `AI 판정 항목(각 0~10):
fpConcrete: 1인칭 문장이 구체적인 동작·확인·판단을 담고 있는가 (단순히 "제가"만 붙인 문장은 낮게)
factsAi: 소제목마다 ${K.facts} 같은 구체 사실이 정확하고 독자에게 쓸모 있는가
why: ${K.why}
terms: 낯선 용어를 처음 나올 때 풀어 주는가
${kw ? `answers: 검색어 "${kw}"로 검색하는 사람이 기대하는 대표 답 항목이 모두 들어 있는가` : ""}
flow: ${K.order ? "번호 목록·표를 쓰고, " : "필요한 곳에 목록·표를 쓰고, "}같은 말 반복이 없고, 소제목이 자연스럽게 이어지는가
sources: 출처 없는 수치가 없고 기준 날짜가 있는가
noFake: 표시 없이 지어낸 경험으로 보이는 문장이 없는가 (없을수록 높게)

규칙 검사 결과(참고): 소제목 ${m.heads}개, 1인칭 문장 ${m.fpTotal}개, 순서 표현 ${m.ordTotal}개, 구체 사실 ${m.facts}개, 사진 ${m.imgN}장, 3줄 넘는 문단 ${m.longParas}개, 과장 표현 ${m.hype}개.
글 종류: ${K.label}(${K.hint}). 이 글 종류에 맞는 눈높이로 채점한다. 진단 단계: ${input.stage === "post" ? "발행 후" : "발행 전"}. 오늘: ${today}.
${kw
  ? answerItems?.length
    ? `목표 검색어: ${kw}\n이 검색어의 상위 글이 다루는 대표 답 항목:\n${answerItems.map((x) => `- ${x}`).join("\n")}\n본문에 빠진 항목을 missingAnswerItems에 적는다.`
    : `목표 검색어: ${kw}\n네가 아는 범위에서 이 검색어의 대표 답이 다루는 항목을 정한 뒤, 본문에 빠진 항목을 missingAnswerItems에 적는다.`
  : "목표 검색어 없음: answers는 채점하지 않고 missingAnswerItems는 빈 배열."}
titleAlternatives: 제목 대안 3개. 공백 포함 ${K.title[0]}자 이내, 특수문자 없음${kw ? `, "${kw}"로 시작` : ""}.

제목: ${input.title}
본문:
"""
${rule.cleanText.slice(0, 16000)}
"""

출력 형식:
{"scores":{"fpConcrete":0,"factsAi":0,"why":0,"terms":0${kw ? ',"answers":0' : ""},"flow":0,"sources":0,"noFake":0},
"findings":[{"axis":"experience|expertise|readability|accuracy|title","reason":"깎인 이유 한 문장","quote":"본문 문장 그대로","fix":"고친 문장 예시","ask":"경험 질문(필요할 때만)"}],
"titleAlternatives":["","",""],"missingAnswerItems":[],"experienceQuestions":["글쓴이에게 물어볼 경험 질문 2~4개"]}
findings는 점수에 영향이 큰 순서로 최대 8개.`;
}

export function buildAnswerItemsPrompt(keyword: string, tops: { title: string; description: string }[]): string {
  return `네이버에서 "${keyword}"를 검색했을 때 블로그 상위 글의 제목과 요약이다.
${tops.map((t, i) => `${i + 1}. ${t.title} — ${t.description}`).join("\n")}

이 검색어의 대표 답이 공통으로 다루는 항목을 5~8개의 짧은 명사구로 뽑아 JSON 배열 하나만 출력한다. 예: ["설정 경로","안 될 때 원인"]`;
}

export function parseJsonLoose<T>(text: string, open: "{" | "["): T | null {
  const close = open === "{" ? "}" : "]";
  const s = text.indexOf(open), e = text.lastIndexOf(close);
  if (s < 0 || e <= s) return null;
  try { return JSON.parse(text.slice(s, e + 1)) as T; } catch { return null; }
}
// 가장 저렴한 모델을 기본으로 쓴다 (2026-12 기준 입력 100만 토큰당 $0.10, 출력 $0.50). 바꾸면 rubric.ts의 COST 단가도 함께 고친다.
export const SCORING_MODEL = "claude-haiku-5-5";
