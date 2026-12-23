import { requireAccess } from "@/lib/blog-check/guard";
import { paidMode } from "@/lib/blog-check/plan";
import { cancelSub, myBilling, subscribe } from "@/lib/blog-check/billing";
import { payReady } from "@/lib/blog-check/portone";

export const maxDuration = 60;

/** 내 정기결제 상태와 최근 결제 내역. ready가 false면 카드 결제를 아직 열지 않은 것이다. */
export async function GET(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    // 유료 결제를 열기 전에는 관리자만 결제 화면을 본다(시험 결제용)
    const ready = payReady() && (paidMode() || auth.admin);
    return Response.json({ ready, ...(await myBilling(auth.email)) });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}

/** {action:"subscribe", plan, billingKey?, name?, phone?} 카드 등록·첫 결제·요금제 바꾸기 / {action:"cancel"} 해지 */
export async function POST(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    if (!payReady()) return Response.json({ error: "카드 결제를 아직 열지 않았습니다." }, { status: 400 });
    const b = (await request.json()) as { action?: string; plan?: string; billingKey?: string; name?: string; phone?: string };
    if (b.action === "cancel") {
      const r = await cancelSub(auth.email);
      return Response.json(r, { status: r.ok ? 200 : 400 });
    }
    if (b.action !== "subscribe") return Response.json({ error: "알 수 없는 요청입니다." }, { status: 400 });
    if (!paidMode() && !auth.admin) return Response.json({ error: "아직 유료 결제를 시작하지 않았습니다. 지금은 모든 기능을 무료로 쓸 수 있습니다." }, { status: 400 });
    const r = await subscribe({ email: auth.email, uid: auth.userId }, { plan: b.plan, billingKey: b.billingKey, name: b.name, phone: b.phone });
    return Response.json(r, { status: r.ok ? 200 : 400 });
  } catch (error) {
    console.error("[blog-check] 결제 처리 실패:", error);
    return Response.json({ error: `처리하지 못했습니다. 결제가 됐는데 이 안내가 보이면 카카오톡 채널로 알려 주세요. (${error instanceof Error ? error.message : "알 수 없는 오류"})` }, { status: 500 });
  }
}
