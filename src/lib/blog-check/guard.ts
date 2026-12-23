import { verifyToken } from "@/lib/middleware";
import { getUserDoc } from "@/lib/auth";
import { adminDb } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import { resolvePlan } from "./plan";
import { betaUntilOf } from "./beta";
import { limitOf, lowestPlanFor, Plan, planAtLeast, PLANS, PlanState, QUOTA, QUOTA_KINDS, QuotaKind, unitOf, hasBiggerLimit } from "./plans";

/**
 * 블로그 진단을 쓸 수 있는 사람과 그 사람의 자료 범위.
 * sid는 자료에 찍는 주인 표시다. 관리자는 모두 "admin"을 써서 공개 전에 쌓은 자료를 그대로 본다.
 */
export interface Access { userId: string; email: string; admin: boolean; sid: string; plan: PlanState }

const betaId = (email: string) => email.trim().toLowerCase().replace(/\//g, "_");

async function load(request: Request): Promise<{ userId: string; email: string; admin: boolean } | Response> {
  const decoded = await verifyToken(request);
  if (!decoded) return Response.json({ error: "로그인이 필요합니다." }, { status: 401 });
  const userDoc = await getUserDoc(decoded.userId);
  if (!userDoc) return Response.json({ error: "회원 정보를 찾지 못했습니다. 다시 로그인해 주세요." }, { status: 403 });
  return { userId: decoded.userId, email: (userDoc.email || decoded.email || "").toLowerCase(), admin: userDoc.role === "admin" };
}

/** 관리자만 쓰는 기능(명단 수집, 사용량, 베타 사용자 관리)의 첫 줄에서 부른다. */
export async function requireAdmin(request: Request): Promise<Access | Response> {
  const u = await load(request);
  if (u instanceof Response) return u;
  if (!u.admin) return Response.json({ error: "관리자 권한이 필요합니다." }, { status: 403 });
  return { ...u, sid: "admin", plan: await resolvePlan(u.email, true) };
}

/** 베타 사용자 명단(blogcheck_beta)에 이메일이 있는지. BLOGCHECK_OPEN=1이면 로그인한 누구나. */
export async function isBeta(email: string): Promise<boolean> {
  if (process.env.BLOGCHECK_OPEN === "1") return true;
  if (!email) return false;
  try { return (await adminDb.collection("blogcheck_beta").doc(betaId(email)).get()).exists; } catch { return false; }
}

/** 베타 명단에 있는 사람이면 이용권이 끝나는 날을 돌려준다. 명단에 없으면 null. */
export async function betaInfo(email: string): Promise<{ until: string } | null> {
  if (!email) return null;
  try {
    const d = await adminDb.collection("blogcheck_beta").doc(betaId(email)).get();
    return d.exists ? { until: betaUntilOf(d.data() as { until?: string; addedAt?: string }) } : null;
  } catch { return null; }
}

/** 블로그 진단 API의 첫 줄에서 부른다. 관리자와 베타 사용자만 통과한다. */
export async function requireAccess(request: Request): Promise<Access | Response> {
  const u = await load(request);
  if (u instanceof Response) return u;
  if (u.admin) return { ...u, sid: "admin", plan: await resolvePlan(u.email, true) };
  if (!(await isBeta(u.email))) return Response.json({ error: "베타 사용 신청이 승인된 계정만 쓸 수 있습니다.", code: "no-beta" }, { status: 403 });
  return { ...u, sid: u.userId, plan: await resolvePlan(u.email, false) };
}

export const betaDocId = betaId;

/** 이 자료가 이 사람 것인지. 주인 표시가 없는 예전 자료는 관리자 것이다. */
export const owns = (a: Access, d: { uid?: string } | undefined) => !!d && (d.uid === a.sid || (a.admin && d.uid === undefined));

/** 날짜처럼 사람마다 겹치는 문서 이름 앞에 주인 표시를 붙인다. 관리자는 예전 이름 그대로. */
export const scopedId = (a: Pick<Access, "admin" | "sid">, id: string) => (a.admin ? id : `${a.sid}_${id}`);

/** 한 사람의 자료만 읽는다. 관리자는 주인 표시가 없는 예전 자료도 함께 본다. 정렬은 부르는 쪽에서 한다. */
export async function scopedDocs(a: Pick<Access, "admin" | "sid">, col: string, limit: number, select?: string[]): Promise<FirebaseFirestore.QueryDocumentSnapshot[]> {
  const q = (base: FirebaseFirestore.Query) => (select ? base.select(...select, "uid") : base);
  const own = await q(adminDb.collection(col).where("uid", "==", a.sid).limit(limit)).get();
  if (!a.admin) return own.docs;
  const legacy = await q(adminDb.collection(col).limit(limit)).get();
  const seen = new Set(own.docs.map((d) => d.id));
  return [...own.docs, ...legacy.docs.filter((d) => d.data().uid === undefined && !seen.has(d.id))];
}

/** 이 요금제부터 쓸 수 있는 기능일 때, 모자라면 402 응답을 돌려준다. */
export function requirePlan(a: Access, need: Plan, what: string): Response | null {
  if (a.admin || a.plan.source === "open" || planAtLeast(a.plan.plan, need)) return null;
  return Response.json({ error: `${what}은(는) ${PLANS[need].name} 요금제부터 쓸 수 있습니다.`, code: "plan", need }, { status: 402 });
}

// 사용 한도. 하루 한도는 한국 날짜, 월 한도는 한국 달 기준으로 센다. 한도 숫자는 plans.ts에 있다. 관리자는 제한이 없다.
export type { QuotaKind };
const kstToday = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const quotaRef = (userId: string, kind: QuotaKind) =>
  adminDb.collection("blogcheck_quota").doc(QUOTA[kind].period === "day" ? `${userId}_${kstToday()}` : `${userId}_m${kstToday().slice(0, 7)}`);

/** 한도 안이면 사용 횟수를 올리고 null, 넘었으면 429(요금제에 없는 기능이면 402) 응답을 돌려준다. */
export async function takeQuota(a: Access, kind: QuotaKind, n = 1): Promise<Response | null> {
  if (a.admin) return null;
  const rule = QUOTA[kind], limit = limitOf(a.plan, kind);
  if (limit <= 0) return requirePlan(a, lowestPlanFor(kind), rule.label) || Response.json({ error: `${rule.label} 기능을 쓸 수 없습니다.`, code: "plan" }, { status: 402 });
  try {
    const ref = quotaRef(a.userId, kind);
    const used = Number((await ref.get()).data()?.[kind]) || 0;
    if (used + n > limit) {
      const day = rule.period === "day";
      const more = a.plan.source !== "open" && !rule.api && hasBiggerLimit(kind, a.plan.plan) ? ` 더 쓰려면 요금제를 올려 주세요.` : "";
      return Response.json({ error: `${rule.label}: ${day ? "하루" : "이번 달"} ${limit}${unitOf(kind)}까지 쓸 수 있습니다. ${day ? "내일" : "다음 달에"} 다시 이용해 주세요.${more}`, code: "quota", kind, limit }, { status: 429 });
    }
    await ref.set({ uid: a.userId, date: day_(rule.period), [kind]: FieldValue.increment(n) }, { merge: true });
  } catch (e) { console.error("[blog-check] 한도 확인 실패:", e instanceof Error ? e.message : e); }
  return null;
}
const day_ = (period: "day" | "month") => (period === "day" ? kstToday() : kstToday().slice(0, 7));

/** 실패한 작업의 사용 횟수를 되돌린다(AI 호출이 실패했을 때). */
export async function giveBackQuota(a: Access, kind: QuotaKind, n = 1) {
  if (a.admin) return;
  try { await quotaRef(a.userId, kind).set({ [kind]: FieldValue.increment(-n) }, { merge: true }); } catch { /* 되돌리지 못해도 넘어간다 */ }
}

/**
 * 요금제 표에 따로 나오지 않는 보조 횟수(예: 고급 글의 메모 예시)를 한국 달 기준으로 센다.
 * 한도 안이면 횟수를 올리고 true, 넘었으면 false. 관리자는 제한이 없다.
 */
export async function takeMonthlyExtra(a: Access, field: string, limit: number): Promise<boolean> {
  if (a.admin) return true;
  try {
    const ref = quotaRef(a.userId, "rewrite");
    const used = Number((await ref.get()).data()?.[field]) || 0;
    if (used >= limit) return false;
    await ref.set({ uid: a.userId, date: day_("month"), [field]: FieldValue.increment(1) }, { merge: true });
  } catch (e) { console.error("[blog-check] 보조 한도 확인 실패:", e instanceof Error ? e.message : e); }
  return true;
}

export async function quotaUsed(a: Pick<Access, "userId">): Promise<Record<QuotaKind, number>> {
  const out = Object.fromEntries(QUOTA_KINDS.map((k) => [k, 0])) as Record<QuotaKind, number>;
  try {
    const [d, m] = await Promise.all([quotaRef(a.userId, "blog").get(), quotaRef(a.userId, "rewrite").get()]);
    const dd = d.data() || {}, md = m.data() || {};
    QUOTA_KINDS.forEach((k) => { out[k] = Math.max(0, Number((QUOTA[k].period === "day" ? dd : md)[k]) || 0); });
  } catch { /* 없으면 0 */ }
  return out;
}

export const limitsOf = (s: PlanState): Record<QuotaKind, number> => Object.fromEntries(QUOTA_KINDS.map((k) => [k, limitOf(s, k)])) as Record<QuotaKind, number>;
