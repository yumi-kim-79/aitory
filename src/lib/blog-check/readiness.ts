// 메이트 준비도: 내 블로그의 발행량·꾸준함·주제 집중도·인용수·글 품질을 이번 달 메이트 블로그들과 견준다.
// 네이버는 선정 기준을 인용수(두 달 전 달) 말고는 밝히지 않았다. 이 점수는 "지금 메이트인 블로그들과 얼마나 닮았는지"를 보는 우리 추정이다.
import { adminDb } from "@/lib/firebase-admin";
import { fetchBlogBasics, fetchPostList, NaverBlogBasics, NaverPostItem } from "./naver-blog";
import { mateTopicOf, normalizeMateTopic } from "./mate-topics";
import { PASS_LINE } from "./rubric";
import type { StoredPost } from "./analyze";

const DAY = 86400000;
// 기준값 계산 방식이 바뀌면 올린다. 저장된 값의 v가 다르면 다시 계산한다.
const BENCH_V = 2;
const kstDay = (t: number) => new Date(t + 9 * 3600000).toISOString().slice(0, 10);
const slug = (t: string) => t.replace(/[\/\s]+/g, "-");
const r1 = (n: number) => Math.round(n * 10) / 10;
/** 한국 시간 기준 "연-월"과 그달의 며칠째인지 */
const kstMonth = (t: number) => new Date(t + 9 * 3600000).toISOString().slice(0, 7);
const kstDate = (t: number) => new Date(t + 9 * 3600000).getUTCDate();

export interface Dist { n: number; min: number; p25: number; median: number; p75: number; max: number }
export function dist(values: number[]): Dist | null {
  const v = values.filter((x) => isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const q = (p: number) => { const i = (v.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return r1(v[lo] + (v[hi] - v[lo]) * (i - lo)); };
  return { n: v.length, min: v[0], p25: q(0.25), median: q(0.5), p75: q(0.75), max: v[v.length - 1] };
}

export interface Activity { posts30: number; activeDays30: number; reactions: number | null; lastPostDays: number | null }
/** 글 목록에서 최근 30일 발행 편수, 글 쓴 날 수, 글당 댓글+공감을 낸다. */
export function activityOf(posts: NaverPostItem[], now = Date.now()): Activity {
  const times = posts.map((p) => Date.parse(p.publishedAt)).filter((t) => isFinite(t));
  const in30 = times.filter((t) => now - t <= 30 * DAY);
  const react = posts.filter((p) => !p.noReactions).slice(0, 30);
  return {
    posts30: in30.length,
    activeDays30: Math.min(30, new Set(in30.map(kstDay)).size),
    reactions: react.length ? r1(react.reduce((s, p) => s + p.comments + p.likes, 0) / react.length) : null,
    lastPostDays: times.length ? Math.max(0, Math.floor((now - Math.max(...times)) / DAY)) : null,
  };
}

export interface MateBench {
  month: string; topic: string; listed: number; sampled: number; computedAt: string; v?: number;
  posts30: Dist | null; activeDays30: Dist | null; reactions: Dist | null; neighbors: Dist | null;
  /** 이번 달 인용수, 선정 기준 달 인용수, 누적 인용수 */
  citeMonth: Dist | null; citeSelection: Dist | null; citeTotal: Dist | null;
  monthNo?: number; selectionMonthNo?: number;
}

async function pool<T, R>(items: T[], size: number, fn: (x: T) => Promise<R>, deadline: number): Promise<R[]> {
  const out: R[] = [];
  let i = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (i < items.length && Date.now() < deadline) {
      const x = items[i++];
      try { out.push(await fn(x)); } catch { /* 한 블로그를 못 읽어도 나머지로 낸다 */ }
    }
  }));
  return out;
}

