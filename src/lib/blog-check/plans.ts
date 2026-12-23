// 포스트핏 요금제 정의. 가격·한도·기능 구분은 이 파일에서만 바꾼다. 화면(요금제 표)과 서버(한도 확인)가 함께 읽는다.
// 원칙: 네이버 검색·데이터랩 API 결과로 만드는 기능은 요금제와 상관없이 무료이고 한도도 같다(API 이용약관).
//       돈을 받는 것은 AI가 채점하고 고쳐 쓰는 기능, 우리가 쌓은 기록의 보관 기간, 내려받기다.

import { BETA_PREMIUM_PER_MONTH } from "./beta";

export type Plan = "free" | "plus" | "pro" | "ultra";
export const PLAN_ORDER: Plan[] = ["free", "plus", "pro", "ultra"];
export const planAtLeast = (have: Plan, need: Plan) => PLAN_ORDER.indexOf(have) >= PLAN_ORDER.indexOf(need);

/** 가입 뒤 유료 기능을 모두 열어 주는 체험 기간(일). 카드 등록 없이 시작하고, 끝나면 결제 없이 무료 요금제가 된다. */
export const TRIAL_DAYS = 14;

export const PLANS: Record<Plan, { name: string; price: number; tagline: string }> = {
  free: { name: "무료", price: 0, tagline: "분석과 추천은 기간 제한 없이 무료" },
  plus: { name: "플러스", price: 9900, tagline: "AI 채점을 넉넉하게, 고친 완성본까지" },
  pro: { name: "프로", price: 19900, tagline: "AI 초안 쓰기와 AI 이미지, 전체 기록" },
  ultra: { name: "울트라", price: 39900, tagline: "더 좋은 AI가 쓰는 고급 글과 주제 맞춤 표지" },
};

// 울트라의 "고급 글 만들기" 한 건에 들어 있는 것(한 건 = 메모 예시 → 글 → 글 수정 → 표지).
/** 글 한 건을 고쳐 달라고 할 수 있는 횟수 */
export const PREMIUM_REVISES = 2;
/** 표지 배경을 만들 수 있는 횟수(처음 1장 + 다시 만들기 2번). 제목 글자·색·배치는 횟수와 상관없이 바꾼다. */
export const PREMIUM_COVERS = 3;
/** 글 한 건마다 메모 예시를 받을 수 있는 횟수. 한 달에 (월 한도 × 이 값)번까지. */
export const PREMIUM_MEMO_PER = 2;
// 가격 근거(2026-12-22 확인한 단가, 1달러 1,450원으로 계산):
//   글·수정은 Claude Opus 5.6(입력 100만 토큰 $4, 출력 $20), 메모 예시는 Claude Sonnet 5.6($2 / $10), 표지는 gemini-3.1-flash-image 1K 한 장 $0.067.
//   실제로 재 본 값(2026-12-22, 한 번): 메모 예시 16원, 글 186원, 수정 한 번 209원, 표지 한 장 97원.
//   한 건을 끝까지 쓰면(메모 예시 2번, 글 1번, 수정 2번, 표지 3장) 930원쯤. 여유를 두어 1,060원으로 잡는다. 출력 한도까지 차는 가장 나쁜 경우는 1,900원쯤.
//   울트라의 다른 한도(이미지 50장, 채점, 완성본, 초안)를 다 쓰면 7,640원쯤.
//   39,900원에서 부가세 10%와 결제 수수료 3.5%를 빼면 34,876원. 마진 40%를 지키려면 원가가 20,926원 이하여야 한다.
//   월 12건을 다 써도 12 × 1,060 + 7,640 = 20,360원(마진 41.6%), 가장 나쁜 경우에도 30,440원으로 손해는 나지 않는다.
//   가격이나 모델을 바꾸면 이 계산부터 다시 한다.

export type QuotaKind = "blog" | "ai" | "keyword" | "trend" | "missing" | "rewrite" | "compose" | "image" | "premium";
export interface QuotaRule { label: string; period: "day" | "month"; limits: Record<Plan, number>; /** 네이버 API 기반: 요금제와 상관없이 같은 한도 */ api?: boolean }

