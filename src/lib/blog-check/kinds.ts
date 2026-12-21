// 글 종류별 채점 기준. 글 종류마다 제목 길이, 사진 수, 소제목 수, 순서 표현을 보는지가 다르다.
// IT 글 네 종류(사용법, 사고·소식, AI·비교, 개발 사례)는 처음 기준 그대로다.
// 나머지 종류의 숫자는 처음 정한 값이라, 같은 주제 메이트 글의 실제 수치가 모이면 고친다.
import { mateTopicOf } from "./mate-topics";

export interface KindProfile {
  label: string;
  /** 고르는 칸에서 묶어 보여 줄 이름 */
  group: string;
  /** 어떤 글에 고르는지 한 줄 */
  hint: string;
  /** 제목 글자 수(공백 포함): 만점 기준, 절반 점수 기준 */
  title: [number, number];
  /** 사진 수: 5점, 4점, 2점 기준 */
  photos: [number, number, number];
  /** 읽기 좋은 소제목 수 범위 */
  heads: [number, number];
  /** 소제목마다 있어야 하는 직접 겪은 문장 수 */
  fpMin: number;
  /** 순서 표현(먼저, 그다음…)을 채점하는지. 따라 하는 글에만 본다. */
  order: boolean;
  /** 발행 전 "경험 초안 표시" 개수를 채점하는지. 표시를 쓰는 작업 방식에만 본다. */
  drafts: boolean;
  /** 구체 사실로 보는 것 */
  facts: string;
  /** 구체 사실의 예 */
  factsEx: string;
  /** 경험 문장이 부족할 때 묻는 질문 */
  fpAsk: string;
  /** AI 채점의 "이유 설명" 항목이 보는 것 */
  why: string;
}

const IT: Omit<KindProfile, "label" | "hint"> = {
  group: "IT·테크", title: [20, 25], photos: [8, 6, 3], heads: [4, 6], fpMin: 2, order: true, drafts: true,
  facts: "숫자, 날짜, 버전, 메뉴 경로", factsEx: "\"설정 > 계정 > 기기 관리\", \"2026년 12월 기준\", \"월 5만 회\"",
  fpAsk: "이 단계를 실제로 했을 때 어떤 화면을 봤고, 무엇을 눌러 무엇을 확인했나요? 겪은 그대로 한두 문장 넣어 보세요.",
  why: "\"왜 이렇게 되나\" 원리를 설명하는 단락이 있는가",
};
const GEN = { title: [28, 35] as [number, number], heads: [3, 7] as [number, number], drafts: false };

