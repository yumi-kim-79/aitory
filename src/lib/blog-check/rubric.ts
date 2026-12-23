// 블로그 진단 채점 기준. 배점·사전·등급은 이 파일에서만 바꾼다.
export const RUBRIC_VERSION = "2026-12-21 v2"; // v2: 글 종류별 기준(kinds.ts)
export const PASS_LINE = 90;
export const LINE_CHARS = 70;

export type AxisKey = "experience" | "expertise" | "readability" | "accuracy" | "title";

export const AXES: { key: AxisKey; label: string; max: number }[] = [
  { key: "experience", label: "경험", max: 30 },
  { key: "expertise", label: "전문성", max: 25 },
  { key: "readability", label: "읽기·흐름", max: 20 },
  { key: "accuracy", label: "정확성", max: 15 },
  { key: "title", label: "제목", max: 10 },
];

export interface RubricItem {
  id: string;
  axis: AxisKey;
  max: number;
  by: "rule" | "ai";
  label: string;
  /** 목표 검색어가 없을 때의 배점 (대표 답 7점을 나눠 더함) */
  noKw?: number;
}

export const ITEMS: RubricItem[] = [
  { id: "fpPerSec", axis: "experience", max: 10, by: "rule", label: "소제목마다 직접 겪은 1인칭 문장" },
  { id: "fpConcrete", axis: "experience", max: 10, by: "ai", label: "1인칭 문장이 구체적인 동작·확인·판단을 담음" },
  { id: "photos", axis: "experience", max: 5, by: "rule", label: "사진·캡처 수 (기준은 글 종류마다 다름)" },
  { id: "drafts", axis: "experience", max: 5, by: "rule", label: "경험 초안 표시 3~4곳(발행 전) / 모두 정리(발행 후)" },
  { id: "factsRule", axis: "expertise", max: 5, by: "rule", label: "소제목마다 확인할 수 있는 구체 사실" },
  { id: "factsAi", axis: "expertise", max: 5, by: "ai", label: "구체 사실이 정확하고 쓸모 있음", noKw: 7.7 },
  { id: "why", axis: "expertise", max: 5, by: "ai", label: "이유·원리를 설명하는 단락", noKw: 7.7 },
  { id: "terms", axis: "expertise", max: 3, by: "ai", label: "낯선 용어를 처음 나올 때 풀어 줌", noKw: 4.6 },
  { id: "answers", axis: "expertise", max: 7, by: "ai", label: "대표 답 항목이 모두 들어 있음", noKw: 0 },
  { id: "summary", axis: "readability", max: 4, by: "rule", label: "3줄 요약과 끝 정리" },
  { id: "structure", axis: "readability", max: 4, by: "rule", label: "문단 3줄 이내, 알맞은 소제목 수" },
  { id: "order", axis: "readability", max: 6, by: "rule", label: "소제목마다 순서 표현 2개 이상 (따라 하는 글만)" },
  { id: "flow", axis: "readability", max: 6, by: "ai", label: "목록·표 사용, 반복 없음, 자연스러운 연결" },
  { id: "sources", axis: "accuracy", max: 6, by: "ai", label: "출처 없는 수치 없음, 기준 날짜 있음" },
  { id: "noFake", axis: "accuracy", max: 6, by: "ai", label: "지어낸 경험으로 보이는 문장 없음" },
  { id: "hype", axis: "accuracy", max: 3, by: "rule", label: "과장 표현 없음" },
  { id: "tLen", axis: "title", max: 4, by: "rule", label: "제목 길이 (기준은 글 종류마다 다름)" },
  { id: "tChar", axis: "title", max: 3, by: "rule", label: "특수문자 없음" },
  { id: "tKw", axis: "title", max: 3, by: "rule", label: "검색어가 맨 앞에 그대로" },
];

