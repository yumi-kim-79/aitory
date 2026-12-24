// 한 사람에게 지금 적용되는 요금제를 정한다(서버 전용).
// 순서: 관리자 → 공개 기간(유료 결제를 열기 전) → 결제한 요금제 → 베타 혜택 → 14일 체험 → 무료.
// 유료 결제는 환경변수 BLOGCHECK_PAID=1 로 연다. 그 전에는 모두에게 전 기능이 열려 있다.
import { adminDb } from "@/lib/firebase-admin";
import { Plan, PlanState, TRIAL_DAYS } from "./plans";
import { BETA_PLAN, betaUntilOf } from "./beta";

export const PLAN_COL = "blogcheck_plans";
const DAY = 86400000;
const KST = 9 * 3600000;
const kstDay = (t: number) => new Date(t + KST).toISOString().slice(0, 10);
export const planDocId = (email: string) => email.trim().toLowerCase().replace(/\//g, "_");
export const paidMode = () => process.env.BLOGCHECK_PAID === "1";

/** blogcheck_plans 문서. 문서 이름은 이메일. plan·until은 결제(또는 관리자 부여), trialStart는 체험 시작 시각. */
export interface PlanDoc { email: string; plan?: Plan; until?: string; trialStart?: string; memo?: string; grantedBy?: string; updatedAt?: string }

export async function resolvePlan(email: string, admin: boolean, now = Date.now()): Promise<PlanState> {
  const paid = paidMode();
  if (admin) return { plan: "pro", source: "admin", paidMode: paid };
  const today = kstDay(now);
  const id = planDocId(email);
  if (!paid) {
    // 공개 기간에도 베타 테스터인지는 본다(고급 글 만들기 건수가 다르다)
    let beta = false;
    try { const b = await adminDb.collection("blogcheck_beta").doc(id).get(); beta = b.exists && betaUntilOf(b.data() as { until?: string; addedAt?: string }) >= today; } catch { /* 못 읽으면 테스터가 아닌 것으로 둔다 */ }
    return { plan: "pro", source: "open", paidMode: false, ...(beta ? { beta: true } : {}) };
  }
  let doc: PlanDoc | undefined, betaUntil = "";
  try {
    const [p, b] = await Promise.all([adminDb.collection(PLAN_COL).doc(id).get(), adminDb.collection("blogcheck_beta").doc(id).get()]);
    doc = p.data() as PlanDoc | undefined;
    betaUntil = b.exists ? betaUntilOf(b.data() as { until?: string; addedAt?: string }) : "";
  } catch (e) {
    // 요금제를 읽지 못하면 막지 않고 무료로 둔다
    console.error("[blog-check] 요금제 확인 실패:", e instanceof Error ? e.message : e);
    return { plan: "free", source: "free", paidMode: true };
  }
  if (doc?.plan && doc.plan !== "free" && doc.until && doc.until >= today) return { plan: doc.plan, source: "paid", paidMode: true, until: doc.until, ...(betaUntil && betaUntil >= today ? { beta: true } : {}) };
  // 베타 테스터에게 약속한 유료 기능 이용권(기간 규칙은 beta.ts)
  if (betaUntil && betaUntil >= today) return { plan: BETA_PLAN, source: "beta", paidMode: true, until: betaUntil, beta: true };
  let start = doc?.trialStart ? Date.parse(doc.trialStart) : NaN;
  if (!isFinite(start)) {
    // 유료 결제를 연 뒤 처음 들어온 날부터 체험을 센다(그 전에 가입한 사람도 같다)
    start = now;
    try { await adminDb.collection(PLAN_COL).doc(id).set({ email: email.toLowerCase(), trialStart: new Date(now).toISOString() }, { merge: true }); } catch { /* 다음 접속 때 다시 적는다 */ }
  }
  const end = start + TRIAL_DAYS * DAY;
  if (now < end) return { plan: "pro", source: "trial", paidMode: true, trialEnd: kstDay(end), daysLeft: Math.max(1, Math.ceil((end - now) / DAY)) };
  return { plan: "free", source: "free", paidMode: true, trialUsed: true };
}
