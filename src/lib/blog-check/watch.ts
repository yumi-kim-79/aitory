// 발행 후 노출 확인: 올린 글이 네이버 블로그 검색에 잡히는지, 정한 검색어로 몇 번째인지 하루 뒤부터 자동으로 본다.
// 검색 API 결과 자체는 저장하지 않고, 글마다 "잡힘/안 잡힘과 순서"만 최근 몇 번치 남긴다. 무료 기능이다(검색 API 기반).
import { adminDb } from "@/lib/firebase-admin";
import { naverSearch } from "./naver";
import { fetchPostList } from "./naver-blog";
import type { Prefs } from "./prefs";

export const WATCH_COL = "blogcheck_watch";
export const WATCH_DAYS = 7; // 발행 뒤 이 날수 동안 하루 한 번 확인한다(무료 맛보기 범위)
export const WATCH_MAX_ACTIVE = 10; // 한 사람이 동시에 지켜볼 수 있는 글 수
export const RANK_DAYS = 30; // 검색어를 정해 둔 글은 올린 날부터 이 날수 동안 순위를 하루 한 번 기록한다(검색 순위 추적)
export const RANK_KEEP = 30; // 순위 기록을 몇 번치 남기는지
const HOUR = 3600000;

export type WatchState = "found" | "missing" | "wait" | "error";
export interface WatchCheck { at: string; state: WatchState; rank?: number; kwRank?: number | null; note?: string }
export interface Watch { uid: string; blogId: string; logNo: string; url: string; title: string; keyword?: string; publishedAt?: string; createdAt: string; auto?: boolean; done?: boolean; checks: WatchCheck[] }

export const watchId = (sid: string, blogId: string, logNo: string) => `${sid}_${blogId}_${logNo}`;

/** 제목 그대로 검색해 잡히는지 보고, 검색어가 있으면 그 검색어 결과 100건 안에서 몇 번째인지도 본다. */
export async function checkExposure(w: Pick<Watch, "blogId" | "logNo" | "title" | "keyword" | "publishedAt">): Promise<WatchCheck> {
  const at = new Date().toISOString();
  const id = w.blogId.toLowerCase();
  const mine = (link: string) => { const l = (link || "").toLowerCase(); return l.includes(w.logNo) && l.includes(id); };
  try {
    const byTitle = await naverSearch("blog", w.title.trim().slice(0, 80), "sim", 100);
    const i = byTitle.findIndex((it) => mine(it.link));
    let kwRank: number | null | undefined;
    if (w.keyword?.trim()) {
      const byKw = await naverSearch("blog", w.keyword.trim().slice(0, 60), "sim", 100);
      const k = byKw.findIndex((it) => mine(it.link));
      kwRank = k >= 0 ? k + 1 : null;
    }
    if (i >= 0) return { at, state: "found", rank: i + 1, ...(kwRank !== undefined ? { kwRank } : {}) };
    const ageH = w.publishedAt ? (Date.now() - Date.parse(w.publishedAt)) / HOUR : NaN;
    return ageH < 48
      ? { at, state: "wait", note: "발행한 지 이틀이 안 되어 아직 반영 전일 수 있습니다.", ...(kwRank !== undefined ? { kwRank } : {}) }
      : { at, state: "missing", note: "제목 그대로 검색한 결과 100건 안에 없습니다.", ...(kwRank !== undefined ? { kwRank } : {}) };
  } catch (e) { return { at, state: "error", note: e instanceof Error ? e.message : String(e) }; }
}

/**
 * 확인 결과를 글 기록에 덧붙인다. 검색어가 없으면 최근 8번, 발행 뒤 WATCH_DAYS일까지.
 * 검색어를 정해 둔 글은 순위 추적 대상이라 목록에 올린 날부터 RANK_DAYS일 동안 RANK_KEEP번치를 남긴다.
 */
export async function appendCheck(id: string, w: Watch, c: WatchCheck) {
  const ranked = !!w.keyword?.trim();
  const checks = [...(w.checks || []), c].slice(ranked ? -RANK_KEEP : -8);
  const sincePub = (Date.now() - Date.parse(w.publishedAt || w.createdAt)) / (24 * HOUR), sinceAdd = (Date.now() - Date.parse(w.createdAt)) / (24 * HOUR);
  const done = ranked ? sinceAdd >= RANK_DAYS && sincePub >= WATCH_DAYS : sincePub >= WATCH_DAYS;
  await adminDb.collection(WATCH_COL).doc(id).set(JSON.parse(JSON.stringify({ checks, done })), { merge: true });
  return { ...w, checks, done };
}

/**
 * 하루 한 번 도는 자동 작업. ① 내 블로그를 정해 둔 사람의 새 글(이틀 안에 발행)을 확인 목록에 올리고
 * ② 발행한 지 20시간이 넘었고 오늘 아직 확인하지 않은 글을 확인한다.
 */
export async function runWatchJob(prefs: Prefs[], opts: { maxChecks?: number; deadline?: number } = {}) {
  const deadline = opts.deadline ?? Date.now() + 40000;
  const out = { added: 0, checked: 0, found: 0, missing: 0, skipped: 0 };
  const snap = await adminDb.collection(WATCH_COL).where("done", "==", false).limit(600).get();
  const active = new Map(snap.docs.map((d) => [d.id, d.data() as Watch]));
  for (const p of prefs) {
    if (!p.blogId || p.autoWatch === false || Date.now() > deadline) continue;
    const mine = [...active.values()].filter((w) => w.uid === p.uid);
    if (mine.length >= WATCH_MAX_ACTIVE) continue;
    try {
      const posts = (await fetchPostList(p.blogId, 2, 1)).filter((x) => x.publishedAt && Date.now() - Date.parse(x.publishedAt) < 48 * HOUR).slice(0, 3);
      for (const x of posts) {
        const id = watchId(p.uid, p.blogId, x.logNo);
        if (active.has(id) || (await adminDb.collection(WATCH_COL).doc(id).get()).exists) continue;
        const w: Watch = { uid: p.uid, blogId: p.blogId, logNo: x.logNo, url: `https://blog.naver.com/${p.blogId}/${x.logNo}`, title: x.title, publishedAt: x.publishedAt, createdAt: new Date().toISOString(), auto: true, done: false, checks: [] };
        await adminDb.collection(WATCH_COL).doc(id).set(w);
        active.set(id, w); out.added++;
      }
    } catch { /* 한 블로그를 못 읽어도 다음 사람으로 넘어간다 */ }
  }
  const max = opts.maxChecks ?? 120;
  for (const [id, w] of active) {
    if (out.checked >= max || Date.now() > deadline) { out.skipped++; continue; }
    const age = Date.now() - Date.parse(w.publishedAt || w.createdAt);
    const last = w.checks?.length ? Date.parse(w.checks[w.checks.length - 1].at) : 0;
    if (age < 20 * HOUR || Date.now() - last < 20 * HOUR) continue;
    const c = await checkExposure(w);
    await appendCheck(id, w, c);
    out.checked++;
    if (c.state === "found") out.found++; else if (c.state === "missing") out.missing++;
  }
  return out;
}
