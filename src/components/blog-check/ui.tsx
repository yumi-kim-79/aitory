"use client";

import { createContext, ReactNode, useCallback, useContext, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import type { PlanState } from "@/lib/blog-check/plans";

export const C = { cyan: "#22d3ee", good: "#34d399", warn: "#fbbf24", bad: "#fb7185", dim: "#8a99ad", faint: "#56657a", line: "rgba(138,153,173,0.18)", soft: "#1a2333" };
export const scoreColor = (v: number) => (v >= 90 ? C.good : v >= 70 ? C.cyan : v >= 60 ? C.warn : C.bad);

/** 관리자 토큰을 붙여 blog-check API를 부른다. */
/** 지금 로그인한 사람의 블로그 진단 권한. 레이아웃이 채워 준다. */
export interface AccessInfo { access: boolean; admin: boolean; limits?: Record<string, number> | null; used?: Record<string, number> | null; plan?: PlanState | null }
export const AccessContext = createContext<AccessInfo>({ access: false, admin: false });
export const useAccess = () => useContext(AccessContext);

export function useApi() {
  const { getIdToken } = useAuth();
  return useCallback(
    async (path: string, init?: { method?: string; body?: unknown }) => {
      const token = await getIdToken();
      return fetch(path, {
        method: init?.method || (init?.body ? "POST" : "GET"),
        headers: { Authorization: `Bearer ${token}`, ...(init?.body ? { "Content-Type": "application/json" } : {}) },
        body: init?.body ? JSON.stringify(init.body) : undefined,
      });
    },
    [getIdToken],
  );
}

export function Card({ title, right, children, className = "" }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-[rgba(138,153,173,0.18)] bg-[#131b28] p-5 ${className}`}>
      {(title || right) && (
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="text-[15px] font-bold text-[#eef4fb]">{title}</h3>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-[rgba(138,153,173,0.24)] px-4 py-6 text-center text-sm text-[#8a99ad]">{children}</p>;
}

export function GradeBadge({ grade, score }: { grade: string; score?: number }) {
  const col = grade.startsWith("A") || grade === "S" ? C.good : grade.startsWith("B") ? C.cyan : C.warn;
  return (
    <span className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-bold" style={{ color: col, background: `${col}22` }}>
      {grade}
      {score != null && <span className="font-medium opacity-80">{score}</span>}
    </span>
  );
}

/** 반원 게이지 */
export function Gauge({ value, grade, note, size = 220 }: { value: number; grade?: string; note?: string; size?: number }) {
  const r = 84, cx = 100, cy = 100;
  const a = Math.PI * (1 - Math.max(0, Math.min(100, value)) / 100);
  const x = cx + r * Math.cos(a), y = cy - r * Math.sin(a);
  return (
    <svg viewBox="0 0 200 122" style={{ width: "100%", maxWidth: size }} role="img" aria-label={`${value}점${grade ? `, ${grade}등급` : ""}`}>
      <path d={`M16 100 A84 84 0 0 1 184 100`} fill="none" stroke={C.soft} strokeWidth="16" strokeLinecap="round" />
      {value > 0 && <path d={`M16 100 A84 84 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}`} fill="none" stroke={scoreColor(value)} strokeWidth="16" strokeLinecap="round" />}
      <text x="100" y="84" textAnchor="middle" fontSize="36" fontWeight="800" fill="#eef4fb">{value}</text>
      <text x="100" y="106" textAnchor="middle" fontSize="13" fontWeight="700" fill={C.dim}>{grade ? `${grade}등급` : ""}{note ? ` · ${note}` : ""}</text>
    </svg>
  );
}

/** 레이더 차트. sets의 v는 0~1 */
export function Radar({ labels, sets }: { labels: string[]; sets: { v: number[]; color: string; dash?: boolean }[] }) {
  const W = 300, H = 260, cx = 150, cy = 132, R = 88, n = labels.length;
  const pt = (i: number, f: number) => {
    const ang = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return `${(cx + R * f * Math.cos(ang)).toFixed(1)},${(cy + R * f * Math.sin(ang)).toFixed(1)}`;
  };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", maxWidth: 340, display: "block", margin: "0 auto" }} role="img" aria-label="항목별 달성률">
      {[0.25, 0.5, 0.75, 1].map((f) => <polygon key={f} points={labels.map((_, i) => pt(i, f)).join(" ")} fill="none" stroke={C.line} />)}
      {labels.map((l, i) => {
        const [lx, ly] = pt(i, 1.27).split(",").map(Number);
        const [ex, ey] = pt(i, 1).split(",");
        return (
          <g key={l}>
            <line x1={cx} y1={cy} x2={ex} y2={ey} stroke={C.line} />
            <text x={lx} y={ly + 4} textAnchor="middle" fontSize="12" fontWeight="600" fill="#c8d3e0">{l}</text>
          </g>
        );
      })}
      {sets.map((s, k) => (
        <polygon key={k} points={s.v.map((f, i) => pt(i, Math.max(0.03, Math.min(1, f)))).join(" ")} fill={s.color} fillOpacity={s.dash ? 0.08 : 0.22} stroke={s.color} strokeWidth="2" strokeDasharray={s.dash ? "5 4" : undefined} />
      ))}
    </svg>
  );
}

export function Bar({ label, got, max, right }: { label: string; got: number | null; max: number; right?: ReactNode }) {
  const p = got == null ? 0 : (got / max) * 100;
  return (
    <div className="grid grid-cols-[minmax(0,7.5em)_minmax(0,1fr)_auto] items-center gap-3 py-1.5 text-sm">
      <span className="text-[#c8d3e0]">{label}</span>
      <div className="h-2.5 overflow-hidden rounded-full bg-[#1a2333]">
        <div className="h-full rounded-full" style={{ width: `${p}%`, background: got == null ? "transparent" : scoreColor(p) }} />
      </div>
      <span className="min-w-[4.5em] text-right font-semibold tabular-nums text-[#eef4fb]">{right ?? (got == null ? "–" : `${got} / ${max}`)}</span>
    </div>
  );
}

export const inputCls = "w-full rounded-xl border border-[rgba(138,153,173,0.24)] bg-[#0f1620] px-3.5 py-2.5 text-[15px] text-[#eef4fb] outline-none focus:border-[#22d3ee]";
export const btnCls = "inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#22d3ee] px-5 text-[15px] font-bold text-[#04141a] transition-colors hover:bg-[#67e8f9] disabled:cursor-wait disabled:opacity-50";
export const btnGhostCls = "inline-flex min-h-[40px] items-center justify-center rounded-xl border border-[rgba(138,153,173,0.28)] px-4 text-sm font-semibold text-[#eef4fb] transition-colors hover:border-[#22d3ee] disabled:opacity-50";

/**
 * 메이트 선정 시기 안내. 네이버는 선정 달의 두 달 전 인용수를 기준으로 삼는다
 * (2026-12 선정이 10월 인용수 기준인 것을 네이버 자료에서 확인).
 */
export function SelectionTiming({ className = "" }: { className?: string }) {
  const [m] = useState(() => new Date(Date.now() + 9 * 3600000).getUTCMonth() + 1); // 한국 시간 기준 이번 달
  const mo = (n: number) => `${((n - 1 + 12) % 12) + 1}월`;
  return (
    <div id="selection-timing" className={`rounded-xl border border-[rgba(34,211,238,0.24)] bg-[rgba(34,211,238,0.06)] p-4 text-[13px] leading-relaxed text-[#c8d3e0] ${className}`}>
      <p className="font-bold text-[#eef4fb]">메이트는 두 달 전 인용수로 정해집니다</p>
      <ul className="mt-1.5 space-y-1">
        <li>이번 {mo(m)} 선정은 <b className="text-[#eef4fb]">{mo(m - 2)}</b> 인용수가 기준이었습니다.</li>
        <li>다음 {mo(m + 1)} 선정은 <b className="text-[#eef4fb]">{mo(m - 1)}</b> 인용수가 기준이라 이미 집계가 끝났습니다.</li>
        <li>지금 쌓는 <b className="text-[#22d3ee]">{mo(m)} 인용수는 {mo(m + 2)} 선정</b>에 반영됩니다. 이번 달 글이 두 달 뒤 결과를 정합니다.</li>
      </ul>
      <p className="mt-1.5 text-xs text-[#56657a]">12월 선정 자료에서 확인한 방식이며, 네이버가 기준을 바꿀 수 있습니다.</p>
    </div>
  );
}
