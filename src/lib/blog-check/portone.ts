// 포트원(PortOne) V2 결제 API를 부르는 서버 전용 함수. 결제 대행사는 KG이니시스를 쓴다(포트원 관리자 콘솔의 채널로 정한다).
// 열쇠는 환경변수로 넣는다.
//   PORTONE_API_SECRET              서버만 아는 V2 API 시크릿
//   NEXT_PUBLIC_PORTONE_STORE_ID    상점 아이디(화면에서도 쓴다)
//   NEXT_PUBLIC_PORTONE_CHANNEL_KEY 정기결제 채널 키(화면에서도 쓴다). 시험 채널의 키를 넣으면 시험 결제, 실제 채널의 키로 바꾸면 실제 결제가 된다.
// 셋 중 하나라도 없으면 결제 화면이 나오지 않고 예전처럼 카카오톡 채널 신청으로 간다.

const API = "https://api.portone.io";
const secret = () => process.env.PORTONE_API_SECRET || "";
export const PORTONE_STORE_ID = process.env.NEXT_PUBLIC_PORTONE_STORE_ID || "";
export const PORTONE_CHANNEL_KEY = process.env.NEXT_PUBLIC_PORTONE_CHANNEL_KEY || "";
export const payReady = () => !!(secret() && PORTONE_STORE_ID && PORTONE_CHANNEL_KEY);

type Json = Record<string, unknown>;
interface Result { ok: boolean; status: number; data: Json; error: string }

async function call(method: "GET" | "POST" | "DELETE", path: string, body?: Json): Promise<Result> {
  try {
    const r = await fetch(API + path, {
      method,
      headers: { Authorization: `PortOne ${secret()}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(25000),
      cache: "no-store",
    });
    let data: Json = {};
    try { data = (await r.json()) as Json; } catch { /* 본문이 없을 수 있다 */ }
    const error = r.ok ? "" : [data.type, data.message, data.pgMessage].filter(Boolean).join(" · ") || `포트원 응답 ${r.status}`;
    return { ok: r.ok, status: r.status, data, error };
  } catch (e) {
    return { ok: false, status: 0, data: {}, error: e instanceof Error ? e.message : String(e) };
  }
}

export interface Customer { id: string; name: string; phone: string; email: string }

/** 결제창에서 받은 빌링키가 정말 발급된 것인지 확인하고, 화면에 보여 줄 카드 이름을 돌려준다. */
export async function checkBillingKey(billingKey: string): Promise<{ ok: boolean; card: string; error: string }> {
  const r = await call("GET", `/billing-keys/${encodeURIComponent(billingKey)}`);
  if (!r.ok) return { ok: false, card: "", error: r.error };
  if (r.data.status !== "ISSUED") return { ok: false, card: "", error: "발급된 결제 수단이 아닙니다." };
  const methods = (r.data.methods as { card?: { name?: string; number?: string; publisher?: string } }[] | undefined) || [];
  const c = methods[0]?.card;
  const card = [c?.name || c?.publisher, c?.number ? String(c.number).slice(-4) : ""].filter(Boolean).join(" ");
  return { ok: true, card: card.slice(0, 40), error: "" };
}

/** 빌링키로 결제하고, 결제 내역을 다시 읽어 금액과 상태를 확인한다. */
export async function payWithBillingKey(p: { paymentId: string; billingKey: string; orderName: string; amount: number; customer: Customer }): Promise<{ ok: boolean; error: string; paidAt: string }> {
  const r = await call("POST", `/payments/${encodeURIComponent(p.paymentId)}/billing-key`, {
    storeId: PORTONE_STORE_ID,
    billingKey: p.billingKey,
    orderName: p.orderName,
    amount: { total: p.amount },
    currency: "KRW",
    customer: { id: p.customer.id, name: { full: p.customer.name }, phoneNumber: p.customer.phone, email: p.customer.email },
  });
  // 응답이 끊겼어도 결제는 됐을 수 있으므로, 실패로 보기 전에 내역을 한 번 읽는다
  const seen = await getPayment(p.paymentId);
  if (seen.status === "PAID") {
    if (seen.total !== p.amount) return { ok: false, error: `결제 금액이 다릅니다(${seen.total}원).`, paidAt: "" };
    return { ok: true, error: "", paidAt: seen.paidAt || new Date().toISOString() };
  }
  return { ok: false, error: r.ok ? `결제가 끝나지 않았습니다(${seen.status || "확인 못 함"}).` : r.error, paidAt: "" };
}

export async function getPayment(paymentId: string): Promise<{ status: string; total: number; paidAt: string }> {
  const r = await call("GET", `/payments/${encodeURIComponent(paymentId)}?storeId=${encodeURIComponent(PORTONE_STORE_ID)}`);
  const amount = (r.data.amount as { total?: number } | undefined) || {};
  return { status: r.ok ? String(r.data.status || "") : "", total: Number(amount.total) || 0, paidAt: String(r.data.paidAt || "") };
}

/** 해지할 때 카드사에 등록된 결제 수단을 지운다. 이미 지워졌으면 성공으로 본다. */
export async function deleteBillingKey(billingKey: string): Promise<boolean> {
  const r = await call("DELETE", `/billing-keys/${encodeURIComponent(billingKey)}?storeId=${encodeURIComponent(PORTONE_STORE_ID)}`);
  return r.ok || /ALREADY_DELETED|NOT_FOUND/.test(String(r.data.type || ""));
}

/** 결제 취소(환불). amount를 비우면 전액. 관리자가 환불할 때 쓴다. */
export async function cancelPayment(paymentId: string, reason: string, amount?: number): Promise<{ ok: boolean; error: string }> {
  const r = await call("POST", `/payments/${encodeURIComponent(paymentId)}/cancel`, { storeId: PORTONE_STORE_ID, reason, ...(amount ? { amount } : {}) });
  return { ok: r.ok, error: r.error };
}
