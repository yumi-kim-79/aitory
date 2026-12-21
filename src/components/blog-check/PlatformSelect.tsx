"use client";

import { useEffect } from "react";
import { PLATFORMS, PlatformKey, platformLabel } from "@/lib/blog-check/platforms";
import type { SeoCheck, SeoState } from "@/lib/blog-check/seo-check";
import { C, Card, inputCls } from "@/components/blog-check/ui";

const KEY = "postfit-platform";
/** 고르는 칸에 보여 줄 플랫폼(1단계: 네이버, 티스토리, 워드프레스, 그 밖) */
export const PLATFORM_CHOICES: PlatformKey[] = ["naver", "tistory", "wordpress", "web"];

/** 마지막에 고른 플랫폼을 이 브라우저에 기억해 두었다가 다음에 그대로 쓴다. */
export function useRememberedPlatform(platform: string, setPlatform: (p: PlatformKey) => void) {
  useEffect(() => {
    try { const p = localStorage.getItem(KEY); if (p && p in PLATFORMS) setPlatform(p as PlatformKey); } catch { /* 무시 */ }
  }, [setPlatform]);
  useEffect(() => {
    try { if (platform && platform !== "naver") localStorage.setItem(KEY, platform); else localStorage.removeItem(KEY); } catch { /* 무시 */ }
  }, [platform]);
}

/** 글을 올리는 곳 고르기. 네이버가 아니면 구글 기준 점검이 함께 나온다. */
export default function PlatformSelect({ id, value, onChange, className = "" }: { id: string; value: string; onChange: (p: PlatformKey) => void; className?: string }) {
  return (
    <select id={id} className={`${inputCls} ${className}`} value={value} onChange={(e) => onChange(e.target.value as PlatformKey)} aria-label="글을 올리는 곳">
      {PLATFORM_CHOICES.map((k) => <option key={k} value={k}>{PLATFORMS[k].label}</option>)}
    </select>
  );
}

const MARK: Record<SeoState, [string, string, string]> = { ok: ["✓", C.good, "좋음"], warn: ["!", C.warn, "보완"], bad: ["✕", C.bad, "고치기"], info: ["·", C.dim, "참고"] };

/** 구글 기준 점검 결과. 네이버 밖의 글(티스토리, 워드프레스 등)을 진단할 때 나온다. */
export function SeoCard({ seo, platform }: { seo: SeoCheck; platform?: string }) {
  return (
    <Card title="구글 기준 점검" right={<span className="text-xs tabular-nums text-[#8a99ad]">{seo.ok} / {seo.total} 통과</span>}>
      <p id="seo-note" className="mb-3 text-xs text-[#8a99ad]">
        {platformLabel(platform)} 글은 주로 구글과 다음 검색으로 읽힙니다. 위 점수는 글 내용(경험, 구체성, 읽기 편함)을 본 것이고, 여기서는 검색 결과에 어떻게 보이는지를 봅니다.
        {!seo.full && " 올린 글의 주소로 진단하면 요약문, 사진 설명글, 링크까지 확인합니다."}
      </p>
      <ul id="seo-list" className="divide-y divide-[rgba(138,153,173,0.12)]">
        {seo.items.map((it) => {
          const [mark, color, word] = MARK[it.state];
          return (
            <li key={it.key} className="flex gap-3 py-2.5 text-sm">
              <span aria-hidden className="mt-0.5 flex h-5 w-5 flex-none items-center justify-center rounded-full text-xs font-bold" style={{ color, border: `1px solid ${color}` }}>{mark}</span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-[#eef4fb]"><span>{it.label}<span className="sr-only"> ({word})</span></span><span className="text-xs tabular-nums" style={{ color }}>{it.value}</span></p>
                {it.fix && it.state !== "ok" && <p className="mt-1 text-xs leading-relaxed text-[#8a99ad]">{it.fix}</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
