"use client";

import { PLANS, type Plan } from "@/lib/blog-check/plans";
import { useEffect, useState } from "react";
import { btnCls, Card, Empty, inputCls, useAccess, useApi, PageHead } from "@/components/blog-check/ui";

interface Item { email: string; memo?: string; addedAt?: string; until?: string }
interface Grant { email: string; plan?: string; until?: string; memo?: string }

/** 베타 사용자 관리 (관리자 전용). 카카오톡 채널로 신청받은 이메일을 넣으면 그 계정이 블로그 진단을 쓸 수 있다. */
export default function BetaPage() {
  const api = useApi();
  const { admin } = useAccess();
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [memo, setMemo] = useState("");
  const [msg, setMsg] = useState("");
  const [grants, setGrants] = useState<Grant[]>([]);
  const [paid, setPaid] = useState(false);
  const [trials, setTrials] = useState(0);
  const [g, setG] = useState({ email: "", plan: "plus", months: "1", memo: "" });
  const [gMsg, setGMsg] = useState("");

  const load = async () => {
    try { const j = await (await api("/api/blog-check/beta")).json(); setItems(j.items || []); setOpen(!!j.open); } catch { /* 빈 목록으로 둔다 */ }
    try { const j = await (await api("/api/blog-check/plan")).json(); setGrants(j.items || []); setPaid(!!j.paidMode); setTrials(j.trials || 0); } catch { /* 빈 목록으로 둔다 */ }
  };
  const grant = async (email: string, plan: string, months: string, memo = "") => {
    setGMsg("");
    const r = await api("/api/blog-check/plan", { body: { email, plan, months: Number(months), memo } });
    const j = await r.json();
    setGMsg(r.ok ? (plan === "free" ? `${email}의 유료 요금제를 거뒀습니다.` : `${email}에게 ${PLANS[plan as Plan]?.name || plan}를 ${j.until}까지 줬습니다.`) : j.error || "처리하지 못했습니다.");
    if (r.ok) { setG({ email: "", plan: "plus", months: "1", memo: "" }); await load(); }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (admin) load(); }, [admin]);

  if (!admin) return <p className="py-20 text-center text-[#8a99ad]">관리자만 볼 수 있습니다.</p>;

  const add = async () => {
    setMsg("");
    const r = await api("/api/blog-check/beta", { body: { emails: text.split(/[\s,;]+/), memo } });
    const j = await r.json();
    setMsg(r.ok ? `${j.count}명을 추가했습니다.` : j.error || "추가에 실패했습니다.");
    if (r.ok) { setText(""); setMemo(""); await load(); }
  };
  const remove = async (email: string) => {
    await api(`/api/blog-check/beta?email=${encodeURIComponent(email)}`, { method: "DELETE" });
    await load();
  };

  return (
    <div>
      <PageHead title="베타 사용자" desc="여기에 넣은 이메일로 가입한 계정만 블로그 진단을 쓸 수 있습니다. 가입 전에 미리 넣어 두어도 됩니다. 혜택 기간은 추가한 날부터 3개월로 기록됩니다." />
      {open && <p className="mt-3 rounded-xl bg-[rgba(251,191,36,0.12)] px-4 py-3 text-sm text-[#fbbf24]">지금은 전체 공개 설정(BLOGCHECK_OPEN=1)이라 명단과 상관없이 로그인한 누구나 쓸 수 있습니다.</p>}
      <Card className="mt-5" title="추가">
        <textarea id="beta-emails" rows={4} className={inputCls} value={text} onChange={(e) => setText(e.target.value)} placeholder={"이메일을 한 줄에 하나씩 (가입할 때 쓰는 이메일)"} aria-label="추가할 이메일" />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <input className={`${inputCls} !w-64`} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="메모 (예: 카톡 신청 12/18)" aria-label="메모" />
          <button id="beta-add" type="button" className={btnCls} disabled={!text.trim()} onClick={add}>추가</button>
          {msg && <span className="text-sm text-[#c8d3e0]">{msg}</span>}
        </div>
      </Card>
      <Card className="mt-5" title={`명단 (${items.length}명)`}>
        {!items.length ? <Empty>아직 추가한 사용자가 없습니다.</Empty> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-sm">
            <thead><tr className="border-b border-[rgba(138,153,173,0.18)] text-left text-xs text-[#8a99ad]"><th className="py-2 font-medium">이메일</th><th className="px-2 font-medium">메모</th><th className="px-2 font-medium">추가한 날</th><th className="px-2 font-medium">혜택 종료</th><th className="px-2" /></tr></thead>
            <tbody>{items.map((x) => (
              <tr key={x.email} className="border-b border-[rgba(138,153,173,0.1)]">
                <td className="py-2.5 text-[#eef4fb]">{x.email}</td><td className="px-2 text-[#8a99ad]">{x.memo || ""}</td>
                <td className="px-2 text-[#8a99ad]">{x.addedAt ? new Date(x.addedAt).toLocaleDateString("ko-KR") : ""}</td><td className="px-2 text-[#8a99ad]">{x.until || ""}</td>
                <td className="px-2 text-right"><button type="button" className="text-xs text-[#fb7185] hover:underline" onClick={() => remove(x.email)}>빼기</button></td>
              </tr>
            ))}</tbody></table></div>
        )}
      </Card>
      <h2 className="mt-10 text-2xl font-bold text-[#eef4fb]">요금제</h2>
      <p className="mt-2 text-sm text-[#8a99ad]">결제를 확인한 뒤 이메일에 요금제와 기간을 넣습니다. 같은 요금제가 남아 있으면 그 끝에 이어 붙습니다.</p>
      <p className="mt-3 rounded-xl bg-[rgba(251,191,36,0.12)] px-4 py-3 text-sm text-[#fbbf24]">{paid ? `유료 결제가 열려 있습니다(BLOGCHECK_PAID=1). 요금제가 없는 사람은 14일 체험 뒤 무료 요금제가 됩니다. 체험을 시작한 사람 ${trials}명.` : "지금은 공개 기간입니다. BLOGCHECK_PAID=1 을 넣기 전까지는 모두에게 전 기능이 열려 있고, 아래 요금제는 그 뒤부터 적용됩니다."}</p>
      <Card className="mt-5" title="요금제 주기">
        <div className="flex flex-wrap items-center gap-3">
          <input id="plan-email" className={`${inputCls} !w-64`} value={g.email} onChange={(e) => setG({ ...g, email: e.target.value })} placeholder="이메일" aria-label="요금제를 줄 이메일" />
          <select id="plan-kind" className={`${inputCls} !w-32`} value={g.plan} onChange={(e) => setG({ ...g, plan: e.target.value })} aria-label="요금제"><option value="plus">플러스</option><option value="pro">프로</option><option value="ultra">울트라</option></select>
          <select id="plan-months" className={`${inputCls} !w-28`} value={g.months} onChange={(e) => setG({ ...g, months: e.target.value })} aria-label="기간">{["1", "3", "6", "12"].map((m) => <option key={m} value={m}>{m}개월</option>)}</select>
          <input className={`${inputCls} !w-56`} value={g.memo} onChange={(e) => setG({ ...g, memo: e.target.value })} placeholder="메모 (예: 2/3 입금 확인)" aria-label="메모" />
          <button id="plan-grant" type="button" className={btnCls} disabled={!g.email.trim()} onClick={() => grant(g.email, g.plan, g.months, g.memo)}>주기</button>
        </div>
        {gMsg && <p className="mt-3 text-sm text-[#c8d3e0]">{gMsg}</p>}
      </Card>
      <Card className="mt-5" title={`유료 요금제 사용자 (${grants.length}명)`}>
        {!grants.length ? <Empty>아직 유료 요금제를 준 사용자가 없습니다.</Empty> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-sm">
            <thead><tr className="border-b border-[rgba(138,153,173,0.18)] text-left text-xs text-[#8a99ad]"><th className="py-2 font-medium">이메일</th><th className="px-2 font-medium">요금제</th><th className="px-2 font-medium">끝나는 날</th><th className="px-2 font-medium">메모</th><th className="px-2" /></tr></thead>
            <tbody>{grants.map((x) => (
              <tr key={x.email} className="border-b border-[rgba(138,153,173,0.1)]">
                <td className="py-2.5 text-[#eef4fb]">{x.email}</td><td className="px-2 text-[#eef4fb]">{PLANS[x.plan as Plan]?.name || x.plan}</td><td className="px-2 text-[#8a99ad]">{x.until || ""}</td><td className="px-2 text-[#8a99ad]">{x.memo || ""}</td>
                <td className="px-2 text-right"><button type="button" className="text-xs text-[#fb7185] hover:underline" onClick={() => grant(x.email, "free", "1")}>거두기</button></td>
              </tr>
            ))}</tbody></table></div>
        )}
      </Card>
    </div>
  );
}
