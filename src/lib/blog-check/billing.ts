// 포스트핏 정기결제(서버 전용). 카드를 한 번 등록하면 매달 같은 날 자동으로 결제한다.
// 자료: blogcheck_subs/{이메일} 에 등록한 결제 수단과 다음 결제일, blogcheck_payments/{결제번호} 에 결제 한 건씩.
// 결제가 되면 blogcheck_plans/{이메일} 의 plan·until 을 한 달 늘린다. 요금제 판단(plan.ts)은 그 값만 본다.
// 매달 결제는 /api/cron/blog-check-billing 이 하루 한 번 돌면서 한다(Aitory 쪽 Vercel Cron).
import { adminDb } from "@/lib/firebase-admin";
import { PLAN_COL, PlanDoc, planDocId } from "./plan";
import { Plan, PLANS, PLAN_ORDER, planAtLeast } from "./plans";
import { checkBillingKey, Customer, deleteBillingKey, payWithBillingKey } from "./portone";
import { mailReady, sendMail } from "./mail";
import { POSTFIT_URL } from "./site";

export const SUB_COL = "blogcheck_subs";
export const PAY_COL = "blogcheck_payments";
/** 자동 결제가 실패했을 때 하루에 한 번씩 다시 해 보는 횟수. 다 실패하면 정기결제를 멈춘다. */
export const RETRY_MAX = 3;
const KST = 9 * 3600000;
export const kstToday = (now = Date.now()) => new Date(now + KST).toISOString().slice(0, 10);

export interface SubDoc {
  email: string; uid: string;
  /** 다음 결제 때 받을 요금제 */
  plan: Plan;
  status: "active" | "canceled" | "failed";
  billingKey?: string; card?: string;
  name: string; phone: string;
  /** 다음 결제일(YYYY-MM-DD, 한국 날짜) */
  nextPayAt?: string;
  failCount?: number; lastError?: string;
  startedAt: string; updatedAt: string; canceledAt?: string;
}
export interface PayDoc { paymentId: string; email: string; uid: string; plan: Plan; amount: number; kind: "first" | "renew" | "change"; status: "pending" | "paid" | "failed"; createdAt: string; paidAt?: string; error?: string; until?: string }

/** 같은 날짜의 다음 달. 31일처럼 다음 달에 없는 날은 그 달의 마지막 날로 맞춘다. */
export function addMonth(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, last))).toISOString().slice(0, 10);
}
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
const rand = () => Math.random().toString(36).slice(2, 8);
const orderName = (plan: Plan) => `포스트핏 ${PLANS[plan].name} 1개월`;
const isPaidPlan = (p: unknown): p is Plan => typeof p === "string" && PLAN_ORDER.includes(p as Plan) && p !== "free";

async function charge(sub: Pick<SubDoc, "email" | "uid" | "name" | "phone">, billingKey: string, plan: Plan, amount: number, kind: PayDoc["kind"], paymentId: string, until: string): Promise<{ ok: boolean; error: string }> {
  const ref = adminDb.collection(PAY_COL).doc(paymentId);
  const base: PayDoc = { paymentId, email: sub.email, uid: sub.uid, plan, amount, kind, status: "pending", createdAt: new Date().toISOString() };
  await ref.set(base);
  const customer: Customer = { id: sub.uid, name: sub.name, phone: sub.phone, email: sub.email };
  const r = await payWithBillingKey({ paymentId, billingKey, orderName: orderName(plan), amount, customer });
  if (!r.ok) { await ref.set({ status: "failed", error: r.error.slice(0, 300) }, { merge: true }); return r; }
  // 결제가 됐으면 요금제 기간부터 적는다. 여기서 실패하면 돈만 받고 기능이 안 열리므로 오류를 그대로 올린다.
  await adminDb.collection(PLAN_COL).doc(planDocId(sub.email)).set({ email: sub.email, plan, until, memo: "카드 정기결제", grantedBy: "billing", updatedAt: new Date().toISOString() }, { merge: true });
  await ref.set({ status: "paid", paidAt: r.paidAt, until }, { merge: true });
  return { ok: true, error: "" };
}

