// 블로그 플랫폼 구분. 주소를 보고 어느 플랫폼인지, 글 목록(RSS)을 어디서 읽는지 정한다.
// 네이버는 지금까지의 전용 읽기(naver-blog.ts)를 그대로 쓰고, 나머지는 공개 RSS와 공개 글 화면으로 읽는다.
import { parseBlogId } from "./rss";

export type PlatformKey = "naver" | "tistory" | "wordpress" | "brunch" | "velog" | "medium" | "blogger" | "web";

export interface PlatformInfo {
  key: PlatformKey;
  label: string;
  /** 글이 주로 검색되는 곳. 채점 기준(네이버 기준·구글 기준)을 고를 때 쓴다. */
  engine: "naver" | "google";
  /** 블로그 분석(글 목록 읽기)을 지원하는지 */
  analyze: boolean;
  /** 주소 넣는 칸에 보여 줄 예 */
  example: string;
}

export const PLATFORMS: Record<PlatformKey, PlatformInfo> = {
  naver: { key: "naver", label: "네이버 블로그", engine: "naver", analyze: true, example: "blog.naver.com/아이디" },
  tistory: { key: "tistory", label: "티스토리", engine: "google", analyze: true, example: "이름.tistory.com" },
  wordpress: { key: "wordpress", label: "워드프레스", engine: "google", analyze: true, example: "내사이트.com" },
  brunch: { key: "brunch", label: "브런치", engine: "google", analyze: false, example: "brunch.co.kr/@아이디" },
  velog: { key: "velog", label: "벨로그", engine: "google", analyze: false, example: "velog.io/@아이디" },
  medium: { key: "medium", label: "미디엄", engine: "google", analyze: false, example: "medium.com/@아이디" },
  blogger: { key: "blogger", label: "블로거", engine: "google", analyze: false, example: "이름.blogspot.com" },
  web: { key: "web", label: "그 밖의 블로그", engine: "google", analyze: true, example: "내사이트.com" },
};
export const platformLabel = (k?: string) => PLATFORMS[(k as PlatformKey) || "naver"]?.label || "블로그";

export interface BlogRef {
  platform: PlatformKey;
  /** 플랫폼 안에서의 이름(네이버 아이디, 티스토리 이름, 그 밖에는 도메인) */
  id: string;
  /** 저장할 때 쓰는 열쇠. 네이버는 아이디 그대로(지금까지의 기록과 이어진다), 나머지는 "플랫폼~이름" */
  storeId: string;
  home: string;
  /** 먼저 읽어 볼 RSS 주소 후보 */
  feeds: string[];
}

const toUrl = (s: string): URL | null => { try { return new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; } };
const safeId = (s: string) => s.toLowerCase().replace(/[^a-z0-9가-힣._-]/g, "-").slice(0, 80);
const ref = (platform: PlatformKey, id: string, home: string, feeds: string[]): BlogRef => ({ platform, id, storeId: platform === "naver" ? id : `${platform}~${safeId(id)}`, home, feeds });
const naverRef = (id: string) => ref("naver", id, `https://blog.naver.com/${id}`, [`https://rss.blog.naver.com/${id}.xml`]);

/** 저장 열쇠가 네이버 블로그 것인지 */
export const isNaverStoreId = (storeId: string) => !storeId.includes("~");
export const platformOfStoreId = (storeId: string): PlatformKey => (isNaverStoreId(storeId) ? "naver" : ((storeId.split("~")[0] as PlatformKey) in PLATFORMS ? (storeId.split("~")[0] as PlatformKey) : "web"));