export const KINDS: KindProfile[] = [
  { ...IT, label: "사용법", hint: "앱·기기·서비스를 따라 하는 글" },
  { ...IT, label: "사고·소식", hint: "해킹, 장애, 새 소식을 정리하는 글" },
  { ...IT, label: "AI·비교", hint: "AI 도구나 제품을 견주는 글" },
  { ...IT, label: "개발 사례", hint: "직접 만든 과정을 적는 글" },
  {
    ...GEN, label: "방문 후기", group: "후기", hint: "맛집, 카페, 여행지, 숙소, 전시를 다녀온 글",
    photos: [12, 8, 4], fpMin: 2, order: false,
    facts: "가격, 위치, 영업시간, 방문 날짜", factsEx: "\"평일 11시 30분 도착, 대기 20분\", \"2인 38,000원\", \"주차 2시간 무료\"",
    fpAsk: "이 대목에서 실제로 무엇을 보고 먹고 겪었나요? 기다린 시간, 맛, 자리, 아쉬웠던 점을 겪은 그대로 한두 문장 넣어 보세요.",
    why: "왜 추천하는지 또는 아쉬운지, 누구에게 맞는지 이유를 설명하는가",
  },
  {
    ...GEN, label: "제품 후기", group: "후기", hint: "써 본 물건, 화장품, 옷, 가전, 육아용품을 적는 글",
    photos: [10, 6, 3], fpMin: 2, order: false,
    facts: "가격, 제품 이름, 크기·용량, 쓴 기간", factsEx: "\"3주 동안 매일 사용\", \"50ml 28,000원\", \"가로 32cm\"",
    fpAsk: "이 제품을 얼마 동안 어떻게 썼고, 쓰기 전과 무엇이 달라졌나요? 좋았던 점과 불편했던 점을 겪은 그대로 넣어 보세요.",
    why: "왜 이 제품을 골랐는지, 다른 선택지와 견줘 누구에게 맞는지 설명하는가",
  },
  {
    ...GEN, label: "레시피·만들기", group: "따라 하기", hint: "요리, 베이킹, 만들기, 인테리어처럼 따라 하는 글",
    photos: [10, 6, 3], fpMin: 1, order: true,
    facts: "분량, 시간, 온도, 재료 이름", factsEx: "\"간장 2큰술\", \"중불에서 7분\", \"180도 오븐 15분\"",
    fpAsk: "이 단계를 직접 해 보니 어땠나요? 실패했던 점이나 바꿔 본 방법을 한 문장 넣어 보세요.",
    why: "왜 이 순서와 분량으로 하는지, 실패하지 않는 요령을 설명하는가",
  },
  {
    ...GEN, label: "정보 정리", group: "정보", hint: "제도, 건강, 경제, 교육, 소식을 정리해 알려 주는 글",
    photos: [5, 3, 1], fpMin: 1, order: false,
    facts: "숫자, 날짜, 기준, 출처", factsEx: "\"2026년 1월 1일부터\", \"월 소득 250만 원 이하\", \"보건복지부 발표\"",
    fpAsk: "이 내용을 직접 확인하거나 신청해 본 적이 있나요? 어디서 확인했고 무엇이 헷갈렸는지 한 문장 넣어 보세요.",
    why: "왜 그런지, 읽는 사람에게 어떤 영향이 있는지 설명하는가",
  },
  {
    ...GEN, label: "감상·리뷰", group: "후기", hint: "책, 영화, 드라마, 공연, 음악, 게임을 보고 쓴 글",
    photos: [5, 3, 1], fpMin: 2, order: false,
    facts: "작품 이름, 만든 사람, 날짜, 장면·구절", factsEx: "\"2026년 11월 개봉\", \"312쪽\", \"3막 마지막 장면\"",
    fpAsk: "이 대목에서 무엇을 느꼈고 어떤 장면이나 구절이 남았나요? 본인의 감상을 한두 문장 넣어 보세요.",
    why: "왜 좋았는지 또는 아쉬웠는지, 누구에게 권하는지 이유를 설명하는가",
  },
  {
    ...GEN, label: "일상·기록", group: "기록", hint: "육아, 반려동물, 운동, 취미를 꾸준히 적는 글",
    photos: [10, 6, 3], fpMin: 2, order: false,
    facts: "날짜, 기간, 횟수, 비용", factsEx: "\"생후 14개월\", \"주 3회 40분\", \"한 달 12만 원\"",
    fpAsk: "이때 실제로 무슨 일이 있었고 무엇을 해 봤나요? 겪은 그대로 한두 문장 넣어 보세요.",
    why: "왜 그렇게 했는지, 해 보니 무엇이 달라졌는지 설명하는가",
  },
];
export const DEFAULT_KIND = "사용법";
export const KIND_GROUPS: string[] = [...new Set(KINDS.map((k) => k.group))];

/** 글 종류 이름으로 기준을 찾는다. 모르는 이름이면 처음 기준(사용법)을 쓴다. */
export const kindOf = (label?: string | null): KindProfile => KINDS.find((k) => k.label === label) || KINDS[0];

// 메이트 주제마다 가장 흔한 글 종류. 블로그 분석이 글을 자동으로 채점할 때 쓴다.
const TOPIC_KIND: Record<string, string> = {
  "IT/테크": "사용법",
  "국내여행": "방문 후기", "해외여행": "방문 후기", "푸드": "방문 후기", "공연/전시": "방문 후기",
  "패션": "제품 후기", "뷰티": "제품 후기", "리빙": "제품 후기", "자동차": "제품 후기",
  "레시피": "레시피·만들기",
  "건강": "정보 정리", "교육": "정보 정리", "경제": "정보 정리", "사회": "정보 정리",
  "영화": "감상·리뷰", "방송": "감상·리뷰", "애니메이션": "감상·리뷰", "음악": "감상·리뷰", "책": "감상·리뷰", "예술": "감상·리뷰", "게임": "감상·리뷰",
  "반려동물": "일상·기록", "육아": "일상·기록", "스포츠": "일상·기록", "취미": "일상·기록",
};
/** 메이트 주제나 네이버 블로그 주제 이름으로 글 종류를 고른다. 주제를 모르면 "정보 정리". */
export function kindForTopic(...topics: (string | null | undefined)[]): string {
  for (const t of topics) {
    if (!t) continue;
    const k = TOPIC_KIND[t] || TOPIC_KIND[mateTopicOf(t) || ""];
    if (k) return k;
  }
  return "정보 정리";
}