/** 주제의 가장 최근 메이트 명단(이번 달부터 석 달 전까지 차례로 찾는다). */
async function latestMateList(topic: string): Promise<{ month: string; mates: { blogId: string; citationsTotal: number }[] } | null> {
  const now = new Date(Date.now() + 9 * 3600000);
  for (let back = 0; back < 4; back++) {
    const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1)).toISOString().slice(0, 7);
    const d = (await adminDb.collection("blogcheck_mates").doc(`${month}_${slug(topic)}`).get()).data();
    if (Array.isArray(d?.mates) && d.mates.length) return { month, mates: d.mates };
  }
  return null;
}

/**
 * 주제별 메이트 기준값. 명단의 블로그마다 블로그 정보와 최근 글 목록을 읽어 중간값을 낸다.
 * 한 번 계산하면 7일 동안 다시 쓰고, 그 뒤 요청에서 새로 계산한다(네이버 블로그 공개 화면 자료이며 검색 API 자료가 아니다).
 */
export async function mateBenchmark(topicIn: string, opts: { force?: boolean; budgetMs?: number } = {}): Promise<MateBench | null> {
  const topic = normalizeMateTopic(topicIn);
  const list = await latestMateList(topic);
  if (!list) return null;
  const ref = adminDb.collection("blogcheck_mate_bench").doc(`${list.month}_${slug(topic)}`);
  const old = (await ref.get()).data() as MateBench | undefined;
  // 이번 달 인용수는 달이 바뀌면 0부터 다시 쌓이므로, 지난달에 읽은 기준값은 다시 쓰지 않는다
  const sameMonth = !!old && kstMonth(Date.parse(old.computedAt)) === kstMonth(Date.now());
  if (old && !opts.force && sameMonth && old.v === BENCH_V && Date.now() - Date.parse(old.computedAt) < 7 * DAY && old.sampled >= Math.min(5, old.listed)) return old;

  const ids = [...new Set(list.mates.map((m) => m.blogId).filter(Boolean))].slice(0, 60);
  const deadline = Date.now() + (opts.budgetMs ?? 35000);
  const now = Date.now();
  const rows = await pool(ids, 5, async (id) => {
    const [basics, posts] = await Promise.all([fetchBlogBasics(id), fetchPostList(id, 30, 8)]);
    return { basics, act: activityOf(posts, now) };
  }, deadline);
  if (!rows.length) return old ?? null;
  const cites = rows.map((r) => r.basics.citations).filter((c): c is NonNullable<NaverBlogBasics["citations"]> => !!c);
  const bench: MateBench = {
    month: list.month, topic, listed: ids.length, sampled: rows.length, computedAt: new Date().toISOString(), v: BENCH_V,
    posts30: dist(rows.map((r) => r.act.posts30)),
    activeDays30: dist(rows.map((r) => r.act.activeDays30)),
    reactions: dist(rows.map((r) => r.act.reactions ?? NaN)),
    neighbors: dist(rows.map((r) => r.basics.neighbors ?? NaN)),
    citeMonth: dist(cites.map((c) => c.month)),
    citeSelection: dist(cites.map((c) => c.selection)),
    citeTotal: dist(cites.length ? cites.map((c) => c.total) : list.mates.map((m) => m.citationsTotal)),
    monthNo: cites[0]?.monthNo, selectionMonthNo: cites[0]?.selectionMonthNo,
  };
  // 이번에 읽은 블로그가 예전보다 적으면(시간 부족·차단) 예전 값을 지킨다
  if (old && sameMonth && old.v === BENCH_V && old.sampled > bench.sampled && Date.now() - Date.parse(old.computedAt) < 30 * DAY) return old;
  try { await ref.set(JSON.parse(JSON.stringify(bench))); } catch (e) { console.error("[blog-check/ready] 기준값 저장 실패:", e instanceof Error ? e.message : e); }
  return bench;
}

