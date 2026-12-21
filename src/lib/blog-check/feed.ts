// 공개 RSS·Atom 읽기(네이버 밖). 글 목록과, 실려 있으면 본문까지 가져온다.
import { parseStringPromise } from "xml2js";
import type { RssPost } from "./rss";
import { safeFetch } from "./net";
import { BlogRef, PlatformKey, feedsInHtml, postKeyOf, refinePlatform } from "./platforms";
import { decodeEntities } from "./web-post";

export interface FeedPost extends RssPost {
  /** RSS에 실린 글 내용(HTML). 요약만 주는 블로그는 짧다. */
  html: string;
  /** 본문이 통째로 실렸는지 */
  full: boolean;
}
export interface FeedBlog { platform: PlatformKey; title: string; description: string; link: string; feedUrl: string; posts: FeedPost[] }

type Node = Record<string, unknown>;
const text = (v: unknown): string => {
  if (Array.isArray(v)) return text(v[0]);
  if (v && typeof v === "object") return text((v as { _?: unknown })._ ?? "");
  return v == null ? "" : String(v);
};
const plain = (s: string) => decodeEntities(s.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const iso = (s: string) => { const d = new Date(s); return s && !isNaN(d.getTime()) ? d.toISOString() : ""; };
const arr = (v: unknown): Node[] => (Array.isArray(v) ? (v as Node[]) : []);

function toPost(url: string, title: string, cats: string[], date: string, html: string, summaryIn: string, hasContent: boolean): FeedPost {
  const summaryText = plain(summaryIn || html);
  const full = hasContent ? plain(html).length >= 300 : /<(p|img|h[1-6]|div|br)\b/i.test(html) && plain(html).length >= 600;
  return { logNo: postKeyOf(url), url, title: plain(title), category: cats[0] || "", publishedAt: iso(date), summary: summaryText.slice(0, 300), tags: cats.slice(1, 12), html, full };
}

/** RSS 2.0 또는 Atom 내용을 읽는다. */
export async function parseFeed(xml: string): Promise<Omit<FeedBlog, "platform" | "feedUrl">> {
  const doc = (await parseStringPromise(xml, { trim: true, strict: false, normalizeTags: true })) as Node;
  const ch = arr((doc.rss as Node | undefined)?.channel)[0] || arr((arr(doc["rdf:rdf"] as unknown)[0] || (doc["rdf:rdf"] as Node) || {}).channel)[0];
  if (ch) {
    const items = arr(ch.item).length ? arr(ch.item) : arr((doc["rdf:rdf"] as Node | undefined)?.item);
    const posts = items.map((it) => {
      const url = (text(it.link) || text(it.guid)).trim();
      const content = text(it["content:encoded"]);
      const desc = text(it.description);
      const cats = arr(it.category).map((c) => plain(text(c))).filter(Boolean);
      return toPost(url, text(it.title), cats, text(it.pubdate) || text(it["dc:date"]), content || desc, desc, !!content);
    }).filter((p) => p.url);
    return { title: plain(text(ch.title)), description: plain(text(ch.description)), link: text(ch.link), posts };
  }
  const feed = doc.feed as Node | undefined;
  if (feed) {
    const linkOf = (n: Node) => {
      const ls = arr(n.link).map((l) => (l as { $?: Record<string, string> }).$ || {});
      return (ls.find((l) => (l.REL || l.rel || "alternate") === "alternate") || ls[0] || {}).HREF || (ls.find((l) => (l.rel || "alternate") === "alternate") || ls[0] || {}).href || "";
    };
    const posts = arr(feed.entry).map((e) => {
      const content = text(e.content);
      const sum = text(e.summary);
      const cats = arr(e.category).map((c) => { const a = (c as { $?: Record<string, string> }).$ || {}; return a.TERM || a.term || a.LABEL || a.label || ""; }).filter(Boolean);
      return toPost(linkOf(e), text(e.title), cats, text(e.published) || text(e.updated), content || sum, sum, !!content);
    }).filter((p) => p.url);
    return { title: plain(text(feed.title)), description: plain(text(feed.subtitle)), link: linkOf(feed), posts };
  }
  throw new Error("RSS 형식을 읽지 못했습니다.");
}

async function tryFeed(url: string): Promise<(Omit<FeedBlog, "platform" | "feedUrl"> & { feedUrl: string }) | null> {
  try {
    const res = await safeFetch(url, { accept: "application/rss+xml,application/atom+xml,application/xml;q=0.9,text/xml;q=0.9,*/*;q=0.5", maxBytes: 6_000_000 });
    if (res.status >= 400 || !/<(rss|feed|rdf:RDF)\b/i.test(res.text.slice(0, 3000))) return null;
    return { ...(await parseFeed(res.text)), feedUrl: res.url };
  } catch { return null; }
}

/** 블로그의 글 목록을 RSS로 읽는다. 알려진 주소를 먼저 보고, 없으면 첫 화면에 적힌 RSS 주소를 찾는다. */
export async function readBlogFeed(ref: BlogRef): Promise<FeedBlog> {
  let platform = ref.platform;
  // 플랫폼 주소가 정해져 있으면 그 RSS부터, 자기 도메인은 첫 화면부터 읽어 종류와 RSS 주소를 알아낸다
  if (platform !== "web") {
    for (const f of ref.feeds) { const got = await tryFeed(f); if (got?.posts.length) return { ...got, platform }; }
  }
  let found: string[] = [];
  try {
    const home = await safeFetch(ref.home);
    if (home.status < 400) { platform = refinePlatform(home.text, platform); found = feedsInHtml(home.text, home.url); }
  } catch { /* 첫 화면을 못 읽어도 알려진 RSS 주소는 해 본다 */ }
  const tried = new Set<string>(platform !== "web" && ref.platform !== "web" ? ref.feeds : []);
  for (const f of [...found, ...ref.feeds]) {
    if (tried.has(f)) continue;
    tried.add(f);
    const got = await tryFeed(f);
    if (got?.posts.length) return { ...got, platform };
    if (tried.size >= 8) break;
  }
  throw new Error("이 블로그의 글 목록(RSS)을 찾지 못했습니다. 블로그 설정에서 RSS 공개가 꺼져 있을 수 있습니다. 글 주소 하나로 진단하는 글 진단은 쓸 수 있습니다.");
}

interface WpPost { link?: string; date_gmt?: string; title?: { rendered?: string }; excerpt?: { rendered?: string } }
/** 워드프레스 공개 API로 RSS보다 더 예전 글까지 목록을 읽는다(본문 없음). 막혀 있으면 빈 목록. */
export async function wordpressList(home: string, max = 100): Promise<FeedPost[]> {
  try {
    const res = await safeFetch(`${home.replace(/\/+$/, "")}/wp-json/wp/v2/posts?per_page=${Math.min(100, max)}&_fields=link,date_gmt,title,excerpt`, { accept: "application/json" });
    if (res.status >= 400) return [];
    const list = JSON.parse(res.text) as WpPost[];
    if (!Array.isArray(list)) return [];
    return list.filter((p) => p.link).map((p) => toPost(p.link!, p.title?.rendered || "", [], p.date_gmt ? `${p.date_gmt}Z` : "", p.excerpt?.rendered || "", p.excerpt?.rendered || "", false));
  } catch { return []; }
}
