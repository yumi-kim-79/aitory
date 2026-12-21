// 내 글 관리: 발행 캘린더·연속 기록(7번)과 오래된 글 손보기 목록(5번)의 계산.
import { adminDb } from "@/lib/firebase-admin";
import { RUBRIC_VERSION } from "./rubric";
import { AUTO_V, scorePost, StoredPost } from "./analyze";
import type { NaverPostItem } from "./naver-blog";
import type { PostFix } from "./fixes";

const DAY = 86400000;
const KST = 9 * 3600000;
const kstDay = (t: number) => new Date(t + KST).toISOString().slice(0, 10);
/** 한국 시간 기준 그 주 월요일의 날짜(YYYY-MM-DD). */
export function weekStart(t: number): string {
  const d = new Date(t + KST);
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back)).toISOString().slice(0, 10);
}
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

export interface Streak {
  /** 캘린더 칸: 17주(월요일 시작), 오늘 뒤 날짜는 count가 null */
  days: { date: string; count: number | null }[];
  weeks: { start: string; count: number }[];
  thisWeek: number; lastWeek: number; goal: number;
  /** 글을 쓴 주가 몇 주째 이어지는지. 이번 주에 아직 안 썼으면 지난주까지로 센다. */
  weekStreak: number; bestWeekStreak: number; dayStreak: number;
  /** 주간 목표를 채운 주가 몇 주째 이어지는지(이번 주는 채웠을 때만 넣는다) */
  goalStreak: number;
  lastPostDays: number | null; posts30: number;
  alert: { level: "ok" | "warn" | "bad"; text: string };
}