export type PartKey = "cite" | "volume" | "steady" | "focus" | "quality";
export interface ReadyPart { key: PartKey; label: string; weight: number; ratio: number | null; mine: string; target: string; note: string; todo?: string }
export interface Readiness {
  blogId: string; blogName: string; topic: string; isMate: boolean;
  score: number; estimated: boolean; level: string; levelNote: string;
  parts: ReadyPart[]; todos: string[];
  bench: MateBench | null;
  mine: { posts30: number; activeDays30: number; lastPostDays: number | null; reactions: number | null; neighbors: number | null; citationsMonth: number | null; citationsFrom: string; focusShare: number | null; focusCount: number; quality: number | null; qualityCount: number };
  notes: string[];
  date: string;
}

const WEIGHT: Record<PartKey, number> = { cite: 30, volume: 25, steady: 15, focus: 20, quality: 10 };
const FOCUS_BAR = 0.8; // 최근 글의 80%가 선정 주제면 주제 집중도를 다 채운 것으로 본다(우리 기준)
const num = (n: number) => Math.round(n).toLocaleString("ko-KR");

export function levelOf(score: number): { level: string; note: string } {
  if (score >= 85) return { level: "선정권", note: "지금 메이트 블로그들과 거의 같은 수준입니다. 이 흐름을 두 달 유지하세요." };
  if (score >= 70) return { level: "가까움", note: "한두 가지만 채우면 메이트 블로그들과 비슷해집니다." };
  if (score >= 50) return { level: "준비 중", note: "기본은 갖췄습니다. 아래 할 일을 위에서부터 채워 보세요." };
  return { level: "시작 단계", note: "발행량과 주제 집중부터 차근차근 올려 보세요." };
}

