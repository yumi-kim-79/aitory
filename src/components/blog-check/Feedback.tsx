"use client";

import { useEffect, useRef, useState } from "react";
import { btnCls, inputCls, useApi } from "@/components/blog-check/ui";

const KINDS: [string, string][] = [["bug", "불편해요"], ["idea", "이런 게 있으면"], ["good", "좋아요"]];

/**
 * 어느 화면에서든 오른쪽 아래 버튼으로 의견을 보낸다. 종류를 누르고 한 줄만 적으면 되고,
 * 보고 있던 화면 주소는 자동으로 함께 간다(무엇을 하다 막혔는지 따로 적지 않아도 되게).
 */
export default function Feedback() {
  const api = useApi();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState("bug");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [sent, setSent] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (open && !sent) box.current?.focus(); }, [open, sent]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);

  const send = async () => {
    if (busy || text.trim().length < 2) return;
    setBusy(true); setMsg("");
    try {
      const r = await api("/api/blog-check/feedback", { body: { text, kind, path: window.location.pathname + window.location.search } });
      const j = await r.json();
      if (r.ok) { setSent(true); setText(""); } else setMsg(j.error || "보내지 못했습니다. 잠시 뒤 다시 해 주세요.");
    } catch { setMsg("보내지 못했습니다. 잠시 뒤 다시 해 주세요."); }
    setBusy(false);
  };

  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2 print:hidden sm:bottom-6 sm:right-6">
      {open && (
        <div id="feedback-panel" role="dialog" aria-label="의견 보내기" className="w-[min(92vw,360px)] rounded-2xl border border-[rgba(138,153,173,0.28)] bg-[#131b28] p-4 shadow-2xl">
          {sent ? (
            <div className="py-3 text-center">
              <p className="text-[15px] font-bold text-[#34d399]">잘 받았습니다. 고맙습니다.</p>
              <p className="mt-1.5 text-[13px] leading-relaxed text-[#8a99ad]">보내 주신 의견은 고칠 때 하나씩 확인합니다.</p>
              <div className="mt-3 flex justify-center gap-4 text-sm">
                <button type="button" className="font-semibold text-[#22d3ee] underline" onClick={() => setSent(false)}>하나 더 보내기</button>
                <button type="button" className="text-[#8a99ad] hover:text-[#eef4fb]" onClick={() => { setOpen(false); setSent(false); }}>닫기</button>
              </div>
            </div>
          ) : (
            <>
              <p className="text-[15px] font-bold text-[#eef4fb]">의견 보내기</p>
              <div className="mt-2.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label="의견 종류">
                {KINDS.map(([k, label]) => (
                  <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
                    className={`min-h-[36px] rounded-full px-3.5 text-[13px] font-semibold transition-colors ${kind === k ? "bg-[rgba(34,211,238,0.16)] text-[#22d3ee]" : "bg-[#0f1620] text-[#8a99ad] hover:text-[#eef4fb]"}`}>{label}</button>
                ))}
              </div>
              <textarea id="feedback-text" ref={box} rows={4} maxLength={1000} className={`${inputCls} mt-2.5 !text-sm`} value={text} onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send(); }}
                placeholder="한 줄이면 충분합니다. 예: 글 주소를 넣었는데 결과가 안 나와요" aria-label="의견" />
              <p className="mt-1.5 text-xs leading-relaxed text-[#56657a]">지금 보고 있는 화면의 주소가 함께 전달됩니다.</p>
              {msg && <p className="mt-1.5 text-[13px] text-[#fb7185]" role="alert">{msg}</p>}
              <div className="mt-2.5 flex items-center justify-end gap-3">
                <button type="button" className="text-sm text-[#8a99ad] hover:text-[#eef4fb]" onClick={() => setOpen(false)}>닫기</button>
                <button id="feedback-send" type="button" className={`${btnCls} !min-h-[40px] !px-4 !text-sm`} disabled={busy || text.trim().length < 2} onClick={send}>{busy ? "보내는 중" : "보내기"}</button>
              </div>
            </>
          )}
        </div>
      )}
      <button id="feedback-open" type="button" aria-expanded={open} aria-controls="feedback-panel" onClick={() => setOpen((v) => !v)}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[rgba(34,211,238,0.5)] bg-[#131b28] px-4 text-sm font-bold text-[#22d3ee] shadow-lg transition-colors hover:bg-[#1a2333]">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M21 11.5a8.4 8.4 0 0 1-8.5 8.5 8.6 8.6 0 0 1-3.9-.9L3 21l1.9-5.6A8.4 8.4 0 0 1 4 11.5 8.5 8.5 0 0 1 12.5 3 8.4 8.4 0 0 1 21 11.5z" /></svg>
        의견 보내기
      </button>
    </div>
  );
}