export function streakOf(publishedAts: string[], goal = 3, now = Date.now(), weeksN = 17): Streak {
  const times = publishedAts.map((s) => Date.parse(s)).filter((t) => isFinite(t));
  const byDay = new Map<string, number>();
  times.forEach((t) => byDay.set(kstDay(t), (byDay.get(kstDay(t)) || 0) + 1));
  const today = kstDay(now), thisMon = weekStart(now), first = addDays(thisMon, -7 * (weeksN - 1));
  const days: Streak["days"] = [];
  for (let i = 0; i < weeksN * 7; i++) { const d = addDays(first, i); days.push({ date: d, count: d > today ? null : byDay.get(d) || 0 }); }
  const weeks = Array.from({ length: weeksN }, (_, w) => ({ start: addDays(first, w * 7), count: days.slice(w * 7, w * 7 + 7).reduce((s, d) => s + (d.count || 0), 0) }));
  const thisWeek = weeks[weeksN - 1].count, lastWeek = weeksN > 1 ? weeks[weeksN - 2].count : 0;
  const run = (ok: (c: number) => boolean) => { let n = 0; for (let i = weeksN - (ok(thisWeek) ? 1 : 2); i >= 0 && ok(weeks[i].count); i--) n++; return n; };
  let best = 0, cur = 0;
  weeks.forEach((w) => { cur = w.count > 0 ? cur + 1 : 0; best = Math.max(best, cur); });
  let dayStreak = 0;
  for (let d = byDay.has(today) ? today : addDays(today, -1); byDay.has(d); d = addDays(d, -1)) dayStreak++;
  const lastPostDays = times.length ? Math.max(0, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${kstDay(Math.max(...times))}T00:00:00Z`)) / DAY)) : null;
  const dow = (new Date(now + KST).getUTCDay() + 6) % 7; // 월 0 … 일 6
  const left = Math.max(0, goal - thisWeek), daysLeft = 7 - dow;
  let alert: Streak["alert"];
  if (lastPostDays == null) alert = { level: "bad", text: "최근 글을 찾지 못했습니다." };
  else if (lastPostDays >= 7) alert = { level: "bad", text: `마지막 글을 올린 지 ${lastPostDays}일 지났습니다. 연속 기록이 끊겼어요. 오늘 한 편으로 다시 시작해 보세요.` };
  else if (thisWeek === 0 && dow >= 3) alert = { level: "bad", text: `이번 주에 아직 글이 없습니다. 일요일까지 한 편을 올려야 ${run((c) => c > 0)}주 연속 기록이 이어집니다.` };
  else if (left > 0 && left > daysLeft) alert = { level: "warn", text: `이번 주 목표 ${goal}편 중 ${thisWeek}편을 썼습니다. 남은 ${daysLeft}일 동안 ${left}편은 빠듯하니 오늘 한 편을 올려 보세요.` };
  else if (left > 0) alert = { level: lastPostDays >= 3 ? "warn" : "ok", text: `이번 주 목표 ${goal}편 중 ${thisWeek}편을 썼습니다. 일요일까지 ${left}편 남았어요.` };
  else alert = { level: "ok", text: `이번 주 목표 ${goal}편을 채웠습니다. 잘하고 있어요.` };
  return { days, weeks, thisWeek, lastWeek, goal, weekStreak: run((c) => c > 0), bestWeekStreak: best, dayStreak, goalStreak: run((c) => c >= goal), lastPostDays, posts30: times.filter((t) => now - t <= 30 * DAY).length, alert };
}

export interface OldPost { logNo: string; url: string; title: string; publishedAt: string; ageDays: number; total: number; grade: string; gain: number; reactions: number | null; fixes: PostFix[] }
const current = (p: StoredPost) => !!p.auto && p.auto.rubric === RUBRIC_VERSION && p.auto.v === AUTO_V;
const ageOf = (p: { publishedAt?: string }, now: number) => (p.publishedAt ? (now - Date.parse(p.publishedAt)) / DAY : NaN);
export const OLD_AFTER_DAYS = 30;

export async function storedPosts(blogId: string): Promise<StoredPost[]> {
  const snap = await adminDb.collection("blogcheck_posts").where("blogId", "==", blogId).limit(800).get();
  return snap.docs.map((d) => d.data() as StoredPost).filter((p) => p.logNo);
}

/** 발행한 지 30일이 넘은 글 중, 고칠 점을 다 고치면 점수가 가장 많이 오를 글부터 돌려준다. */
export function oldPostList(stored: StoredPost[], now = Date.now(), limit = 12): { items: OldPost[]; scored: number; unscored: number } {
  const old = stored.filter((p) => ageOf(p, now) >= OLD_AFTER_DAYS);
  const scored = old.filter(current);
  const items = scored.map((p): OldPost => {
    const a = p.auto!, fixes = a.fixes || [];
    const gain = Math.min(100 - a.total, fixes.reduce((s, f) => s + (f.max - f.got), 0));
    return { logNo: p.logNo, url: p.url || "", title: p.title, publishedAt: p.publishedAt, ageDays: Math.floor(ageOf(p, now)), total: a.total, grade: a.grade, gain: Math.round(gain * 10) / 10, reactions: p.comments != null || p.likes != null ? (p.comments || 0) + (p.likes || 0) : null, fixes };
  }).filter((x) => x.gain >= 3 && x.fixes.length).sort((a, b) => b.gain - a.gain || (b.reactions || 0) - (a.reactions || 0)).slice(0, limit);
  return { items, scored: scored.length, unscored: old.length - scored.length };
}

/**
 * 아직 읽지 않은 예전 글을 몇 편 읽어 규칙으로 채점한다. 반응(댓글+공감)이 많았던 글부터 읽는다.
 * live는 방금 읽은 글 목록으로, 블로그 분석을 한 적이 없는 블로그도 여기서 후보를 얻는다.
 */
export async function scoreOldPosts(blogId: string, stored: StoredPost[], live: NaverPostItem[], n = 6, now = Date.now()): Promise<{ read: number; failed: string[] }> {
  const map = new Map<string, StoredPost>(stored.map((p) => [p.logNo, p]));
  live.forEach((p) => { if (!map.has(p.logNo)) map.set(p.logNo, { logNo: p.logNo, url: `https://blog.naver.com/${blogId}/${p.logNo}`, title: p.title, category: p.category, publishedAt: p.publishedAt, summary: p.summary, tags: [], ...(p.noReactions ? {} : { comments: p.comments, likes: p.likes }) }); });
  const todo = [...map.values()].filter((p) => p.title && ageOf(p, now) >= OLD_AFTER_DAYS && !current(p))
    .sort((a, b) => ((b.comments || 0) + (b.likes || 0)) - ((a.comments || 0) + (a.likes || 0)) || (b.publishedAt || "").localeCompare(a.publishedAt || "")).slice(0, n);
  const failed: string[] = [];
  let read = 0, failsInRow = 0;
  for (const p of todo) {
    try {
      const auto = await scorePost(blogId, p.logNo, p.title, p.auto?.topic || p.topic || "");
      await adminDb.collection("blogcheck_posts").doc(`${blogId}_${p.logNo}`).set(JSON.parse(JSON.stringify({ blogId, ...p, auto, seenAt: new Date().toISOString() })), { merge: true });
      read++; failsInRow = 0;
    } catch (e) {
      failed.push(`${p.title.slice(0, 20)}: ${e instanceof Error ? e.message : String(e)}`);
      if (++failsInRow >= 2) break;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  return { read, failed };
}
