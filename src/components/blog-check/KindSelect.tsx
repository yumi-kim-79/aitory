"use client";

import { useEffect } from "react";
import { DEFAULT_KIND, KIND_GROUPS, KINDS, kindOf } from "@/lib/blog-check/kinds";
import { inputCls } from "@/components/blog-check/ui";

const KEY = "postfit-kind";

/** 마지막에 고른 글 종류를 이 브라우저에 기억해 두었다가 다음에 그대로 쓴다. */
export function useRememberedKind(kind: string, setKind: (k: string) => void) {
  useEffect(() => {
    try { const k = localStorage.getItem(KEY); if (k && KINDS.some((x) => x.label === k)) setKind(k); } catch { /* 무시 */ }
  }, [setKind]);
  useEffect(() => {
    try { if (kind && kind !== DEFAULT_KIND) localStorage.setItem(KEY, kind); else localStorage.removeItem(KEY); } catch { /* 무시 */ }
  }, [kind]);
}

/** 글 종류 고르기. 종류에 따라 제목 길이, 사진 수, 순서 표현 같은 채점 기준이 달라진다. */
export default function KindSelect({ id, value, onChange, className = "" }: { id: string; value: string; onChange: (k: string) => void; className?: string }) {
  return (
    <select id={id} className={`${inputCls} ${className}`} value={value} onChange={(e) => onChange(e.target.value)} aria-label="글 종류" title={kindOf(value).hint}>
      {KIND_GROUPS.map((g) => (
        <optgroup key={g} label={g}>
          {KINDS.filter((k) => k.group === g).map((k) => <option key={k.label} value={k.label}>{k.label}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

/** 고른 글 종류가 무엇을 기준으로 채점하는지 한 줄로 알려 준다. */
export function KindHint({ kind }: { kind: string }) {
  const k = kindOf(kind);
  return <span>{k.hint}. 제목 {k.title[0]}자 이내, 사진 {k.photos[0]}장 이상, 소제목 {k.heads[0]}~{k.heads[1]}개를 기준으로 봅니다{k.order ? "" : ". 순서 표현은 보지 않습니다"}.</span>;
}
