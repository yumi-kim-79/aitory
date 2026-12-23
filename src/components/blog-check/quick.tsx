"use client";

// 입력을 줄이는 부품: 한 번 눌러 붙여넣기, 추천·최근 검색어 고르기, 내 최근 글 고르기.
import { useEffect, useState } from "react";
import { useApi } from "@/components/blog-check/ui";
import { useMyBlog } from "@/components/blog-check/my-blog";

const REC_KEY = "postfit-rec-keywords";
const RECENT_KEY = "postfit-recent-posts";
const RECENT_TTL = 3 * 3600000;
export const quickChipCls = "max-w-[240px] truncate rounded-lg border border-[rgba(138,153,173,0.28)] px-2.5 py-1.5 text-xs font-semibold text-[#eef4fb] transition-colors hover:border-[#22d3ee] hover:text-[#22d3ee] disabled:cursor-not-allowed disabled:opacity-50";

/** 맞춤 추천에서 나온 검색어를 이 브라우저에 남겨, 다른 화면에서 눌러서 고르게 한다. */
export function rememberRecKeywords(list: string[]) {
  try { localStorage.setItem(REC_KEY, JSON.stringify([...new Set(list.map((k) => k.trim()).filter(Boolean))].slice(0, 12))); } catch { /* 무시 */ }
}
const readRec = (): string[] => {
  try { const v = JSON.parse(localStorage.getItem(REC_KEY) || "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []; } catch { return []; }
};

/** 복사해 둔 내용을 한 번 눌러 넣는다. 브라우저가 막으면 직접 붙이는 방법을 알려 준다. */
export function PasteButton({ onPaste, label = "붙여넣기", className = "", disabled = false }: { onPaste: (text: string) => void; label?: string; className?: string; disabled?: boolean }) {
  const [msg, setMsg] = useState("");
  const click = async () => {
    let note = "";
    try {
      const t = await navigator.clipboard.readText();
      if (t.trim()) onPaste(t); else note = "복사해 둔 내용이 없습니다.";
    } catch { note = "브라우저가 붙여넣기를 막았습니다. 칸을 누르고 Ctrl+V(맥은 ⌘V)로 붙여 주세요."; }
    setMsg(note);
    if (note) setTimeout(() => setMsg(""), 5000);
  };
  return (
    <span className={`inline-flex flex-wrap items-center gap-2 ${className}`}>
      <button type="button" className={quickChipCls + " !border-[rgba(34,211,238,0.45)] !text-[#22d3ee]"} onClick={click} disabled={disabled}>{label}</button>
      {msg && <span role="status" className="text-xs text-[#fbbf24]">{msg}</span>}
    </span>
  );
}

/** 맞춤 추천 검색어와 최근에 조회한 검색어. 추천이 앞에 온다. */
export function useKeywordIdeas(max = 8) {
  const api = useApi();
  const [list, setList] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    (async () => {
      const rec = readRec();
      let recent: string[] = [];
      try {
        const j = await (await api("/api/blog-check/keyword")).json();
        recent = ((j.history || []) as { keyword?: string }[]).map((h) => h.keyword || "").filter(Boolean);
      } catch { /* 기록 없이도 추천만으로 보여 준다 */ }
      if (alive) setList([...new Set([...rec, ...recent])].slice(0, max));
    })();
    return () => { alive = false; };
  }, [api, max]);
  return list;
}

/** 검색어를 직접 치지 않고 눌러서 고르는 줄. 고를 것이 없으면 아무것도 그리지 않는다. */
export function KeywordChips({ onPick, label = "눌러서 넣기", className = "", disabled = false, max = 8 }: { onPick: (keyword: string) => void; label?: string; className?: string; disabled?: boolean; max?: number }) {
  const list = useKeywordIdeas(max);
  if (!list.length) return null;
  return (
    <div className={`flex flex-wrap items-center gap-1.5 text-xs text-[#8a99ad] ${className}`}>
      <span className="mr-0.5">{label}</span>
      {list.map((k) => <button key={k} type="button" className={quickChipCls} disabled={disabled} onClick={() => onPick(k)}>{k}</button>)}
    </div>
  );
}

export interface RecentPost { url: string; title: string; publishedAt?: string }
/** 내 블로그의 최근 글 목록. 세 시간 동안은 이 브라우저에 남겨 둔 것을 쓴다. */
export function useRecentPosts() {
  const api = useApi();
  const my = useMyBlog();
  const [posts, setPosts] = useState<RecentPost[]>([]);
  const blog = my.loaded ? my.blog.trim() : "";
  useEffect(() => {
    if (!blog) return;
    let alive = true;
    (async () => {
      try {
        const c = JSON.parse(localStorage.getItem(RECENT_KEY) || "null");
        if (c && c.blog === blog && Date.now() - c.at < RECENT_TTL && Array.isArray(c.posts) && c.posts.length) { if (alive) setPosts(c.posts); return; }
      } catch { /* 새로 읽는다 */ }
      try {
        const r = await api(`/api/blog-check/my-posts?blog=${encodeURIComponent(blog)}`);
        const j = await r.json();
        if (!r.ok || !Array.isArray(j.recent)) return;
        const list: RecentPost[] = (j.recent as RecentPost[]).map((p) => ({ url: p.url, title: p.title, publishedAt: p.publishedAt }));
        try { localStorage.setItem(RECENT_KEY, JSON.stringify({ blog, at: Date.now(), posts: list })); } catch { /* 무시 */ }
        if (alive) setPosts(list);
      } catch { /* 목록 없이도 주소를 넣어 쓸 수 있다 */ }
    })();
    return () => { alive = false; };
  }, [api, blog]);
  return { posts, blog };
}

/** 내 최근 글을 눌러서 고르는 줄. 글 주소를 찾아 복사해 올 필요가 없다. */
export function PostChips({ onPick, label = "내 최근 글에서 고르기", className = "", disabled = false, max = 5 }: { onPick: (post: RecentPost) => void; label?: string; className?: string; disabled?: boolean; max?: number }) {
  const { posts } = useRecentPosts();
  if (!posts.length) return null;
  return (
    <div className={`flex flex-wrap items-center gap-1.5 text-xs text-[#8a99ad] ${className}`}>
      <span className="mr-0.5">{label}</span>
      {posts.slice(0, max).map((p) => <button key={p.url} type="button" title={p.title} className={quickChipCls} disabled={disabled} onClick={() => onPick(p)}>{p.title}</button>)}
    </div>
  );
}
