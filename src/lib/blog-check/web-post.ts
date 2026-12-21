// 네이버가 아닌 곳의 글 화면을 읽어 채점용 글자로 바꾼다. 소제목은 "## "로, 사진과 동영상은 개수로 센다.
// 구글 기준 채점에 쓰는 값(제목 태그, 요약문, 사진 설명글, 링크 수)도 함께 뽑는다.
import { safeFetch } from "./net";
import { PlatformKey, refinePlatform, detectBlog } from "./platforms";

export interface SeoFacts {
  /** 검색 결과에 나오는 제목(title 태그) */
  titleTag: string;
  /** 검색 결과 요약문(meta description) */
  description: string;
  h1: number; h2: number; h3: number;
  imgs: number;
  /** 설명글(alt)이 없는 사진 수 */
  imgsNoAlt: number;
  /** 내 블로그 다른 글로 가는 링크 수 */
  linksIn: number;
  /** 밖으로 나가는 링크 수 */
  linksOut: number;
  canonical: string;
  ogImage: boolean;
  viewport: boolean;
  jsonLd: boolean;
  /** 검색에서 빼 달라는 표시(noindex)가 있는지 */
  noindex: boolean;
}
export interface WebPost { url: string; platform: PlatformKey; title: string; text: string; photos: number; videos: number; chars: number; publishedAt: string; seo: SeoFacts }

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", middot: "·", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—", raquo: "»", laquo: "«", copy: "©", times: "×", rarr: "→", larr: "←", bull: "•" };
export const decodeEntities = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, k: string) => {
    if (k[0] === "#") { const n = k[1].toLowerCase() === "x" ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : " "; }
    return ENT[k.toLowerCase()] ?? m;
  });
const strip = (s: string) => decodeEntities(s.replace(/<[^>]+>/g, " ")).replace(/[ \t\u00a0]+/g, " ").trim();
const attr = (tag: string, name: string) => { const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i")); return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? "") : ""; };

function metas(html: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const m of html.slice(0, 400000).matchAll(/<meta\b[^>]*>/gi)) {
    const key = (attr(m[0], "property") || attr(m[0], "name") || attr(m[0], "itemprop")).toLowerCase();
    const val = attr(m[0], "content");
    if (key && val && !map.has(key)) map.set(key, val);
  }
  return map;
}

/** at 위치에서 시작하는 태그 하나를, 같은 이름의 닫는 태그까지 잘라 낸다. */
function balanced(html: string, at: number): string {
  const name = /^<([a-zA-Z][a-zA-Z0-9]*)/.exec(html.slice(at, at + 40))?.[1];
  if (!name) return "";
  const re = new RegExp(`<(/?)${name}\\b[^>]*>`, "gi");
  re.lastIndex = at;
  let depth = 0, m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    if (m[1]) { if (--depth <= 0) return html.slice(at, m.index); }
    else if (!m[0].endsWith("/>")) depth++;
    if (m.index - at > 1_500_000) break;
  }
  return html.slice(at, at + 300000);
}

// 본문이 들어 있는 곳의 표시. 앞에 있을수록 먼저 본다(티스토리 → 워드프레스 → 그 밖).
const MARKS = ["tt_article_useless_p_margin", 'id="article-view"', "contents_style", "wp-block-post-content", "entry-content", "post-content", "post_content", "article-content", "article_view", "wrap_body", "post-body", "markdown-body", 'itemprop="articleBody"'];
const clean = (h: string) => h.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style|noscript|svg|template|button|form|select|textarea)\b[\s\S]*?<\/\1>/gi, " ");

function pickContent(html: string): string {
  for (const mark of MARKS) {
    let from = 0;
    for (let n = 0; n < 3; n++) {
      const i = html.indexOf(mark, from);
      if (i < 0) break;
      from = i + mark.length;
      const lt = html.lastIndexOf("<", i), gt = html.lastIndexOf(">", i);
      if (lt < 0 || gt > lt) continue; // 표시가 태그 속성 안에 있을 때만
      const part = clean(balanced(html, lt));
      if (strip(part).length >= 200) return part;
    }
  }
  for (const tag of ["article", "main", "body"]) {
    const i = html.search(new RegExp(`<${tag}\\b`, "i"));
    if (i < 0) continue;
    const part = clean(balanced(html, i)).replace(/<(header|nav|footer|aside)\b[\s\S]*?<\/\1>/gi, " ");
    if (strip(part).length >= 200) return part;
  }
  return "";
}