/** 화면에 내려 주는 내 정기결제 상태. 빌링키는 내려 주지 않는다. */
export async function myBilling(email: string) {
  const id = planDocId(email);
  const [s, pays] = await Promise.all([
    adminDb.collection(SUB_COL).doc(id).get(),
    adminDb.collection(PAY_COL).where("email", "==", email).limit(60).get(),
  ]);
  const sub = s.data() as SubDoc | undefined;
  const payments = pays.docs.map((d) => d.data() as PayDoc).filter((p) => p.status !== "pending")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 12)
    .map((p) => ({ date: kstToday(Date.parse(p.paidAt || p.createdAt)), plan: p.plan, amount: p.amount, status: p.status, kind: p.kind }));
  return { sub: sub ? { plan: sub.plan, status: sub.status, card: sub.card || "", nextPayAt: sub.nextPayAt || "", failCount: sub.failCount || 0, name: sub.name, phone: sub.phone } : null, payments };
}

/**
 * 카드를 등록하고 첫 결제를 한다. 이미 정기결제 중이면 요금제를 바꾼다.
 * - 올릴 때: 남은 기간의 값을 날짜로 나눠 빼고 지금 결제한다. 오늘부터 새로 한 달이다.
 * - 내릴 때: 지금 요금제를 끝까지 쓰고, 다음 결제일부터 낮은 요금제로 결제한다(지금은 결제하지 않는다).
 */
