"use client";

// 요금제 화면의 카드 정기결제: 카드 등록 → 첫 결제 → 매달 자동 결제, 요금제 바꾸기, 해지.
// 결제창은 포트원 브라우저 SDK(KG이니시스 채널)를 쓴다. 열쇠가 없으면 ready가 false라 이 화면은 나오지 않는다.
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { btnCls, btnGhostCls, C, Card, inputCls, useApi } from "@/components/blog-check/ui";
import { BcLink } from "@/components/blog-check/site";
import { Plan, PLANS, planAtLeast } from "@/lib/blog-check/plans";

const STORE_ID = process.env.NEXT_PUBLIC_PORTONE_STORE_ID || "";
const CHANNEL_KEY = process.env.NEXT_PUBLIC_PORTONE_CHANNEL_KEY || "";
const SDK = "https://cdn.portone.io/v2/browser-sdk.js";
const PENDING = "pf-billing-pending";
const DONE = "pf-billing-done";

interface Sub { plan: Plan; status: "active" | "canceled" | "failed"; card: string; nextPayAt: string; failCount: number; name: string; phone: string }
interface Pay { date: string; plan: Plan; amount: number; status: "paid" | "failed"; kind: string }
interface IssueResult { code?: string; message?: string; billingKey?: string }
type PortOneSdk = { requestIssueBillingKey: (req: Record<string, unknown>) => Promise<IssueResult | undefined> };

function loadSdk(): Promise<PortOneSdk> {
  const w = window as unknown as { PortOne?: PortOneSdk };
  if (w.PortOne) return Promise.resolve(w.PortOne);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SDK;
    s.onload = () => (w.PortOne ? resolve(w.PortOne) : reject(new Error("결제창을 불러오지 못했습니다.")));
    s.onerror = () => reject(new Error("결제창을 불러오지 못했습니다. 잠시 뒤 다시 해 주세요."));
    document.head.appendChild(s);
  });
}

