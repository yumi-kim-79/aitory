import { adminDb } from "@/lib/firebase-admin";
import { requireAdmin } from "@/lib/blog-check/guard";
import { PLAN_COL, PlanDoc, planDocId, paidMode } from "@/lib/blog-check/plan";
import { PLAN_ORDER, Plan } from "@/lib/blog-check/plans";

export const maxDuration = 30;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 요금제를 준 사람 목록(관리자). 결제를 확인한 뒤 관리자가 이메일에 요금제와 기간을 넣는다. */
export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (auth instanceof Response) return auth;
  try {
    const snap = await adminDb.collection(PLAN_COL).limit(500).get();
    const all = snap.docs.map((d) => d.data() as PlanDoc);
    const items = all.filter((x) => x.plan && x.plan !== "free").sort((a, b) => (b.until || "").localeCompare(a.until || ""));
    return Response.json({ items, trials: all.filter((x) => x.trialStart).length, paidMode: paidMode() });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}

/** {email, plan, months, memo}: 오늘(또는 남은 기간의 끝)부터 months개월을 준다. plan "free"는 유료 요금제를 거둔다. */
export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (auth instanceof Response) return auth;
  try {
    const b = (await request.json()) as { email?: string; plan?: Plan; months?: number; memo?: string };
    const email = String(b.email || "").trim().toLowerCase();
    if (!EMAIL.test(email)) return Response.json({ error: "이메일을 확인해 주세요." }, { status: 400 });
    if (!b.plan || !PLAN_ORDER.includes(b.plan)) return Response.json({ error: "요금제를 골라 주세요." }, { status: 400 });
    const ref = adminDb.collection(PLAN_COL).doc(planDocId(email));
    if (b.plan === "free") { await ref.set({ email, plan: "free", until: "", grantedBy: auth.email, updatedAt: new Date().toISOString() }, { merge: true }); return Response.json({ success: true }); }
    const months = Math.max(1, Math.min(24, Math.round(Number(b.months) || 1)));
    const old = (await ref.get()).data() as PlanDoc | undefined;
    const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    // 같은 요금제가 아직 남아 있으면 그 끝에 이어 붙인다
    const from = old?.plan === b.plan && old.until && old.until > today ? old.until : today;
    const d = new Date(`${from}T00:00:00Z`);
    const until = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, d.getUTCDate())).toISOString().slice(0, 10);
    await ref.set({ email, plan: b.plan, until, memo: String(b.memo || old?.memo || "").slice(0, 100), grantedBy: auth.email, updatedAt: new Date().toISOString() }, { merge: true });
    return Response.json({ success: true, until });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}