export const QUOTA: Record<QuotaKind, QuotaRule> = {
  blog: { label: "블로그 분석", period: "day", limits: { free: 3, plus: 30, pro: 100, ultra: 100 } },
  ai: { label: "AI 정밀 채점", period: "day", limits: { free: 2, plus: 10, pro: 15, ultra: 20 } },
  rewrite: { label: "AI 수정 완성본", period: "month", limits: { free: 0, plus: 30, pro: 60, ultra: 80 } },
  compose: { label: "AI 초안 쓰기", period: "month", limits: { free: 0, plus: 0, pro: 30, ultra: 50 } },
  image: { label: "AI 이미지 만들기", period: "month", limits: { free: 0, plus: 0, pro: 25, ultra: 50 } },
  premium: { label: "고급 글 만들기", period: "month", limits: { free: 0, plus: 0, pro: 0, ultra: 12 } },
  keyword: { label: "키워드 조회", period: "day", limits: { free: 30, plus: 30, pro: 30, ultra: 30 }, api: true },
  trend: { label: "트렌드 조회", period: "day", limits: { free: 60, plus: 60, pro: 60, ultra: 60 }, api: true },
  missing: { label: "글 누락·노출 확인", period: "day", limits: { free: 5, plus: 5, pro: 5, ultra: 5 }, api: true },
};
export const QUOTA_KINDS = Object.keys(QUOTA) as QuotaKind[];

/** 유료 결제를 열기 전(베타·무료 공개 기간)에 모두에게 주는 한도. 기능은 전부 열려 있다. */
export const OPEN_LIMITS: Record<QuotaKind, number> = { blog: 30, ai: 20, rewrite: 30, compose: 10, image: 10, premium: 1, keyword: 30, trend: 60, missing: 5 };

/** 일별 기록(인용수·방문자·점수 추이)을 며칠 치까지 보여 주는지. null은 전체. */
export const HISTORY_DAYS: Record<Plan, number | null> = { free: 30, plus: 365, pro: null, ultra: null };
/** 손볼 예전 글 목록을 몇 편까지 보여 주는지. null은 전체. */
export const OLD_POSTS: Record<Plan, number | null> = { free: 3, plus: null, pro: null, ultra: null };
/** 기록을 CSV로 내려받을 수 있는 요금제 */
export const CSV_PLAN: Plan = "pro";

export const lowestPlanFor = (kind: QuotaKind): Plan => PLAN_ORDER.find((p) => QUOTA[kind].limits[p] > 0) || "pro";
/** 지금 요금제보다 이 한도가 더 큰 요금제가 있는지(한도를 넘었을 때 올리라고 안내할지) */
export const hasBiggerLimit = (kind: QuotaKind, plan: Plan) => PLAN_ORDER.some((p) => QUOTA[kind].limits[p] > QUOTA[kind].limits[plan]);
/** 한도를 세는 단위. 이미지는 "장", 월 한도는 "건", 하루 한도는 "회". */
export const unitOf = (k: QuotaKind) => (k === "image" ? "장" : QUOTA[k].period === "day" ? "회" : "건");
const per = (k: QuotaKind, p: Plan) => { const n = QUOTA[k].limits[p]; return n ? `${QUOTA[k].period === "day" ? "하루" : "월"} ${n}${unitOf(k)}` : "–"; };
const days = (n: number | null) => (n == null ? "전체 기간" : n >= 365 ? "최근 1년" : `최근 ${n}일`);

export interface FeatureRow { label: string; free: string; plus: string; pro: string; ultra: string; note?: string }
export interface FeatureGroup { title: string; desc?: string; rows: FeatureRow[] }
const same = (label: string, v: string, note?: string): FeatureRow => ({ label, free: v, plus: v, pro: v, ultra: v, note });
const quota = (k: QuotaKind, note?: string): FeatureRow => ({ label: QUOTA[k].label, free: per(k, "free"), plus: per(k, "plus"), pro: per(k, "pro"), ultra: per(k, "ultra"), note });