export function useBilling(enabled: boolean) {
  const api = useApi();
  const [ready, setReady] = useState(false);
  const [sub, setSub] = useState<Sub | null>(null);
  const [payments, setPayments] = useState<Pay[]>([]);
  const [pick, setPick] = useState<Plan | null>(null);
  const load = useCallback(async () => {
    try {
      const j = await (await api("/api/blog-check/billing")).json();
      setReady(!!j.ready && !!STORE_ID && !!CHANNEL_KEY); setSub(j.sub || null); setPayments(j.payments || []);
    } catch { /* 결제 화면 없이 둔다 */ }
  }, [api]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- 로그인한 뒤 한 번 읽어 온다
  useEffect(() => { if (enabled) load(); }, [enabled, load]);
  return { ready, sub, payments, pick, setPick, load };
}
export type Billing = ReturnType<typeof useBilling>;

const won = (n: number) => `${n.toLocaleString()}원`;

/** 요금제 카드 아래 버튼. 지금 쓰는 요금제와 정기결제 상태에 따라 글자가 달라진다. */
export function PlanButton({ plan, mine, bill, color }: { plan: Plan; mine: Plan | null; bill: Billing; color: string }) {
  const active = bill.sub?.status === "active";
  if (active && bill.sub!.plan === plan) return <p className="text-xs text-[#56657a]">{mine === plan ? `정기결제 중입니다. 다음 결제일 ${bill.sub!.nextPayAt}` : `${bill.sub!.nextPayAt}부터 이 요금제로 결제됩니다.`}</p>;
  const label = !active ? `${PLANS[plan].name} 시작하기` : mine && planAtLeast(plan, mine) && plan !== mine ? `${PLANS[plan].name}로 올리기` : `${PLANS[plan].name}로 바꾸기`;
  return <button type="button" onClick={() => { bill.setPick(plan); setTimeout(() => document.getElementById("billing-form")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50); }} className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl px-5 text-[15px] font-bold text-[#04141a]" style={{ background: color }}>{label}</button>;
}

/** 내 정기결제 상태, 결제 신청 폼, 결제 내역. 요금제 카드 위에 놓는다. */
export function BillingPanel({ bill, mine, until, onChanged }: { bill: Billing; mine: Plan | null; until?: string; onChanged: () => void }) {
  const api = useApi();
  const { user } = useAuth();
  const { sub, pick } = bill;
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [askCancel, setAskCancel] = useState(false);
  const active = sub?.status === "active";
  const email = (user as { email?: string } | null)?.email || "";

  const send = useCallback(async (body: Record<string, unknown>) => {
    setBusy(true); setMsg(null);
    try {
      const r = await api("/api/blog-check/billing", { body });
      const j = await r.json();
      setMsg({ ok: r.ok, text: r.ok ? j.message || "처리했습니다." : j.error || "처리하지 못했습니다." });
      if (r.ok) {
        // 요금제 표시를 맞추려고 화면을 새로 불러오므로, 완료 문구를 잠깐 맡겨 두었다가 다시 보여 준다
        try { sessionStorage.setItem(DONE, j.message || "처리했습니다."); } catch { /* 못 맡기면 문구 없이 넘어간다 */ }
        bill.setPick(null); setAgree(false); setAskCancel(false); await bill.load(); onChanged();
      }
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }); } finally { setBusy(false); }
  }, [api, bill, onChanged]);

  // 휴대폰에서는 결제창이 다른 화면으로 넘어갔다가 돌아온다. 돌아온 주소에 붙은 결과를 읽어 이어서 처리한다.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const key = q.get("billingKey"), code = q.get("code");
    let done = "";
    try { done = sessionStorage.getItem(DONE) || ""; sessionStorage.removeItem(DONE); } catch { /* 없으면 넘어간다 */ }
    if (done) setMsg({ ok: true, text: done });
    if (!key && !code) return;
    let saved: { plan?: Plan; name?: string; phone?: string } = {};
    try { saved = JSON.parse(sessionStorage.getItem(PENDING) || "{}"); sessionStorage.removeItem(PENDING); } catch { /* 없으면 넘어간다 */ }
    window.history.replaceState(null, "", window.location.pathname);
    if (code) setMsg({ ok: false, text: q.get("message") || "카드 등록을 끝내지 못했습니다." });
    else if (key && saved.plan) send({ action: "subscribe", plan: saved.plan, billingKey: key, name: saved.name, phone: saved.phone });
  }, [send]);

  // 올리기·내리기는 등록한 카드로 처리하고, 처음이거나 멈춘 뒤에는 카드를 새로 등록한다
  const needCard = !active;
  const downgrade = !!(pick && active && mine && planAtLeast(mine, pick));
  const submit = async () => {
    if (!pick) return;
    if (!needCard) return send({ action: "subscribe", plan: pick });
    const nm = name.trim(), ph = phone.replace(/[^0-9]/g, "");
    if (nm.length < 2) return setMsg({ ok: false, text: "카드 주인 이름을 적어 주세요." });
    if (!/^01\d{8,9}$/.test(ph)) return setMsg({ ok: false, text: "휴대폰 번호를 확인해 주세요." });
    setBusy(true); setMsg(null);
    try {
      const PortOne = await loadSdk();
      sessionStorage.setItem(PENDING, JSON.stringify({ plan: pick, name: nm, phone: ph }));
      const res = await PortOne.requestIssueBillingKey({
        storeId: STORE_ID, channelKey: CHANNEL_KEY, billingKeyMethod: "CARD",
        issueId: `pfi${Date.now()}`, issueName: `포스트핏 ${PLANS[pick].name} 정기결제`,
        displayAmount: PLANS[pick].price, currency: "KRW",
        customer: { fullName: nm, phoneNumber: ph, email },
        offerPeriod: { interval: "1m" },
        redirectUrl: window.location.origin + window.location.pathname,
      });
      sessionStorage.removeItem(PENDING);
      if (!res || res.code || !res.billingKey) { setBusy(false); return setMsg({ ok: false, text: res?.message || "카드 등록을 끝내지 못했습니다." }); }
      await send({ action: "subscribe", plan: pick, billingKey: res.billingKey, name: nm, phone: ph });
    } catch (e) { setBusy(false); setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }); }
  };

  if (!bill.ready) return null;
  return (
    <Card className="mt-6" title="결제와 정기결제">
      {sub && sub.status !== "canceled" ? (
        <div className="text-sm leading-relaxed text-[#c8d3e0]">
          {active ? (
            <p><b className="text-[#eef4fb]">{PLANS[sub.plan].name}</b> 정기결제 중 · 매달 {won(PLANS[sub.plan].price)} · 다음 결제일 <b className="text-[#eef4fb]">{sub.nextPayAt}</b>{sub.card && ` · ${sub.card}`}</p>
          ) : (
            <p style={{ color: C.bad }}>카드 결제가 되지 않아 정기결제가 멈췄습니다. 계속 쓰려면 아래에서 요금제를 골라 카드를 다시 등록해 주세요.</p>
          )}
          {active && sub.failCount > 0 && <p className="mt-1" style={{ color: C.bad }}>이번 달 결제가 되지 않았습니다. 내일 다시 시도합니다. 카드를 바꾸려면 해지한 뒤 다시 등록해 주세요.</p>}
          {active && !askCancel && <button type="button" className="mt-3 text-[13px] text-[#8a99ad] underline" onClick={() => setAskCancel(true)}>정기결제 해지</button>}
          {active && askCancel && (
            <div className="mt-3 rounded-xl bg-[#0f1620] p-3.5 text-[13px]">
              <p>해지하면 더 결제되지 않습니다.{until ? ` ${until}까지는 지금 요금제를 그대로 쓸 수 있고, 그 뒤에는 무료 요금제로 바뀝니다.` : ""} 기록은 지워지지 않습니다.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={btnGhostCls} disabled={busy} onClick={() => send({ action: "cancel" })}>{busy ? "처리 중" : "해지하기"}</button>
                <button type="button" className={btnGhostCls} disabled={busy} onClick={() => setAskCancel(false)}>계속 쓰기</button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <p className="text-sm leading-relaxed text-[#c8d3e0]">아래에서 요금제를 고르면 카드를 등록하고 바로 시작합니다. 매달 같은 날 자동으로 결제되고, 이 화면에서 언제든지 해지할 수 있습니다.</p>
      )}

      {pick && (
        <div id="billing-form" className="mt-4 rounded-xl border border-[rgba(34,211,238,0.35)] bg-[rgba(34,211,238,0.06)] p-4">
          <p className="text-[15px] font-bold text-[#eef4fb]">{PLANS[pick].name} · 월 {won(PLANS[pick].price)} <span className="text-xs font-normal text-[#8a99ad]">부가세 포함</span></p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#c8d3e0]">
            {downgrade ? `지금은 결제하지 않습니다. ${until || "다음 결제일"}까지 지금 요금제를 쓰고, 그날부터 매달 ${won(PLANS[pick].price)}이 결제됩니다.`
              : !needCard ? "등록한 카드로 지금 결제합니다. 쓰던 요금제의 남은 날 값은 빼고 결제하며, 오늘부터 새로 한 달입니다."
              : mine === pick && until ? `지금은 결제하지 않고 카드만 등록합니다. ${until}부터 매달 ${won(PLANS[pick].price)}이 자동으로 결제됩니다.`
              : `오늘 ${won(PLANS[pick].price)}이 결제되고, 다음 달부터 같은 날 자동으로 결제됩니다. 체험이나 베타 혜택 기간이 남아 있어도 오늘부터 결제한 요금제가 적용됩니다.`}
          </p>
          {needCard && (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <input className={inputCls} value={name} maxLength={30} onChange={(e) => setName(e.target.value)} placeholder="카드 주인 이름" aria-label="카드 주인 이름" autoComplete="name" />
              <input className={inputCls} value={phone} maxLength={13} inputMode="numeric" onChange={(e) => setPhone(e.target.value)} placeholder="휴대폰 번호 (숫자만)" aria-label="휴대폰 번호" autoComplete="tel" />
            </div>
          )}
          <label className="mt-3 flex items-start gap-2 text-[13px] leading-relaxed text-[#c8d3e0]">
            <input type="checkbox" className="mt-1" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>매달 {won(PLANS[pick].price)}이 등록한 카드로 자동 결제되는 것과 <BcLink href="/blog-check/terms" className="underline">이용약관</BcLink>, <BcLink href="/blog-check/refund" className="underline">환불 규정</BcLink>에 동의합니다. 해지는 이 화면에서 언제든지 할 수 있습니다.</span>
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={btnCls} disabled={busy || !agree} onClick={submit}>{busy ? "처리 중" : downgrade ? "다음 결제부터 바꾸기" : needCard ? "카드 등록하고 시작하기" : "지금 결제하고 바꾸기"}</button>
            <button type="button" className={btnGhostCls} disabled={busy} onClick={() => bill.setPick(null)}>닫기</button>
          </div>
        </div>
      )}
      {msg && <p role="status" className="mt-3 text-sm" style={{ color: msg.ok ? C.good : C.bad }}>{msg.text}</p>}

      {bill.payments.length > 0 && (
        <details className="mt-4 text-[13px] text-[#8a99ad]">
          <summary className="cursor-pointer">결제 내역 {bill.payments.length}건</summary>
          <ul className="mt-2 space-y-1">
            {bill.payments.map((p, i) => <li key={i} className="flex justify-between gap-3 tabular-nums"><span>{p.date} · {PLANS[p.plan]?.name || p.plan}</span><span style={{ color: p.status === "paid" ? "#c8d3e0" : C.bad }}>{p.status === "paid" ? won(p.amount) : "결제 실패"}</span></li>)}
          </ul>
        </details>
      )}
    </Card>
  );
}