export const FIRST_PERSON: [string, RegExp][] = [
  ["저는", /(^|[\s"'“‘(])저는/],
  ["제가", /(^|[\s"'“‘(])제가/],
  ["제 경우", /(^|[\s"'“‘(])제\s?경우/],
  ["저라면", /(^|[\s"'“‘(])저라면/],
  ["해 보니", /해\s?보니/],
  ["해 봤", /해\s?봤/],
  ["확인해 보니", /확인해\s?보니/],
  ["써 보니", /써\s?보니/],
  ["따라 해 보면", /따라\s?해\s?보면/],
  ["직접", /직접/],
];
export const ORDER_WORDS = ["먼저", "그다음", "그 다음", "이어서", "마지막으로", "여기까지 했으면", "다음으로"];
export const HYPE_WORDS = ["완벽", "무조건", "보장", "반드시", "혁신", "10배", "꿀팁", "이것만 알면"];
export const TITLE_SPECIAL = /[,?!.()"'“”‘’…|·\-:~\[\]]|\p{Extended_Pictographic}/gu;

export const GRADES: [number, string][] = [[90, "A"], [80, "B+"], [70, "B"], [60, "C+"], [0, "C"]];
export function gradeOf(total: number): string {
  return (GRADES.find(([min]) => total >= min) || GRADES[GRADES.length - 1])[1];
}

// 블로그 단위 지수 (블로그메이트와 같은 축·배점으로 계산해 비교할 수 있게 한다)
export const BLOG_A = {
  label: "최적화 지수",
  axes: [
    { key: "expertise", label: "운영 이력", max: 25 },
    { key: "trust", label: "신뢰성", max: 25 },
    { key: "reach", label: "반응·확산도", max: 35 },
    { key: "fresh", label: "최신성", max: 15 },
  ],
  fullYears: 3,
  fullPosts: 1095,
  // 전문성 25점 안에서 운영 기간과 게시물 수의 몫
  yearsMax: 15,
  postsMax: 10,
  neighborGoal: 5000,
  viewGoalPerDay: 1000,
  reactionGoalPerPost: 50,
};
export const BLOG_B = {
  label: "메이트 적합도",
  axes: [
    { key: "exp", label: "전문성·경험", max: 25 },
    { key: "topic", label: "주제 일관성", max: 20 },
    { key: "honest", label: "진정성·투명성", max: 20 },
    { key: "read", label: "가독성", max: 20 },
    { key: "active", label: "활동성·최신성", max: 15 },
  ],
  fullPhotos: 14,
  charsPerPhoto: 150,
  fullHeads: 3,
  infoScale: 0.8, // 우리 정보성 점수가 실측 두 곳에서 12~23점 높게 나와 낮춰 맞춘다
};
export const OVERALL_WEIGHT = { a: 0.7, b: 0.3 };
/** 최근 글 30편의 평균을 낼 때 글마다 주는 비중(최신순 0번부터). 예전 글보다 요즘 글이 지금 실력을 더 잘 보여 준다. */
export const recencyWeight = (i: number) => (i < 10 ? 3 : i < 20 ? 2 : 1);

// 블로그 단위 지수의 등급. 글 한 편 채점(90점 발행 기준)과는 눈금이 다르다.
export const BLOG_GRADES: [number, string][] = [[85, "A+"], [80, "A"], [75, "A-"], [70, "B+"], [65, "B"], [60, "B-"], [50, "C+"], [40, "C"], [0, "D"]];
export function blogGradeOf(score: number): string {
  return (BLOG_GRADES.find(([min]) => score >= min) || BLOG_GRADES[BLOG_GRADES.length - 1])[1];
}
/**
 * 최근 7일 인기글 조회수 합을 0~10단계로 바꾼다. 10배 늘 때마다 약 3단계 오른다.
 * 기준점: 조회수 합 770회 안팎이 5단계, 3,300회 안팎이 7단계.
 */
export function viewStage(views: number): number {
  if (!(views > 0)) return 0;
  return Math.max(0, Math.min(10, Math.round(3.1 * Math.log10(views) - 3.94)));
}
/**
 * 인기글 조회수를 읽지 못할 때 주간 방문자 수로 어림한다. 방문자가 많을수록 인기글 10건이 차지하는 몫이 줄어든다.
 * 2026-12-16 실측 두 곳에 맞춘 값: 주간 1,022명 → 767회, 주간 22,300명 → 8,822회.
 */
export function estimateTopViews(weeklyVisitors: number): number {
  if (!(weeklyVisitors > 0)) return 0;
  return Math.round(2.8 * Math.pow(weeklyVisitors, 0.81));
}

// 비용 추정에 쓰는 단가 (USD, 100만 토큰당). 실제 청구서와 다르면 여기만 고친다.
export const COST = { inputPerMTok: 0.1, outputPerMTok: 0.5, krwPerUsd: 1400 };

/**
 * 키워드 등급. 포화율(월 발행량 / 월 검색량)이 낮을수록, 검색량이 어느 정도 있을수록 좋다.
 * 기준 숫자는 우리가 정한 것이라 30편쯤 써 본 뒤 실제 유입과 견주어 고친다.
 */
export function keywordGrade(total: number | null, saturation: number | null): { grade: string; nature: string } {
  if (total == null || saturation == null) return { grade: "–", nature: "자료 부족" };
  if (total < 100) return { grade: "D", nature: "찾는 사람이 적음" };
  const g = saturation < 1 ? (total >= 1000 ? "S" : "A") : saturation < 3 ? "A" : saturation < 10 ? "B+" : saturation < 30 ? "B" : saturation < 60 ? "C" : "D";
  const nature = saturation < 3 ? "빈틈" : saturation < 30 ? "보통" : "경쟁 치열";
  return { grade: g, nature };
}