/** 입력값(아이디·블로그 주소·글 주소)에서 블로그를 알아낸다. 아이디만 넣으면 네이버 블로그로 본다. */
export function detectBlog(input: string): BlogRef | null {
  const s = input.trim();
  if (!s) return null;
  if (/^[A-Za-z0-9_-]{3,30}$/.test(s)) return naverRef(s);
  const u = toUrl(s);
  if (!u || !u.hostname.includes(".")) return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const seg = u.pathname.split("/").filter(Boolean);
  const origin = `https://${host}`;

  if (/(^|\.)naver\.com$/.test(host) || host === "naver.me") { const id = parseBlogId(s); return id ? naverRef(id) : null; }
  if (host.endsWith(".blog.me")) return naverRef(host.split(".")[0]);
  if (host.endsWith(".tistory.com")) { const id = host.split(".")[0]; if (id === "www" || id === "notice-en") return null; return ref("tistory", id, origin, [`${origin}/rss`]); }
  if (host === "brunch.co.kr") { const id = seg[0]?.startsWith("@") ? seg[0].slice(1) : ""; return id ? ref("brunch", id, `${origin}/@${id}`, []) : null; }
  if (host === "velog.io") { const id = seg[0]?.startsWith("@") ? seg[0].slice(1) : ""; return id ? ref("velog", id, `${origin}/@${id}`, [`https://v2.velog.io/rss/@${id}`, `https://v2.velog.io/rss/${id}`]) : null; }
  if (host === "medium.com") { const id = seg[0] || ""; return id ? ref("medium", id.replace(/^@/, ""), `${origin}/${id}`, [`${origin}/feed/${id}`]) : null; }
  if (host.endsWith(".medium.com")) return ref("medium", host.split(".")[0], origin, [`${origin}/feed`]);
  if (host.endsWith(".blogspot.com")) return ref("blogger", host.split(".")[0], origin, [`${origin}/feeds/posts/default?alt=rss&max-results=50`]);
  if (host.endsWith(".wordpress.com")) return ref("wordpress", host.split(".")[0], origin, [`${origin}/feed/`]);
  // 자기 도메인: 워드프레스인지 티스토리인지는 첫 화면을 읽어 봐야 안다(refinePlatform)
  const sub = seg.length && !/\.[a-z0-9]{2,5}$/i.test(seg[seg.length - 1]) && seg.length === 1 ? `${origin}/${seg[0]}` : "";
  const bases = sub ? [sub, origin] : [origin];
  return ref("web", sub ? `${host}/${seg[0]}` : host, sub || origin, bases.flatMap((b) => [`${b}/feed/`, `${b}/rss`]).concat([`${origin}/rss.xml`, `${origin}/atom.xml`, `${origin}/feed.xml`, `${origin}/index.xml`]));
}

/** 첫 화면(또는 글 화면) 내용을 보고 자기 도메인 블로그가 워드프레스인지 티스토리인지 가린다. */
export function refinePlatform(html: string, fallback: PlatformKey = "web"): PlatformKey {
  if (fallback !== "web") return fallback;
  if (/api\.w\.org|\/wp-content\/|\/wp-includes\/|<meta name="generator" content="WordPress/i.test(html)) return "wordpress";
  if (/tistory1?\.daumcdn\.net|t1\.daumcdn\.net\/tistory|window\.T\.config|TistoryBlog|tt_article_useless_p_margin/i.test(html)) return "tistory";
  if (/<meta[^>]+content=["']blogger["']|www\.blogger\.com\/static/i.test(html)) return "blogger";
  return "web";
}

/** 첫 화면에 적힌 RSS 주소를 찾는다. */
export function feedsInHtml(html: string, base: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    if (!/rel=["']?alternate/i.test(tag) || !/application\/(rss|atom)\+xml/i.test(tag)) continue;
    if (/comments/i.test(tag)) continue;
    const href = tag.match(/href=["']([^"']+)["']/i)?.[1];
    if (!href) continue;
    try { out.push(new URL(href.replace(/&amp;/g, "&"), base).toString()); } catch { /* 건너뜀 */ }
  }
  return [...new Set(out)];
}

/** 글 주소에서 저장용 글 열쇠를 만든다. 숫자 주소(/123)는 그 숫자, 아니면 주소를 줄인 값. */
export function postKeyOf(url: string): string {
  const u = toUrl(url);
  if (!u) return "";
  const path = decodeURIComponent(u.pathname.replace(/\/+$/, "")).replace(/^\/m\//, "/");
  const num = path.match(/^\/(?:entry\/)?(\d{1,12})$/)?.[1];
  if (num) return num;
  const key = `${u.hostname.replace(/^www\./, "")}${path}${u.searchParams.get("p") ? `?p=${u.searchParams.get("p")}` : ""}`;
  let h1 = 0x811c9dc5, h2 = 5381;
  for (let i = 0; i < key.length; i++) { const c = key.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619) >>> 0; h2 = (Math.imul(h2, 33) + c) >>> 0; }
  return `u${h1.toString(36)}${h2.toString(36)}`;
}
