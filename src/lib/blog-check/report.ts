// 주간 리포트: 한 주의 발행·점수·노출 확인 결과와 다음 주 할 일을 묶는다. 화면 미리보기와 월요일 메일이 같은 내용을 쓴다.
import { adminDb } from "@/lib/firebase-admin";
import { scopedDocs } from "./guard";
import { fetchPostList } from "./naver-blog";
import { oldPostList, storedPosts, streakOf } from "./my-posts";
import { WATCH_COL, Watch } from "./watch";
import type { Prefs } from "./prefs";

const DAY = 86400000, KST = 9 * 3600000;
const kstDay = (t: number) => new Date(t + KST).toISOString().slice(0, 10);
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const r1 = (n: number) => Math.round(n * 10) / 10;

export interface Delta { now: number | null; before: number | null; diff: number | null }
export interface WeeklyReport {
  blogId: string; from: string; to: string; builtAt: string;
  posts: { count: number; before: number; goal: number; titles: string[]; weekStreak: number; lastPostDays: number | null };
  channel: Delta; ready: Delta;
  exposure: { found: { title: string; rank?: number; kwRank?: number | null; keyword?: string }[]; missing: { title: string; url: string }[]; waiting: number };
  todos: string[];
  headline: string;
}

function delta<T extends { date?: string }>(rows: T[], pick: (r: T) => number | undefined, from: string, to: string): Delta {
  const ok = rows.filter((r) => r.date && typeof pick(r) === "number").sort((a, b) => (a.date as string).localeCompare(b.date as string));
  const now = ok.filter((r) => (r.date as string) <= to && (r.date as string) >= from).pop();
  const before = ok.filter((r) => (r.date as string) < from).pop();
  const a = now ? (pick(now) as number) : null, b = before ? (pick(before) as number) : null;
  return { now: a, before: b, diff: a != null && b != null ? r1(a - b) : null };
}

