"use client";

import { useCallback, useEffect, useState } from "react";
import { useApi } from "@/components/blog-check/ui";

export interface MyPrefs { blogId?: string; email?: string; weeklyMail?: boolean; autoWatch?: boolean; weeklyGoal?: number; citationsMonth?: number | null }

/**
 * 내 블로그와 내 설정. 서버에 저장한 값이 먼저고, 없으면 블로그 분석에서 마지막으로 넣은 아이디를 쓴다.
 * 여러 화면(메이트 준비도, 내 글 관리, 글쓰기 준비, 주간 리포트)이 같은 블로그를 쓰게 한다.
 */
export function useMyBlog() {
  const api = useApi();
  const [prefs, setPrefs] = useState<MyPrefs>({});
  const [blog, setBlog] = useState("");
  const [mailReady, setMailReady] = useState(false);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let alive = true;
    (async () => {
      let p: MyPrefs = {}, ready = false;
      try { const j = await (await api("/api/blog-check/prefs")).json(); p = j.prefs || {}; ready = !!j.mailReady; } catch { /* 설정 없이도 화면은 뜬다 */ }
      let id = p.blogId || "";
      if (!id) { try { id = JSON.parse(localStorage.getItem("blogcheck-blog") || "null")?.blog || ""; } catch { /* 무시 */ } }
      if (alive) { setPrefs(p); setMailReady(ready); setBlog(id); setLoaded(true); }
    })();
    return () => { alive = false; };
  }, [api]);
  const save = useCallback(async (patch: MyPrefs & { blog?: string }) => {
    const r = await api("/api/blog-check/prefs", { body: patch });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || "설정을 저장하지 못했습니다.");
    setPrefs(j.prefs || {});
    if (j.prefs?.blogId) setBlog(j.prefs.blogId);
    return j.prefs as MyPrefs;
  }, [api]);
  return { prefs, blog, setBlog, save, loaded, mailReady };
}

export const errBox = "mt-3 rounded-xl bg-[rgba(251,113,133,0.12)] px-4 py-3 text-sm text-[#fb7185]";
export const noteBox = "rounded-xl bg-[rgba(251,191,36,0.1)] px-4 py-3 text-[13px] leading-relaxed text-[#fbbf24]";
