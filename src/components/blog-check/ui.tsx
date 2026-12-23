"use client";

import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { QUOTA, unitOf, type PlanState, type QuotaKind } from "@/lib/blog-check/plans";

export const C = { cyan: "#22d3ee", good: "#34d399", warn: "#fbbf24", bad: "#fb7185", dim: "#8a99ad", faint: "#56657a", line: "rgba(138,153,173,0.18)", soft: "#1a2333" };
export const scoreColor = (v: number) => (v >= 90 ? C.good : v >= 70 ? C.cyan : v >= 60 ? C.warn : C.bad);

/** 관리자 토큰을 붙여 blog-check API를 부른다. */
/** 지금 로그인한 사람의 블로그 진단 권한. 레이아웃이 채워 준다. */
export interface AccessInfo { access: boolean; admin: boolean; limits?: Record<string, number> | null; used?: Record<string, number> | null; plan?: PlanState | null; /** 베타 테스터면 이용권이 끝나는 날 */ beta?: { until: string } | null }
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
  return <p className="rounded-xl border border-dashed border-[rgba(138,153,173,0.24)] px-4 py-7 text-center text-sm leading-relaxed text-[#8a99ad]">{children}</p>;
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

export const inputCls = "w-full rounded-xl border border-[rgba(138,153,173,0.24)] bg-[#0f1620] px-3.5 py-2.5 text-[15px] text-[#eef4fb] outline-none transition-colors placeholder:text-[#56657a] hover:border-[rgba(138,153,173,0.4)] focus:border-[#22d3ee]";
export const btnCls = "inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#22d3ee] px-5 text-[15px] font-bold text-[#04141a] transition-colors hover:bg-[#67e8f9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#67e8f9] active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50";
export const btnGhostCls = "inline-flex min-h-[40px] items-center justify-center rounded-xl border border-[rgba(138,153,173,0.28)] px-4 text-sm font-semibold text-[#eef4fb] transition-colors hover:border-[#22d3ee] hover:bg-[rgba(34,211,238,0.06)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22d3ee] disabled:cursor-not-allowed disabled:opacity-50";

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

/** 화면 맨 위의 제목과 한 줄 설명. 모든 메뉴가 같은 모양을 쓴다. */
export function PageHead({ title, desc, right }: { title: ReactNode; desc?: ReactNode; right?: ReactNode }) {
  return (
    <header className="mt-7 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-[#eef4fb] sm:text-[28px]">{title}</h1>
        {desc && <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#8a99ad]">{desc}</p>}
      </div>
      {right}
    </header>
  );
}

/** 화면 맨 위 입력 폼에 붙이는 상자 모양. */
export const panelCls = "rounded-2xl border border-[rgba(138,153,173,0.24)] bg-[#131b28] p-3 transition-colors focus-within:border-[rgba(34,211,238,0.55)] sm:p-4";

/** 주요 입력을 담는 상자. 화면에서 가장 먼저 눈에 들어오게 한다. foot에는 남은 횟수나 도움말을 둔다. */
export function InputPanel({ children, foot, className = "" }: { children: ReactNode; foot?: ReactNode; className?: string }) {
  return (
    <div className={`mt-5 ${panelCls} ${className}`}>
      {children}
      {foot && <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-xs text-[#8a99ad]">{foot}</div>}
    </div>
  );
}

/** 오늘(이번 달) 남은 횟수. 한도를 모르거나 관리자면 아무것도 그리지 않는다. */
export function QuotaLeft({ kind }: { kind: QuotaKind }) {
  const acc = useAccess();
  const max = acc.limits?.[kind];
  if (acc.admin || !max) return null;
  const left = Math.max(0, max - (acc.used?.[kind] ?? 0));
  return (
    <span>
      {QUOTA[kind].period === "day" ? "오늘" : "이번 달"} 남은 {QUOTA[kind].label}{" "}
      <b style={{ color: left === 0 ? C.bad : left <= Math.max(1, max * 0.2) ? C.warn : "#eef4fb" }}>{left}</b> / {max}{unitOf(kind)}
    </span>
  );
}

/** 결과가 아직 없을 때: 무엇이 나오는지 미리 알려 준다. */
export function Preview({ title, note, items, cols = 4 }: { title: ReactNode; note?: ReactNode; items: { label: string; desc: string }[]; cols?: 2 | 4 }) {
  return (
    <div className="rounded-2xl border border-dashed border-[rgba(138,153,173,0.28)] p-5 sm:p-6">
      <p className="text-[15px] font-bold text-[#eef4fb]">{title}</p>
      {note && <p className="mt-1 text-[13px] leading-relaxed text-[#8a99ad]">{note}</p>}
      <ul className={`mt-4 grid gap-3 sm:grid-cols-2 ${cols === 4 ? "lg:grid-cols-4" : ""}`}>
        {items.map((it, i) => (
          <li key={it.label} className="rounded-xl bg-[#131b28] p-4">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[rgba(34,211,238,0.14)] text-xs font-bold text-[#22d3ee]" aria-hidden>{i + 1}</span>
            <p className="mt-2 text-sm font-bold text-[#eef4fb]">{it.label}</p>
            <p className="mt-1 text-[13px] leading-relaxed text-[#8a99ad]">{it.desc}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 기다리는 동안 보여 주는 뼈대 줄. */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-[#1a2333] ${className}`} aria-hidden />;
}

/** 오래 걸리는 작업의 진행 안내. steps를 몇 초마다 차례로 보여 주고, 마지막 문구에서 멈춘다. */
export function Working({ steps, every = 4000, className = "" }: { steps: string[]; every?: number; className?: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((v) => Math.min(v + 1, steps.length - 1)), every);
    return () => clearInterval(t);
  }, [steps.length, every]);
  return (
    <div role="status" aria-live="polite" className={`rounded-2xl border border-[rgba(138,153,173,0.18)] bg-[#131b28] p-5 ${className}`}>
      <div className="flex items-center gap-3">
        <span className="h-5 w-5 flex-none animate-spin rounded-full border-2 border-[rgba(34,211,238,0.25)] border-t-[#22d3ee]" aria-hidden />
        <p className="text-sm font-semibold text-[#eef4fb]">{steps[i]}</p>
        {steps.length > 1 && <span className="ml-auto text-xs tabular-nums text-[#56657a]">{i + 1} / {steps.length}</span>}
      </div>
      {steps.length > 1 && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#1a2333]">
          <div className="h-full rounded-full bg-[#22d3ee] transition-[width] duration-700" style={{ width: `${((i + 1) / (steps.length + 1)) * 100}%` }} />
        </div>
      )}
      <div className="mt-4 grid gap-3 sm:grid-cols-3"><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /></div>
    </div>
  );
}

/** 화면 안 구역으로 건너뛰는 줄. 스크롤해도 위에 붙어 있다. */
export function SectionNav({ items }: { items: { id: string; label: string }[] }) {
  return (
    <nav aria-label="이 화면의 구역" className="sticky top-14 z-10 -mx-4 flex gap-1.5 overflow-x-auto border-b border-[rgba(138,153,173,0.14)] bg-[#0a0e14]/90 px-4 py-2 backdrop-blur">
      {items.map((it) => (
        <button key={it.id} type="button" onClick={() => document.getElementById(it.id)?.scrollIntoView({ behavior: "smooth", block: "start" })}
          className="min-h-[36px] flex-none rounded-full bg-[#131b28] px-3.5 text-[13px] font-semibold text-[#c8d3e0] transition-colors hover:bg-[#1a2333] hover:text-[#22d3ee]">{it.label}</button>
      ))}
    </nav>
  );
}