export async function subscribe(who: { email: string; uid: string }, input: { plan: unknown; billingKey?: string; name?: string; phone?: string }): Promise<{ ok: boolean; error?: string; message?: string }> {
  if (!isPaidPlan(input.plan)) return { ok: false, error: "요금제를 골라 주세요." };
  const plan = input.plan;
  const today = kstToday();
  const id = planDocId(who.email);
  const subRef = adminDb.collection(SUB_COL).doc(id);
  const [s, p] = await Promise.all([subRef.get(), adminDb.collection(PLAN_COL).doc(id).get()]);
  const old = s.data() as SubDoc | undefined;
  const cur = p.data() as PlanDoc | undefined;
  const active = old?.status === "active" && !!old.billingKey;
  const curPaid = cur?.plan && cur.plan !== "free" && cur.until && cur.until >= today ? cur.plan : null;
  const now = new Date().toISOString();

  // 내리기: 새 카드 없이 다음 결제부터 바꾼다
  if (active && curPaid && !input.billingKey && planAtLeast(curPaid, plan)) {
    if (old!.plan === plan) return { ok: false, error: curPaid === plan ? "이미 이 요금제를 쓰고 있습니다." : "이미 다음 결제부터 이 요금제로 바뀌도록 되어 있습니다." };
    await subRef.set({ plan, updatedAt: now }, { merge: true });
    return { ok: true, message: curPaid === plan ? `다음 결제도 ${PLANS[plan].name}로 이어집니다.` : `${cur!.until}까지는 ${PLANS[curPaid].name}를 쓰고, 그날부터 ${PLANS[plan].name}(${PLANS[plan].price.toLocaleString()}원)로 결제됩니다.` };
  }

  const name = String(input.name || old?.name || "").trim().slice(0, 30);
  const phone = String(input.phone || old?.phone || "").replace(/[^0-9]/g, "").slice(0, 11);
  if (name.length < 2) return { ok: false, error: "카드 주인 이름을 적어 주세요." };
  if (!/^01\d{8,9}$/.test(phone)) return { ok: false, error: "휴대폰 번호를 확인해 주세요." };

  let billingKey = active ? old!.billingKey! : "";
  let card = active ? old!.card || "" : "";
  if (input.billingKey) {
    const chk = await checkBillingKey(String(input.billingKey));
    if (!chk.ok) return { ok: false, error: `카드 등록을 확인하지 못했습니다. ${chk.error}` };
    billingKey = String(input.billingKey); card = chk.card;
  }
  if (!billingKey) return { ok: false, error: "카드를 먼저 등록해 주세요." };
  if (active && curPaid === plan && old!.plan === plan && !input.billingKey) return { ok: false, error: "이미 이 요금제를 쓰고 있습니다." };

  // 쓰고 있는 요금제에 카드만 등록한 경우(카드 바꾸기, 해지했다가 다시 등록, 계좌이체로 쓰던 사람): 기간이 남았으면 지금은 결제하지 않고 끝나는 날부터 결제한다
  if (curPaid === plan && cur!.until! > today) {
    if (old?.billingKey && old.billingKey !== billingKey) await deleteBillingKey(old.billingKey);
    await subRef.set({ ...who, plan, status: "active", billingKey, card, name, phone, nextPayAt: cur!.until, failCount: 0, lastError: "", startedAt: old?.startedAt || now, updatedAt: now } satisfies SubDoc);
    return { ok: true, message: `카드를 등록했습니다. 다음 결제일은 ${cur!.until}입니다.` };
  }

  // 올리기: 쓰던 요금제의 남은 날 값을 뺀다(100원 단위로 내림, 최소 1,000원)
  let amount = PLANS[plan].price, kind: PayDoc["kind"] = "first";
  if (curPaid && curPaid !== plan && cur?.grantedBy === "billing" && planAtLeast(plan, curPaid)) {
    const left = Math.max(0, Math.min(31, daysBetween(today, cur.until!)));
    const credit = Math.floor((PLANS[curPaid].price * left) / 30 / 100) * 100;
    amount = Math.max(1000, amount - credit);
    kind = "change";
  }
  const until = addMonth(today);
  const sub: SubDoc = { ...who, plan, status: "active", billingKey, card, name, phone, nextPayAt: until, failCount: 0, lastError: "", startedAt: old?.startedAt || now, updatedAt: now };
  const r = await charge(sub, billingKey, plan, amount, kind, `pf${Date.now().toString(36)}${rand()}`, until);
  if (!r.ok) {
    // 새로 등록한 카드로 결제가 안 됐으면 그 카드는 지운다. 쓰던 정기결제는 그대로 둔다.
    if (input.billingKey && (!active || old!.billingKey !== billingKey)) await deleteBillingKey(billingKey);
    return { ok: false, error: `결제하지 못했습니다. ${r.error}` };
  }
  if (old?.billingKey && old.billingKey !== billingKey) await deleteBillingKey(old.billingKey);
  await subRef.set(sub);
  return { ok: true, message: `${PLANS[plan].name} ${amount.toLocaleString()}원을 결제했습니다. ${until}까지 쓸 수 있고, 그날 다음 달 요금이 결제됩니다.` };
}

/** 해지: 더 결제하지 않는다. 결제한 기간 끝까지는 그대로 쓴다. */
export async function cancelSub(email: string): Promise<{ ok: boolean; error?: string; message?: string }> {
  const ref = adminDb.collection(SUB_COL).doc(planDocId(email));
  const sub = (await ref.get()).data() as SubDoc | undefined;
  if (!sub || sub.status === "canceled") return { ok: false, error: "해지할 정기결제가 없습니다." };
  const now = new Date().toISOString();
  // 우리 쪽에서 먼저 멈춘다. 결제 수단 삭제가 실패해도 더는 결제하지 않는다.
  await ref.set({ status: "canceled", billingKey: "", card: "", nextPayAt: "", canceledAt: now, updatedAt: now }, { merge: true });
  if (sub.billingKey) await deleteBillingKey(sub.billingKey);
  const cur = (await adminDb.collection(PLAN_COL).doc(planDocId(email)).get()).data() as PlanDoc | undefined;
  const left = cur?.until && cur.until >= kstToday() ? ` ${cur.until}까지는 지금 요금제를 그대로 쓸 수 있습니다.` : "";
  return { ok: true, message: `정기결제를 해지했습니다. 더 결제되지 않습니다.${left}` };
}

