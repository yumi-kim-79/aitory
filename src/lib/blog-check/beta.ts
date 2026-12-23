// 베타 테스터 모집의 날짜·인원·혜택. 모집 안내 문구와 서버의 마감·혜택 계산이 함께 읽는다. 바꿀 때는 이 파일만 고친다.
import type { Plan } from "./plans";

/** 모집 인원(선착순). 명단(blogcheck_beta)이 이 수에 닿으면 모집이 마감된다. */
export const BETA_CAP = 50;
/** 신청 받는 기간(한국 날짜, 끝 날 포함) */
export const BETA_APPLY_FROM = "2026-12-25";
export const BETA_APPLY_TO = "2027-01-31";
/** 테스트 기간 */
export const BETA_TEST_FROM = "2027-01-02";
export const BETA_TEST_TO = "2027-01-31";
/** 정식 오픈(결제가 열리는 날) */
export const LAUNCH_DAY = "2027-02-01";
/** 테스터에게 주는 이용권: 이 요금제의 기능을 이 개월 수만큼 */
export const BETA_PLAN: Plan = "pro";
export const BENEFIT_MONTHS = 3;
/** 테스터에게만 따로 열어 주는 울트라의 "고급 글 만들기" 월 건수(테스트 기간과 이용권 기간 동안). 0이면 주지 않는다. 한 건 원가는 1,000원쯤. */
export const BETA_PREMIUM_PER_MONTH = 3;
/** true: 정식 오픈일부터 센다(그 전에는 누구나 무료라서). false: 명단에 넣은 날부터 센다. */
export const BENEFIT_FROM_LAUNCH = true;

const KST = 9 * 3600000;
export const kstDay = (t = Date.now()) => new Date(t + KST).toISOString().slice(0, 10);
/** "2027-02-01" → "2월 1일" */
export const mdLabel = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;

/** 이용권이 끝나는 날(그날까지 쓸 수 있다). addedAt은 명단에 넣은 시각. */
export function benefitUntil(addedAt?: string, now = Date.now()): string {
  const t = addedAt ? Date.parse(addedAt) : NaN;
  const added = kstDay(isFinite(t) ? t : now);
  const from = BENEFIT_FROM_LAUNCH && added < LAUNCH_DAY ? LAUNCH_DAY : added;
  const d = new Date(`${from}T00:00:00Z`);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + BENEFIT_MONTHS, d.getUTCDate()) - 86400000).toISOString().slice(0, 10);
}
/** 명단 문서에 적힌 종료일과 규칙으로 계산한 종료일 가운데 늦은 쪽 */
export function betaUntilOf(doc: { until?: string; addedAt?: string } | undefined): string {
  if (!doc) return "";
  const a = String(doc.until || ""), b = benefitUntil(doc.addedAt);
  return a > b ? a : b;
}

export type BetaPhase = "before" | "open" | "full" | "ended";
/** 공개 안내에 쓰는 모집 상태. count는 지금 명단 인원. */
export interface BetaStatus { cap: number; count: number; left: number; phase: BetaPhase; /** 명단과 상관없이 가입한 누구나 쓸 수 있는 설정인지 */ openToAll: boolean; launched: boolean }
export function betaStatusOf(count: number, openToAll: boolean, now = Date.now()): BetaStatus {
  const today = kstDay(now), left = Math.max(0, BETA_CAP - count);
  const phase: BetaPhase = left <= 0 ? "full" : today > BETA_APPLY_TO ? "ended" : today < BETA_APPLY_FROM ? "before" : "open";
  return { cap: BETA_CAP, count: Math.min(count, BETA_CAP), left, phase, openToAll, launched: today >= LAUNCH_DAY };
}