export async function computeReadiness(blogId: string, topicIn: string, opts: { citationsMonth?: number | null; citationsFrom?: string } = {}): Promise<Readiness> {
  const notes: string[] = [];
  const [basics, posts, stored] = await Promise.all([
    fetchBlogBasics(blogId).catch((e) => { notes.push(`블로그 정보를 읽지 못했습니다(${e instanceof Error ? e.message : e}).`); return {} as NaverBlogBasics; }),
    fetchPostList(blogId, 30, 12),
    adminDb.collection("blogcheck_posts").where("blogId", "==", blogId).limit(800).get().then((s) => s.docs.map((d) => d.data() as StoredPost)).catch(() => [] as StoredPost[]),
  ]);
  if (!posts.length) throw new Error("블로그 글을 찾지 못했습니다. 아이디를 확인하세요.");
  const topic = normalizeMateTopic(topicIn || basics.mate?.topic || mateTopicOf(basics.topic || "") || "");
  if (!topic) throw new Error("준비할 메이트 주제를 골라 주세요.");
  const bench = await mateBenchmark(topic).catch((e) => { notes.push(`메이트 기준값을 만들지 못했습니다(${e instanceof Error ? e.message : e}).`); return null; });
  if (!bench) notes.push(`${topic} 주제의 메이트 명단이 아직 없어 메이트와 견주지 못했습니다. 메이트 분석에서 명단이 모이면 다시 눌러 주세요.`);
  else if (bench.sampled < bench.listed) notes.push(`메이트 ${bench.listed}곳 중 ${bench.sampled}곳을 읽어 낸 기준값입니다.`);

  const act = activityOf(posts);
  // 주제 집중도와 글 품질은 블로그 분석이 읽어 둔 최근 글에서 낸다
  const byNo = new Map(stored.map((p) => [p.logNo, p]));
  const recent = posts.slice(0, 30).map((p) => byNo.get(p.logNo)).filter((p): p is StoredPost => !!p);
  const topics = recent.map((p) => p.auto?.topic || p.topic || "").filter(Boolean);
  const focusShare = topics.length >= 3 ? topics.filter((t) => mateTopicOf(t) === topic).length / topics.length : null;
  const scores = recent.map((p) => p.auto?.total).filter((n): n is number => typeof n === "number");
  const quality = scores.length >= 3 ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
  if (focusShare == null || quality == null) notes.push("블로그 분석을 한 번 실행하면 최근 글의 주제와 점수를 읽어 주제 집중도와 글 품질까지 계산합니다.");

  const isMate = !!basics.mate?.is;
  const citationsMonth = basics.citations ? basics.citations.month : opts.citationsMonth ?? null;
  const citationsFrom = basics.citations ? "네이버 공개 자료" : citationsMonth != null ? opts.citationsFrom || "직접 입력" : "";

  const parts: ReadyPart[] = [];
  const cap = (n: number) => Math.max(0, Math.min(1, n));
  {
    // 메이트 기준값은 최대 7일 전에 읽은 값이다. 이번 달 인용수는 날마다 쌓이므로,
    // 읽은 날이 이번 달이 아니면 쓰지 않고, 이번 달이면 오늘 날짜에 맞춰 늘려서 견준다.
    const readAt = bench ? Date.parse(bench.computedAt) : NaN;
    const usable = !!bench?.citeMonth && kstMonth(readAt) === kstMonth(Date.now());
    const grow = usable ? Math.max(1, kstDate(Date.now()) / kstDate(readAt)) : 1;
    const cut = usable ? Math.round(bench!.citeMonth!.min * grow) : null;
    const mid = usable ? Math.round(bench!.citeMonth!.median * grow) : null;
    if (bench?.citeMonth && !usable) notes.push("메이트 인용수 기준값이 지난달에 읽은 값이라 인용수 항목은 빼고 계산했습니다. 잠시 뒤 다시 눌러 주세요.");
    const ratio = citationsMonth != null && cut != null ? (cut > 0 ? cap(citationsMonth / cut) : 1) : null;
    parts.push({
      key: "cite", label: "AI 브리핑 인용수", weight: WEIGHT.cite, ratio,
      mine: citationsMonth != null ? `이번 달 ${num(citationsMonth)}회` : "모름",
      target: cut != null ? `메이트 최저 ${num(cut)}회 · 중간 ${num(mid as number)}회${grow > 1 ? ` (${kstDate(readAt)}일에 읽은 값을 오늘 날짜에 맞춰 늘린 어림)` : ""}` : "기준 없음",
      note: citationsMonth == null ? "메이트가 아닌 블로그의 인용수는 네이버가 공개하지 않습니다. 내 블로그 통계에서 본 이번 달 인용수를 넣으면 계산에 넣습니다." : "같은 달(이번 달) 인용수끼리 견줍니다. 실제 선정은 두 달 전 달 인용수로 정해집니다.",
      todo: ratio != null && ratio < 1 && cut != null ? `인용수를 이번 달 ${num(cut - (citationsMonth || 0))}회 더 올리기. 질문에 바로 답하는 문단(요약·Q&A)을 넣은 글이 인용에 잘 잡힙니다.` : undefined,
    });
  }
  {
    const med = bench?.posts30?.median ?? null;
    const ratio = med != null ? (med > 0 ? cap(act.posts30 / med) : 1) : null;
    parts.push({
      key: "volume", label: "발행량", weight: WEIGHT.volume, ratio,
      mine: `최근 30일 ${act.posts30}편`, target: med != null ? `메이트 중간 ${Math.round(med)}편` : "기준 없음",
      note: "최근 30일 동안 올린 글 수입니다.",
      todo: ratio != null && ratio < 1 && med != null ? `한 달에 ${Math.ceil(med - act.posts30)}편 더 쓰기(주 ${Math.max(1, Math.ceil(med / 4.3))}편 흐름).` : undefined,
    });
  }
  {
    const med = bench?.activeDays30?.median ?? null;
    const ratio = med != null ? (med > 0 ? cap(act.activeDays30 / med) : 1) : null;
    parts.push({
      key: "steady", label: "꾸준함", weight: WEIGHT.steady, ratio,
      mine: `30일 중 ${act.activeDays30}일 발행`, target: med != null ? `메이트 중간 ${Math.round(med)}일` : "기준 없음",
      note: "몰아서 올리기보다 여러 날에 나눠 올렸는지 봅니다.",
      todo: ratio != null && ratio < 1 && med != null ? `글 쓰는 날을 한 달에 ${Math.ceil(med - act.activeDays30)}일 더 늘리기. 몰아 쓴 글은 예약 발행으로 나눠 올리세요.` : undefined,
    });
  }
  {
    const ratio = focusShare != null ? cap(focusShare / FOCUS_BAR) : null;
    parts.push({
      key: "focus", label: "주제 집중도", weight: WEIGHT.focus, ratio,
      mine: focusShare != null ? `최근 ${topics.length}편 중 ${Math.round(focusShare * 100)}%가 ${topic}` : "모름",
      target: `${Math.round(FOCUS_BAR * 100)}% 이상(우리 기준)`,
      note: "메이트는 주제별로 뽑으므로 최근 글이 한 주제에 모여 있어야 합니다. 글마다 네이버 주제 설정을 읽어 계산합니다.",
      todo: ratio != null && ratio < 1 ? `${topic} 주제 글 비율 높이기. 다음 글 ${Math.max(1, Math.ceil((FOCUS_BAR - (focusShare || 0)) * topics.length))}편은 ${topic} 주제로 쓰고, 발행할 때 주제 설정도 ${topic}에 맞추세요.` : undefined,
    });
  }
  {
    const ratio = quality != null ? cap(quality / PASS_LINE) : null;
    parts.push({
      key: "quality", label: "글 품질", weight: WEIGHT.quality, ratio,
      mine: quality != null ? `최근 ${scores.length}편 평균 ${r1(quality)}점` : "모름", target: `${PASS_LINE}점(글 진단 합격선)`,
      note: "글 진단 규칙 점수의 평균입니다.",
      todo: ratio != null && ratio < 1 ? "점수가 낮은 글부터 고치기. 내 글 관리에서 '예전 글 6편 더 읽기'를 누르면 손볼 글과 고칠 점을 골라 드립니다." : undefined,
    });
  }
  const known = parts.filter((p) => p.ratio != null);
  const kw = known.reduce((s, p) => s + p.weight, 0);
  const score = kw ? r1((known.reduce((s, p) => s + p.weight * (p.ratio as number), 0) / kw) * 100) : 0;
  const todos = parts.filter((p) => p.todo && p.ratio != null).sort((a, b) => b.weight * (1 - (b.ratio as number)) - a.weight * (1 - (a.ratio as number))).map((p) => p.todo as string);
  // 선정은 인용수로 정해지므로, 인용수를 모르는 채로 높은 점수가 나와도 "선정권"이라고 하지 않는다
  const noCite = parts.find((p) => p.key === "cite")?.ratio == null;
  const lv = !known.length ? { level: "계산 못 함", note: "견줄 자료를 하나도 읽지 못해 점수를 내지 못했습니다. 아래 안내를 보고 다시 눌러 주세요." }
    : !bench ? { level: "메이트 기준 없음", note: "이 주제의 메이트 명단이 아직 없어 메이트와 견주지 못했습니다. 지금 점수는 주제 집중도와 글 품질만 본 값입니다." }
    : noCite && score >= 70 ? { level: "인용수 확인 필요", note: "인용수를 빼고 보면 메이트 블로그들과 비슷합니다. 다만 선정은 인용수로 정해지니, 이번 달 인용수를 넣어 실제 거리를 확인하세요." } : levelOf(score);
  return {
    blogId, blogName: basics.blogName || basics.nickname || blogId, topic, isMate,
    score, estimated: known.length < parts.length, level: lv.level, levelNote: lv.note,
    parts, todos, bench,
    mine: { posts30: act.posts30, activeDays30: act.activeDays30, lastPostDays: act.lastPostDays, reactions: act.reactions, neighbors: basics.neighbors ?? null, citationsMonth, citationsFrom, focusShare, focusCount: topics.length, quality: quality != null ? r1(quality) : null, qualityCount: scores.length },
    notes, date: kstDay(Date.now()),
  };
}