/** endDay(YYYY-MM-DD, 한국 날짜)까지 7일을 묶는다. 월요일 메일은 어제(일요일)까지, 화면 미리보기는 오늘까지. */
export async function buildWeeklyReport(scope: { admin: boolean; sid: string }, prefs: Prefs, endDay = kstDay(Date.now())): Promise<WeeklyReport> {
  const blogId = prefs.blogId as string;
  const to = endDay, from = addDays(endDay, -6), prevFrom = addDays(endDay, -13);
  const goal = prefs.weeklyGoal || 3;
  const [live, stored, daily, ready, watchSnap] = await Promise.all([
    fetchPostList(blogId, 125, 10),
    storedPosts(blogId).catch(() => []),
    scopedDocs(scope, "blogcheck_daily", 400).then((d) => d.map((x) => x.data() as { date?: string; blogId?: string; ourChannelScore?: number })).catch(() => []),
    scopedDocs(scope, "blogcheck_ready", 200).then((d) => d.map((x) => x.data() as { date?: string; blogId?: string; score?: number })).catch(() => []),
    adminDb.collection(WATCH_COL).where("uid", "==", scope.sid).limit(200).get().then((s) => s.docs.map((d) => d.data() as Watch)).catch(() => [] as Watch[]),
  ]);
  const dayOf = (iso: string) => kstDay(Date.parse(iso));
  const inWeek = live.filter((p) => p.publishedAt && dayOf(p.publishedAt) >= from && dayOf(p.publishedAt) <= to);
  const before = live.filter((p) => p.publishedAt && dayOf(p.publishedAt) >= prevFrom && dayOf(p.publishedAt) < from).length;
  const streak = streakOf(live.map((p) => p.publishedAt), goal, Date.parse(`${to}T03:00:00Z`));
  const channel = delta(daily.filter((d) => !d.blogId || d.blogId === blogId), (d) => d.ourChannelScore, from, to);
  const rd = delta(ready.filter((d) => d.blogId === blogId), (d) => d.score, from, to);

  const exposure: WeeklyReport["exposure"] = { found: [], missing: [], waiting: 0 };
  for (const w of watchSnap.filter((x) => x.blogId === blogId)) {
    const last = (w.checks || []).filter((c) => dayOf(c.at) >= from && dayOf(c.at) <= to).pop();
    if (!last) { if (!w.done) exposure.waiting++; continue; }
    if (last.state === "found") exposure.found.push({ title: w.title, rank: last.rank, kwRank: last.kwRank, keyword: w.keyword });
    else if (last.state === "missing") exposure.missing.push({ title: w.title, url: w.url });
    else exposure.waiting++;
  }

  const todos: string[] = [];
  if (inWeek.length < goal) todos.push(`이번 주에는 ${goal}편 쓰기. 지난 7일은 ${inWeek.length}편이었습니다.`);
  else todos.push(`주 ${goal}편 흐름 이어 가기. 지난 7일에 ${inWeek.length}편을 썼습니다.`);
  if (exposure.missing.length) todos.push(`검색에 안 잡힌 글 손보기: "${exposure.missing[0].title.slice(0, 30)}"${exposure.missing.length > 1 ? ` 외 ${exposure.missing.length - 1}편` : ""}. 제목과 첫 문단에 검색어가 있는지, 다른 글과 내용이 겹치지 않는지 확인하세요.`);
  const old = oldPostList(stored).items[0];
  if (old) todos.push(`예전 글 한 편 고치기: "${old.title.slice(0, 30)}" (지금 ${old.total}점, 최대 +${old.gain}점). 가장 큰 고칠 점은 ${old.fixes[0].label}입니다.`);
  if (rd.now == null) todos.push("메이트 준비도를 한 번 계산해 두기. 다음 리포트부터 변화를 보여 드립니다.");
  else if (rd.now < 70) todos.push(`메이트 준비도 ${rd.now}점. 메이트 준비도 화면의 남은 일 맨 위 항목부터 채우세요.`);

  const up = channel.diff != null ? (channel.diff > 0 ? `블로그 점수 +${channel.diff}` : channel.diff < 0 ? `블로그 점수 ${channel.diff}` : "블로그 점수 그대로") : "";
  const headline = [`지난 7일 ${inWeek.length}편 발행`, streak.weekStreak ? `${streak.weekStreak}주 연속` : "연속 기록 없음", up].filter(Boolean).join(" · ");
  return {
    blogId, from, to, builtAt: new Date().toISOString(),
    posts: { count: inWeek.length, before, goal, titles: inWeek.slice(0, 8).map((p) => p.title), weekStreak: streak.weekStreak, lastPostDays: streak.lastPostDays },
    channel, ready: rd, exposure, todos: todos.slice(0, 4), headline,
  };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const md = (day: string) => `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일`;
const diffText = (d: Delta, unit = "점") => (d.now == null ? "기록 없음" : `${d.now}${unit}${d.diff == null ? "" : d.diff === 0 ? " (변화 없음)" : ` (${d.diff > 0 ? "+" : ""}${d.diff})`}`);

export const reportSubject = (r: WeeklyReport) => `[주간 리포트] ${r.headline}`;

/** 메일 본문. 메일 프로그램에서 그대로 보이도록 스타일을 태그에 직접 넣는다. */
export function reportHtml(r: WeeklyReport, siteUrl: string): string {
  const row = (label: string, value: string) => `<tr><td style="padding:8px 0;color:#667085;font-size:14px">${esc(label)}</td><td style="padding:8px 0;text-align:right;font-weight:700;font-size:15px;color:#101828">${esc(value)}</td></tr>`;
  const list = (items: string[]) => items.map((t) => `<li style="margin:0 0 8px">${esc(t)}</li>`).join("");
  return `<!doctype html><html lang="ko"><body style="margin:0;background:#f4f6f8;font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#101828">
<div style="max-width:560px;margin:0 auto;padding:24px 16px">
<p style="font-size:13px;color:#667085;margin:0 0 6px">${esc(md(r.from))} ~ ${esc(md(r.to))} · ${esc(r.blogId)}</p>
<h1 style="font-size:22px;margin:0 0 16px;line-height:1.35">${esc(r.headline)}</h1>
<div style="background:#fff;border-radius:14px;padding:16px 20px;margin-bottom:14px"><table style="width:100%;border-collapse:collapse">
${row("발행한 글", `${r.posts.count}편 (그 전 7일 ${r.posts.before}편)`)}${row("연속으로 쓴 주", `${r.posts.weekStreak}주`)}${row("블로그 점수", diffText(r.channel))}${row("메이트 준비도", diffText(r.ready))}${row("검색 노출 확인", `잡힘 ${r.exposure.found.length}편 · 안 잡힘 ${r.exposure.missing.length}편`)}
</table></div>
<div style="background:#fff;border-radius:14px;padding:16px 20px;margin-bottom:14px"><h2 style="font-size:16px;margin:0 0 10px">다음 주 할 일</h2><ol style="margin:0;padding-left:20px;font-size:14px;line-height:1.6">${list(r.todos)}</ol></div>
${r.posts.titles.length ? `<div style="background:#fff;border-radius:14px;padding:16px 20px;margin-bottom:14px"><h2 style="font-size:16px;margin:0 0 10px">이번에 올린 글</h2><ul style="margin:0;padding-left:20px;font-size:14px;line-height:1.6">${list(r.posts.titles)}</ul></div>` : ""}
<p style="text-align:center;margin:20px 0"><a href="${esc(siteUrl)}/blog-check/report" style="display:inline-block;background:#0891b2;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px;font-size:15px">리포트 자세히 보기</a></p>
<p style="font-size:12px;color:#98a2b3;line-height:1.6;text-align:center">주간 리포트 메일을 켜 두셔서 보내 드립니다. 그만 받으려면 주간 리포트 화면에서 메일 받기를 꺼 주세요.</p>
</div></body></html>`;
}
