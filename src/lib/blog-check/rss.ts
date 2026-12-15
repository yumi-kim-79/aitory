import { parseStringPromise } from "xml2js";

export interface RssPost {
  logNo: string;
  url: string;
  title: string;
  category: string;
  publishedAt: string; // ISO
  summary: string;
  tags: string[];
}
export interface RssBlog {
  blogId: string;
  title: string;
  description: string;
  posts: RssPost[];
}

/** 입력값(아이디 또는 주소)에서 네이버 블로그 아이디만 뽑는다. */
export function parseBlogId(input: string): string | null {
  const s = input.trim();
  const m = s.match(/(?:blog\.naver\.com\/|rss\.blog\.naver\.com\/|blogId=)([A-Za-z0-9_-]{3,30})/);
  if (m) return m[1].replace(/\.xml$/, "");
  if (/^[A-Za-z0-9_-]{3,30}$/.test(s)) return s;
  return null;
}
export function parseLogNo(url: string): string {
  return url.match(/(?:\/|logNo=)(\d{9,})/)?.[1] || "";
}

const text = (v: unknown): string => {
  if (Array.isArray(v)) return text(v[0]);
  if (v && typeof v === "object") return text((v as { _?: unknown })._ ?? "");
  return v == null ? "" : String(v);
};
const strip = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/** 네이버 블로그 공개 RSS를 가져온다. 보통 최근 50건만 준다. */
export async function fetchBlogRss(blogId: string): Promise<RssBlog> {
  const res = await fetch(`https://rss.blog.naver.com/${blogId}.xml`, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; AitoryBlogCheck/1.0)" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`RSS를 가져오지 못했습니다 (${res.status})`);
  const xml = await res.text();
  if (!xml.includes("<rss")) throw new Error("블로그를 찾지 못했습니다. 아이디를 확인하세요.");
  const doc = await parseStringPromise(xml, { trim: true });
  const ch = doc?.rss?.channel?.[0];
  if (!ch) throw new Error("RSS 형식을 읽지 못했습니다.");
  const posts: RssPost[] = (ch.item || []).map((it: Record<string, unknown>) => {
    const url = text(it.link).split("?")[0];
    const d = new Date(text(it.pubDate));
    return {
      logNo: parseLogNo(url) || parseLogNo(text(it.guid)),
      url,
      title: strip(text(it.title)),
      category: text(it.category),
      publishedAt: isNaN(d.getTime()) ? "" : d.toISOString(),
      summary: strip(text(it.description)),
      tags: text(it.tag).split(",").map((t) => t.trim()).filter(Boolean),
    };
  });
  return { blogId, title: strip(text(ch.title)), description: strip(text(ch.description)), posts };
}