/** 요금제 화면의 기능 비교표. 한도 숫자는 위 정의에서 그대로 만든다. */
export const FEATURE_GROUPS: FeatureGroup[] = [
  {
    title: "AI가 채점하고 고쳐 주는 기능", desc: "요금제에 따라 달라지는 부분입니다.",
    rows: [
      quota("ai", "문장마다 깎인 이유와 고친 예시, 제목 대안"),
      quota("rewrite", "진단 결과를 반영해 글 전체를 다시 써서 내려받기"),
      quota("compose", "추천 검색어만으로, 또는 내 경험 메모를 더해 초안 만들기"),
      quota("image", "초안·완성본의 이미지 자리에 넣을 정사각형 이미지를 AI로 만들기"),
      quota("premium", `추천 검색어에 맞는 메모 예시를 고르면 더 좋은 AI가 긴 글을 쓰고, 주제에 맞는 표지까지. 글 수정 ${PREMIUM_REVISES}번, 표지 다시 만들기 ${PREMIUM_COVERS - 1}번 포함`),
    ],
  },
  {
    title: "블로그·글 진단",
    rows: [
      quota("blog"),
      same("글 진단 규칙 점수 (붙여넣기·글 주소)", "무제한"),
      same("고칠 곳 목록과 소제목별 신호", "포함"),
    ],
  },
  {
    title: "기록과 관리",
    rows: [
      { label: "일별 기록·추이 차트 (인용수, 방문자, 점수)", free: days(HISTORY_DAYS.free), plus: days(HISTORY_DAYS.plus), pro: days(HISTORY_DAYS.pro), ultra: days(HISTORY_DAYS.ultra) },
      { label: "손볼 예전 글 목록", free: `상위 ${OLD_POSTS.free}편`, plus: "전체", pro: "전체", ultra: "전체" },
      { label: "기록 CSV 내려받기", free: "–", plus: "–", pro: "포함", ultra: "포함" },
      same("발행 캘린더·연속 기록", "포함"),
      same("주간 리포트 메일", "포함"),
      same("결과 공유 카드·가이드", "포함"),
    ],
  },
  {
    title: "메이트 준비",
    rows: [
      same("메이트 명단·메이트 상태 (배지, 인용수)", "무제한"),
      same("메이트 준비도 점수 (같은 주제 메이트 대비)", "포함"),
      same("인용 추적 기록", "포함"),
    ],
  },
  {
    title: "검색 자료 기반 기능", desc: "네이버 검색 자료로 만드는 기능은 모든 요금제에서 무료이고 한도도 같습니다.",
    rows: [
      quota("keyword"), quota("trend"), quota("missing"),
      same("글감 추천·경쟁이 적은 검색어", "포함"),
      same("제목 비교·경쟁 글 비교", "포함"),
      same("발행 후 노출 확인과 검색 순위 추적", "글 10편"),
    ],
  },
];

export type PlanSource = "admin" | "open" | "paid" | "beta" | "trial" | "free";
/** 지금 이 사람에게 적용되는 요금제와 그 이유. 화면에 그대로 내려 준다. */
export interface PlanState {
  plan: Plan; source: PlanSource;
  /** 유료 결제를 연 뒤인지. false면 공개 기간이라 모두에게 전 기능이 열려 있다. */
  paidMode: boolean;
  /** 유료·베타 혜택이 끝나는 날(YYYY-MM-DD) */
  until?: string;
  /** 체험이 끝나는 날과 남은 날 수 */
  trialEnd?: string; daysLeft?: number;
  /** 체험을 이미 다 썼는지 */
  trialUsed?: boolean;
  /** 베타 테스터 이용권이 살아 있는지(공개 기간·유료 요금제 중에도). 고급 글 만들기 건수를 따로 준다. */
  beta?: boolean;
}
export const limitOf = (s: Pick<PlanState, "plan" | "source" | "beta">, kind: QuotaKind): number => {
  const base = s.source === "open" ? OPEN_LIMITS[kind] : QUOTA[kind].limits[s.plan];
  // 베타 테스터는 요금제와 상관없이 고급 글 만들기를 정해 둔 건수만큼 쓴다
  return kind === "premium" && (s.beta || s.source === "beta") ? Math.max(base, BETA_PREMIUM_PER_MONTH) : base;
};
export const historyDaysOf = (s: Pick<PlanState, "plan" | "source">) => (s.source === "open" || s.source === "admin" ? null : HISTORY_DAYS[s.plan]);
export const oldPostsOf = (s: Pick<PlanState, "plan" | "source">) => (s.source === "open" || s.source === "admin" ? null : OLD_POSTS[s.plan]);
export const planLabel = (s: Pick<PlanState, "plan" | "source" | "daysLeft">) =>
  s.source === "admin" ? "관리자" : s.source === "open" ? "공개 기간 · 전 기능 무료" : s.source === "trial" ? `프로 체험 ${s.daysLeft ?? 0}일 남음` : s.source === "beta" ? `베타 테스터 · ${PLANS[s.plan].name}` : PLANS[s.plan].name;
