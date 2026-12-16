// 네이버 메이트 공개 화면(mate.naver.com)이 쓰는 명단 자료를 읽는다. 로그인 없이 보이는 값만 읽는다.
// 화면의 요청 이름(topic-contributors?topicIds=TOPIC_018&countPerTopic=16)까지만 확인했고
// 앞 경로와 응답 형식은 확인하지 못해, 후보 경로를 차례로 시도하고 응답은 필드 이름으로 느슨하게 읽는다.
import { MATE_TOPICS } from "./mate-topics";

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
/**
 * 명단 주소 후보. 지식iN 쪽은 2026-12-15에 실제 주소를 확인했다:
 *   https://m.kin.naver.com/api-gateway/main/user-api/v1/ai-pick/campaign/topic-contributors
 * 블로그 쪽은 https://m.blog.naver.com/api/v1/topic-contributors 로 확인했다. 나머지는 주소가 바뀔 때를 위한 후보다.
 */
const BLOG_BASES = [
  "https://m.blog.naver.com/api/v1", // 2026-12-15 사용자 화면에서 확인한 실제 주소
  "https://m.blog.naver.com/api-gateway/main/user-api/v1/ai-pick/campaign",
  "https://m.blog.naver.com/api/ai-pick/campaign",
  "https://m.blog.naver.com/api/user-api/v1/ai-pick/campaign",
  "https://m.blog.naver.com/api/v1/ai-pick/campaign",
  "https://m.blog.naver.com/api/campaign",
];
const KIN_BASE = "https://m.kin.naver.com/api-gateway/main/user-api/v1/ai-pick/campaign";
const ENDPOINTS = [
  (id: string, n: number) => `topic-contributors?topicIds=${id}&countPerTopic=${n}`,
  (id: string, n: number) => `contributors?topicIds=${id}&count=${n}`,
];

export interface CollectedMate { nickname: string; blogId: string; citationsTotal: number; image?: string; influencer?: boolean; isNew?: boolean }
export interface CollectResult {
  topic: string;
  topicId: string;
  mates: CollectedMate[];
  /** 응답 안에서 찾은 주제 이름. 우리 주제 번호 짐작이 맞는지 확인하는 데 쓴다. */
  topicNameSeen?: string;
  ok: boolean;
  reason?: string;
  /** 실패했을 때 원인을 찾기 위한 기록. 공개 자료의 앞부분만 담는다. */
  debug: { tried: string[]; url?: string; itemKeys?: string[]; sample?: string };
  /** 첫 항목 원본(공개 자료). 어떤 값이 더 들어 있는지 확인하는 데 쓴다. */
  rawFirst?: string;
}