const mail = async (to: string, subject: string, lines: string[]) => {
  if (!mailReady()) return;
  try { await sendMail(to, subject, `<div style="font-size:15px;line-height:1.7">${lines.map((l) => `<p>${l}</p>`).join("")}<p><a href="${POSTFIT_URL}/plan">요금제 화면 열기</a></p></div>`); } catch { /* 메일은 못 보내도 넘어간다 */ }
};

/** 오늘이 결제일인 정기결제를 결제한다. 하루에 한 번 부른다. 같은 날 두 번 불려도 결제번호가 같아서 두 번 결제되지 않는다. */
export async function renewDue(deadline: number) {
  const today = kstToday();
  const out = { due: 0, paid: 0, failed: 0, stopped: 0, skipped: 0 };
  const snap = await adminDb.collection(SUB_COL).where("status", "==", "active").limit(1000).get();
  for (const d of snap.docs) {
    const sub = d.data() as SubDoc;
    if (!sub.billingKey || !sub.nextPayAt || sub.nextPayAt > today) continue;
    out.due++;
    if (Date.now() > deadline) { out.skipped++; continue; }
    if (!isPaidPlan(sub.plan)) { out.skipped++; continue; }
    const fail = sub.failCount || 0;
    // 밀린 결제는 원래 결제일이 아니라 오늘부터 한 달로 센다
    const until = addMonth(fail ? today : sub.nextPayAt);
    const paymentId = `pfr${sub.uid.replace(/[^A-Za-z0-9]/g, "").slice(0, 18)}${sub.nextPayAt.replace(/-/g, "")}n${fail}`;
    const now = new Date().toISOString();
    let r: { ok: boolean; error: string };
    try { r = await charge(sub, sub.billingKey, sub.plan, PLANS[sub.plan].price, "renew", paymentId, until); } catch (e) { r = { ok: false, error: e instanceof Error ? e.message : String(e) }; }
    if (r.ok) {
      out.paid++;
      await d.ref.set({ nextPayAt: until, failCount: 0, lastError: "", updatedAt: now }, { merge: true });
      await mail(sub.email, `[포스트핏] ${PLANS[sub.plan].name} ${PLANS[sub.plan].price.toLocaleString()}원이 결제되었습니다`, [`${PLANS[sub.plan].name} 요금제 한 달 요금 ${PLANS[sub.plan].price.toLocaleString()}원이 등록한 카드로 결제되었습니다.`, `다음 결제일은 ${until}입니다. 요금제 화면에서 언제든지 해지할 수 있습니다.`]);
      continue;
    }
    out.failed++;
    const stop = fail + 1 >= RETRY_MAX;
    if (stop) out.stopped++;
    await d.ref.set({ failCount: fail + 1, lastError: r.error.slice(0, 300), updatedAt: now, ...(stop ? { status: "failed" } : {}) }, { merge: true });
    if (fail === 0 || stop) await mail(sub.email, "[포스트핏] 정기결제가 되지 않았습니다", stop
      ? [`등록한 카드로 ${RETRY_MAX}번 결제를 시도했지만 되지 않아 정기결제를 멈췄습니다. 지금은 무료 요금제로 쓸 수 있고, 기록은 지워지지 않습니다.`, "계속 쓰려면 요금제 화면에서 카드를 다시 등록해 주세요."]
      : ["등록한 카드로 이번 달 요금이 결제되지 않았습니다. 내일 다시 시도합니다.", "카드를 새로 받았거나 한도가 찼다면 요금제 화면에서 카드를 다시 등록해 주세요."]);
  }
  return out;
}
