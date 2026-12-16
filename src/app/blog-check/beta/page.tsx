"use client";

import { useEffect, useState } from "react";
import { btnCls, Card, Empty, inputCls, useAccess, useApi } from "@/components/blog-check/ui";

interface Item { email: string; memo?: string; addedAt?: string; until?: string }

/** 베타 사용자 관리 (관리자 전용). 카카오톡 채널로 신청받은 이메일을 넣으면 그 계정이 블로그 진단을 쓸 수 있다. */
export default function BetaPage() {
  const api = useApi();
  const { admin } = useAccess();
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [memo, setMemo] = useState("");
  const [msg, setMsg] = useState("");

  const load = async () => {
    try { const j = await (await api("/api/blog-check/beta")).json(); setItems(j.items || []); setOpen(!!j.open); } catch { /* 빈 목록으로 둔다 */ }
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
      <h1 className="mt-8 text-3xl font-bold text-[#eef4fb]">베타 사용자</h1>
      <p className="mt-2 text-sm text-[#8a99ad]">여기에 넣은 이메일로 가입한 계정만 블로그 진단을 쓸 수 있습니다. 가입 전에 미리 넣어 두어도 됩니다. 혜택 기간은 추가한 날부터 3개월로 기록됩니다.</p>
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
    </div>
  );
}