/** 화면에서 IT/테크가 TOPIC_018이었고 우리 목록에서도 18번째라, 번호는 목록 순서라고 짐작한다. */
export const mateTopicId = (topic: string) => {
  const i = MATE_TOPICS.indexOf(topic as (typeof MATE_TOPICS)[number]);
  return i < 0 ? "" : `TOPIC_${String(i + 1).padStart(3, "0")}`;
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const NICK_KEYS = ["nickName", "nickname", "blogNickName", "displayName", "blogName", "name", "title"];
const CITE_RE = /cit|quot|brief|refer|aib|인용/i;

/** 항목 어디에 있든 블로그 아이디를 찾는다. 지식iN 기여자처럼 블로그 주소가 없으면 빈 문자열. */
function idOf(o: Obj): string {
  const t = JSON.stringify(o);
  const m = t.match(/"blogId"\s*:\s*"([a-z0-9_-]{3,30})"/i) || t.match(/[?&]blogId=([a-z0-9_-]{3,30})/i) || t.match(/\/\/(?:m\.)?blog\.naver\.com\/(?!PostView|api|profile)([a-z0-9_-]{3,30})/i);
  return m ? m[1] : "";
}
function citeOf(o: Obj, depth = 0): number | undefined {
  let best: number | undefined;
  for (const [k, v] of Object.entries(o)) {
    if (CITE_RE.test(k)) {
      const n = typeof v === "number" ? v : typeof v === "string" && /^\d[\d,]*$/.test(v) ? Number(v.replace(/,/g, "")) : NaN;
      if (isFinite(n)) best = Math.max(best ?? 0, n);
    }
    if (isObj(v) && depth < 2) { const n = citeOf(v, depth + 1); if (n !== undefined) best = Math.max(best ?? 0, n); }
  }
  return best;
}
function nickOf(o: Obj): string {
  for (const k of NICK_KEYS) { const v = o[k]; if (typeof v === "string" && v.trim()) return v.trim(); }
  for (const v of Object.values(o)) { if (isObj(v)) { const n = nickOf(v); if (n) return n; } }
  return "";
}
/** 프로필 사진 주소. 이름에 image·photo·thumb 등이 들어간 값 가운데 네이버 이미지 주소만 받는다. */
function imageOf(o: Obj, depth = 0): string {
  for (const [k, v] of Object.entries(o)) {
    if (typeof v === "string" && /image|img|photo|thumb|profile.*url/i.test(k) && /^https:\/\/[a-z0-9.-]+\.(?:pstatic\.net|naver\.net|naver\.com)\//i.test(v)) return v.slice(0, 300);
  }
  if (depth < 2) for (const v of Object.values(o)) { if (isObj(v)) { const s = imageOf(v, depth + 1); if (s) return s; } }
  return "";
}
/** 인플루언서 표시. 이름에 influencer가 들어간 값이 참이면 표시한다. 응답에 없으면 항상 거짓. */
function influencerOf(o: Obj, depth = 0): boolean {
  for (const [k, v] of Object.entries(o)) {
    if (/influencer/i.test(k)) { if (v === true || v === "Y" || v === "true" || (typeof v === "string" && v.length > 1 && v !== "false" && v !== "N") || (isObj(v) && Object.keys(v).length > 0)) return true; }
    else if (isObj(v) && depth < 2 && influencerOf(v, depth + 1)) return true;
  }
  return false;
}
/** 응답 어디에 있든 블로그 아이디를 가진 항목 묶음을 찾아 가장 긴 것을 고른다. */
function findItems(root: unknown): Obj[] {
  let best: Obj[] = [];
  const walk = (v: unknown, d: number) => {
    if (d > 6) return;
    if (Array.isArray(v)) {
      const objs = v.filter(isObj);
      const hit = objs.filter((o) => !Array.isArray(o.contributors) && idOf(o));
      if (hit.length > best.length) best = hit;
      objs.forEach((o) => walk(o, d + 1));
    } else if (isObj(v)) Object.values(v).forEach((x) => walk(x, d + 1));
  };
  walk(root, 0);
  return best;
}
function findTopicName(root: unknown): string | undefined {
  let out: string | undefined;
  const walk = (v: unknown, d: number) => {
    if (out || d > 5) return;
    if (Array.isArray(v)) v.forEach((x) => walk(x, d + 1));
    else if (isObj(v)) {
      for (const k of ["topicName", "topicTitle", "topicLabel"]) if (typeof v[k] === "string") { out = v[k] as string; return; }
      Object.values(v).forEach((x) => walk(x, d + 1));
    }
  };
  walk(root, 0);
  return out;
}

async function get(url: string): Promise<{ status: number; json?: unknown; text: string }> {
  const res = await fetch(url, { headers: { "User-Agent": UA, Referer: "https://mate.naver.com/", Origin: "https://mate.naver.com", Accept: "application/json" }, cache: "no-store" });
  const text = await res.text();
  let json: unknown;
  try { json = JSON.parse(text); } catch { /* JSON이 아니면 버린다 */ }
  return { status: res.status, json, text };
}

let goodPrefix: string | null = process.env.BLOGCHECK_MATE_API_BASE || null;

export async function collectMates(topic: string): Promise<CollectResult> {
  const topicId = mateTopicId(topic);
  const out: CollectResult = { topic, topicId, mates: [], ok: false, debug: { tried: [] } };
  if (!topicId) { out.reason = "알 수 없는 주제입니다."; return out; }
  const prefixes = goodPrefix !== null ? [goodPrefix, ...BLOG_BASES.filter((p) => p !== goodPrefix)] : BLOG_BASES;
  let lastText = "";
  for (const p of prefixes) {
    for (const ep of ENDPOINTS) {
      for (const n of [100, 16]) {
        const url = `${p}/${ep(topicId, n)}`;
        let r;
        try { r = await get(url); } catch (e) { out.debug.tried.push(`${url} → 연결 실패 ${e instanceof Error ? e.message : ""}`); continue; }
        out.debug.tried.push(`${url} → ${r.status}${r.json === undefined ? " (JSON 아님)" : ""}`);
        if (r.status !== 200 || r.json === undefined) { if (!lastText) out.debug.sample = r.text.slice(0, 600); if (r.status === 404) break; continue; }
        lastText = r.text;
        const items = findItems(r.json);
        if (!items.length) continue;
        goodPrefix = p;
        const mates = items.map((o) => {
          const prof = isObj(o.profile) ? o.profile : o;
          const image = imageOf(prof) || imageOf(o);
          return { blogId: idOf(o), nickname: nickOf(prof) || nickOf(o) || idOf(o), citationsTotal: citeOf(o) ?? 0, ...(image ? { image } : {}), ...(influencerOf(o) ? { influencer: true } : {}), ...(prof.isNewContributor === true ? { isNew: true } : {}) };
        });
        const seen = new Set<string>();
        const uniq = mates.filter((m) => m.blogId && !seen.has(m.blogId) && seen.add(m.blogId));
        if (uniq.length > out.mates.length) {
          out.mates = uniq.sort((a, b) => b.citationsTotal - a.citationsTotal);
          out.topicNameSeen = findTopicName(r.json);
          out.debug.url = url;
          out.debug.itemKeys = Object.keys(items[0]).slice(0, 40);
          out.debug.sample = r.text.slice(0, 1200);
          out.rawFirst = JSON.stringify(items[0]).slice(0, 1800);
        }
        if (n === 100 && uniq.length > 16) break;
      }
      if (out.mates.length) break;
    }
    if (out.mates.length) break;
  }
  if (!out.mates.length) {
    // 블로그 명단을 못 읽었을 때, 지식iN 명단은 읽히는지 확인해 원인을 구분한다 (저장하지는 않는다)
    try {
      const url = `${KIN_BASE}/topic-contributors?topicIds=${topicId}&countPerTopic=16`;
      const k = await get(url);
      out.debug.tried.push(`${url} → ${k.status} (지식iN 확인용)`);
      if (k.status === 200 && /"contributors"/.test(k.text)) {
        out.reason = "지식iN 메이트 명단은 읽히지만 블로그 메이트 명단의 주소를 아직 찾지 못했습니다.";
        return out;
      }
    } catch { /* 확인용이라 실패해도 넘어간다 */ }
    out.reason = lastText ? "응답은 받았지만 명단을 찾지 못했습니다." : "명단을 받지 못했습니다. 로그인해야만 보이는 자료일 수 있습니다.";
    if (lastText) out.debug.sample = lastText.slice(0, 1200);
    return out;
  }
  if (out.mates.every((m) => !m.citationsTotal)) { out.reason = "명단은 읽었지만 인용수 항목을 찾지 못했습니다."; return out; }
  out.ok = true;
  return out;
}

export interface ProbeRow { url: string; status: number | string; count: number; firstIds: string[]; sameAsNow?: boolean; sample: string }
/**
 * 지난 달 명단을 주는 주소가 있는지 시험한다. 아무것도 저장하지 않고 결과만 돌려준다.
 * 지금 명단과 똑같은 답이 오면 그 주소는 달 지정을 무시하는 것이다.
 */
export async function probePastMates(topic: string, month: string): Promise<ProbeRow[]> {
  const id = mateTopicId(topic);
  const base = BLOG_BASES[0];
  const ym = month.replace("-", "");
  const now = `${base}/topic-contributors?topicIds=${id}&countPerTopic=100`;
  const urls = [
    now,
    `${now}&yearMonth=${ym}`,
    `${now}&yearMonth=${month}`,
    `${now}&month=${ym}`,
    `${now}&targetMonth=${ym}`,
    `${now}&releaseYearMonth=${ym}`,
    `${base}/release-status?yearMonth=${ym}`,
    `${base}/release-status?yearMonth=${month}`,
    `${base}/contributors?topicIds=${id}&count=100&yearMonth=${ym}`,
    `${base}/special-reward-contributors?topicIds=${id}&countPerTopic=20`,
  ];
  const rows: ProbeRow[] = [];
  let nowIds = "";
  for (const url of urls) {
    try {
      const r = await get(url);
      const ids = r.json === undefined ? [] : findItems(r.json).map(idOf).filter(Boolean);
      const key = [...ids].sort().join(","); // 응답 순서는 호출마다 섞여 나오므로 정렬해서 비교한다
      if (url === now) nowIds = key;
      rows.push({ url, status: r.status, count: ids.length, firstIds: ids.slice(0, 4), ...(url === now ? {} : { sameAsNow: !!key && key === nowIds }), sample: r.text.slice(0, url === now ? 0 : 400) });
    } catch (e) { rows.push({ url, status: e instanceof Error ? e.message : "연결 실패", count: 0, firstIds: [], sample: "" }); }
    await new Promise((res) => setTimeout(res, 200));
  }
  return rows;
}