/** 글 내용(HTML 조각)을 채점용 글자로 바꾼다. RSS에 통째로 실린 본문에도 쓴다. */
export function fragmentToText(fragIn: string): { text: string; photos: number; videos: number; chars: number; imgs: number; imgsNoAlt: number; h2: number; h3: number; links: string[] } {
  const frag = clean(fragIn);
  let imgs = 0, imgsNoAlt = 0;
  for (const m of frag.matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0];
    const w = parseInt(attr(tag, "width"), 10), h = parseInt(attr(tag, "height"), 10);
    if ((w > 0 && w <= 48) || (h > 0 && h <= 48)) continue; // 이모티콘·아이콘
    if (/emoji|emoticon|icon|avatar|gravatar|spacer|pixel/i.test(attr(tag, "class") + " " + attr(tag, "src"))) continue;
    imgs++;
    if (!attr(tag, "alt").trim()) imgsNoAlt++;
  }
  const videos = (frag.match(/<video\b/gi) || []).length + [...frag.matchAll(/<iframe\b[^>]*>/gi)].filter((m) => /youtube|youtu\.be|vimeo|kakao|naver|video|player/i.test(attr(m[0], "src") + attr(m[0], "data-src"))).length;
  const links = [...frag.matchAll(/<a\b[^>]*>/gi)].map((m) => attr(m[0], "href")).filter((h) => h && !/^(#|javascript:|mailto:|tel:)/i.test(h));
  const h2 = (frag.match(/<h[12]\b/gi) || []).length, h3 = (frag.match(/<h[3-6]\b/gi) || []).length;
  let t = frag
    .replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, _n, inner: string) => { const s = strip(inner); return s ? `\n\n## ${s}\n\n` : "\n"; })
    .replace(/<figcaption\b[\s\S]*?<\/figcaption>/gi, "\n")
    .replace(/<tr\b[^>]*>/gi, "\n| ").replace(/<\/t[dh]>/gi, " | ")
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|blockquote|figure|ul|ol|pre|table|section|article)>/gi, "\n\n")
    .replace(/<\/(div|li|tr|dd|dt)>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  t = decodeEntities(t).replace(/[ \t\u00a0]+/g, " ").split("\n").map((l) => l.trim()).join("\n").replace(/\n{3,}/g, "\n\n").replace(/\n- \n/g, "\n").replace(/(\n- [^\n]*)\n\n(?=- )/g, "$1\n").trim();
  return { text: t, photos: imgs, videos, chars: t.replace(/\s/g, "").length, imgs, imgsNoAlt, h2, h3, links };
}

/** 글 화면(HTML)에서 제목·본문·검색 관련 값을 뽑는다. */
export function htmlToPost(html: string, url: string, platformIn: PlatformKey = "web"): WebPost {
  const meta = metas(html);
  const titleTag = strip(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "");
  const content = pickContent(html);
  const body = fragmentToText(content);
  const h1Text = strip(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || "");
  const title = (meta.get("og:title") || meta.get("twitter:title") || h1Text || titleTag).trim();
  let host = "";
  try { host = new URL(url).hostname.replace(/^www\./, ""); } catch { /* 주소 없음 */ }
  let linksIn = 0, linksOut = 0;
  body.links.forEach((h) => {
    try { const lh = new URL(h, url).hostname.replace(/^www\./, ""); if (lh === host) linksIn++; else linksOut++; } catch { /* 건너뜀 */ }
  });
  const canonicalTag = [...html.slice(0, 400000).matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).find((t) => /rel=["']?canonical/i.test(t));
  const robots = `${meta.get("robots") || ""} ${meta.get("googlebot") || ""}`;
  const published = meta.get("article:published_time") || meta.get("datepublished") || html.match(/"datePublished"\s*:\s*"([^"]+)"/)?.[1] || attr(html.match(/<time\b[^>]*datetime[^>]*>/i)?.[0] || "", "datetime");
  const d = published ? new Date(published) : null;
  return {
    url, platform: refinePlatform(html, platformIn), title, text: body.text, photos: body.photos, videos: body.videos, chars: body.chars,
    publishedAt: d && !isNaN(d.getTime()) ? d.toISOString() : "",
    seo: {
      titleTag, description: (meta.get("description") || meta.get("og:description") || "").trim(),
      h1: (html.match(/<h1\b/gi) || []).length, h2: body.h2, h3: body.h3, imgs: body.imgs, imgsNoAlt: body.imgsNoAlt, linksIn, linksOut,
      canonical: canonicalTag ? attr(canonicalTag, "href") : "", ogImage: !!meta.get("og:image"), viewport: !!meta.get("viewport"),
      jsonLd: /application\/ld\+json/i.test(html), noindex: /noindex/i.test(robots),
    },
  };
}

/** 글 주소 하나를 읽는다(네이버 밖). */
export async function fetchWebPost(urlIn: string): Promise<WebPost> {
  const res = await safeFetch(urlIn);
  if (res.status === 404 || res.status === 410) throw new Error("글을 찾지 못했습니다. 주소를 확인해 주세요.");
  if (res.status === 401 || res.status === 403) throw new Error("이 글은 밖에서 읽을 수 없게 막혀 있습니다. 본문을 붙여넣어 주세요.");
  if (res.status >= 400) throw new Error(`글을 가져오지 못했습니다 (${res.status})`);
  const post = htmlToPost(res.text, res.url, detectBlog(res.url)?.platform || "web");
  if (post.chars < 100) throw new Error("글 본문을 읽지 못했습니다. 비공개 글이거나 화면에서만 내용을 그리는 곳일 수 있습니다. 본문을 붙여넣어 주세요.");
  return post;
}
