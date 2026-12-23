import { BLOG_A, BLOG_B, OVERALL_WEIGHT, estimateTopViews, blogGradeOf, viewStage } from "./rubric";
import { factCount, hasFirstPerson, hypeCount, sentencesOf } from "./rules";
import type { RssPost } from "./rss";

/** 자동으로 알 수 없어 직접 입력하는 값 */
export interface ManualStats {
  neighbors?: number;
  todayVisitors?: number;
  avgVisitors?: number; // 최근 며칠 하루 평균 방문자
  totalVisitors?: number;
  totalPosts?: number;
  firstPostDate?: string; // YYYY-MM-DD
  avgReactions?: number; // 글당 댓글+공감
}
/** 글 진단으로 채점해 둔 글들의 평균 */
export interface ScoredAvg {
  count: number;
  total: number;
  experience: number; // 0~1
  expertise: number;
  readability: number;
  photos: number;
  /** 본문을 읽은 글들의 구조 신호 (가독성 계산용) */
  struct?: { count: number; heads: number; listRate: number; textRatio: number; videoRate: number } | null;
  /** 최근 글의 네이버 주제 분포. 글별 주제를 읽지 못했으면 null */
  topic?: { count: number; name: string; share: number } | null;
}
export interface SubScore { label: string; value: string; got: number | null; max: number; note?: string }
export interface AxisScore { key: string; label: string; max: number; got: number | null; subs: SubScore[] }
export interface IndexScore { label: string; score: number; grade: string; estimated: boolean; axes: AxisScore[] }
export interface BlogDiagnosis {
  a: IndexScore;
  b: IndexScore;
  overall: { score: number; grade: string; estimated: boolean };
  stats: {
    posts30d: number; activeDays30: number; emptyDays30: number; coverageDays: number; perDay: number;
    uniqueTitleRate: number; avgTitleLen: number; longTitleRate: number; lastPostDays: number | null;
  };
  calendar: { date: string; count: number }[];
  /** 발행 습관: 요일별(월~일)·시간대별 발행 건수와 가장 길게 쉰 날 수. 최근 발행 현황 기간 기준, 한국 시간. */
  rhythm?: { weekdays: number[]; slots: { label: string; count: number }[]; maxGap: number; total: number };
  topics: { name: string; count: number }[];
}

const DAY = 86400000;
const kstDay = (iso: string | number | Date) => new Date(new Date(iso).getTime() + 9 * 3600000).toISOString().slice(0, 10);
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const r1 = (n: number) => Math.round(n * 10) / 10;

function axis(key: string, label: string, max: number, subs: SubScore[]): AxisScore {
  const known = subs.filter((s) => s.got != null);
  if (!known.length) return { key, label, max, got: null, subs };
  const kMax = known.reduce((s, x) => s + x.max, 0);
  const got = (known.reduce((s, x) => s + (x.got || 0), 0) / kMax) * max;
  return { key, label, max, got: r1(got), subs };
}
function index(label: string, axes: AxisScore[]): IndexScore {
  const known = axes.filter((a) => a.got != null);
  const kMax = known.reduce((s, a) => s + a.max, 0);
  const score = kMax ? r1((known.reduce((s, a) => s + (a.got || 0), 0) / kMax) * 100) : 0;
  const estimated = known.length < axes.length || axes.some((a) => a.subs.some((s) => s.got == null));
  return { label, score, grade: blogGradeOf(score), estimated, axes };
}

export function diagnoseBlog(posts: RssPost[], manual: ManualStats, scored: ScoredAvg | null, now = Date.now()): BlogDiagnosis {
  const dated = posts.filter((p) => p.publishedAt).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  const times = dated.map((p) => new Date(p.publishedAt).getTime());
  const oldest = times.length ? times[times.length - 1] : now;
  const coverageDays = Math.max(1, Math.min(90, Math.ceil((now - oldest) / DAY)));
  const win = Math.min(30, coverageDays);
  const byDay = new Map<string, number>();
  dated.forEach((p) => byDay.set(kstDay(p.publishedAt), (byDay.get(kstDay(p.publishedAt)) || 0) + 1));
  const calendar: { date: string; count: number }[] = [];
  for (let i = 36; i >= 0; i--) {
    const d = kstDay(now - i * DAY);
    calendar.push({ date: d, count: byDay.get(d) || 0 });
  }
  const lastWin = calendar.slice(-win);
  const activeDays = lastWin.filter((d) => d.count > 0).length;
  const posts30d = calendar.slice(-30).reduce((s, d) => s + d.count, 0);
  let maxGap = 0, gap = 0;
  lastWin.forEach((d) => { gap = d.count ? 0 : gap + 1; maxGap = Math.max(maxGap, gap); });
  const weekdays = [0, 0, 0, 0, 0, 0, 0];
  const slots = [{ label: "새벽 0~6시", count: 0 }, { label: "오전 6~12시", count: 0 }, { label: "오후 12~18시", count: 0 }, { label: "저녁 18~24시", count: 0 }];
  let rhythmTotal = 0;
  dated.forEach((p) => {
    const t = new Date(p.publishedAt).getTime();
    if (now - t > 37 * DAY) return;
    const k = new Date(t + 9 * 3600000);
    weekdays[(k.getUTCDay() + 6) % 7]++;
    slots[Math.floor(k.getUTCHours() / 6)].count++;
    rhythmTotal++;
  });
  const titles = posts.map((p) => p.title.replace(/\s/g, ""));
  const uniqueTitleRate = titles.length ? new Set(titles).size / titles.length : 1;
  const tLens = posts.map((p) => [...p.title].length);
  const avgTitleLen = tLens.length ? tLens.reduce((a, b) => a + b, 0) / tLens.length : 0;
  const longTitleRate = tLens.length ? tLens.filter((n) => n > 20).length / tLens.length : 0;
  const lastPostDays = times.length ? Math.floor((now - times[0]) / DAY) : null;
  const perDay = dated.filter((p) => now - new Date(p.publishedAt).getTime() <= coverageDays * DAY).length / coverageDays;

  const topicMap = new Map<string, number>();
  posts.forEach((p) => topicMap.set(p.category || "분류 없음", (topicMap.get(p.category || "분류 없음") || 0) + 1));
  const topics = [...topicMap.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);

  // ---- A. 최적화 지수 ----
  const years = manual.firstPostDate ? (now - new Date(manual.firstPostDate).getTime()) / (365 * DAY) : null;
  const A = BLOG_A;
  // 하루 방문자: 최근 며칠 평균이 있으면 그 값, 없으면 오늘(아직 진행 중)과 운영 기간 전체 평균 중 큰 값
  const lifeDays = manual.firstPostDate ? Math.max(1, (now - new Date(manual.firstPostDate).getTime()) / DAY) : null;
  const lifeAvg = manual.totalVisitors != null && lifeDays ? Math.round(manual.totalVisitors / lifeDays) : null;
  const visitors = manual.avgVisitors ?? (manual.todayVisitors != null || lifeAvg != null ? Math.max(manual.todayVisitors ?? 0, lifeAvg ?? 0) : undefined);
  // 인기글 조회수는 읽을 수 없어, 주간 방문자 수에서 어림한다
  const views = visitors != null ? estimateTopViews(visitors * 7) : null;
  const stage = views != null ? viewStage(views) : 0;
  const aAxes: AxisScore[] = [
    axis("expertise", "운영 이력", 25, [
      { label: "운영 기간", value: years != null ? `${r1(years)}년` : "입력 필요", max: A.yearsMax, got: years != null ? A.yearsMax * clamp01(years / A.fullYears) : null, note: `${A.fullYears}년이면 만점` },
      { label: "총 게시물 수", value: manual.totalPosts != null ? `${manual.totalPosts.toLocaleString()}건` : "입력 필요", max: A.postsMax, got: manual.totalPosts != null ? A.postsMax * clamp01(manual.totalPosts / A.fullPosts) : null, note: `${A.fullPosts.toLocaleString()}건이면 만점` },
    ]),
    axis("trust", "신뢰성", 25, [
      { label: `최근 ${win}일 중 발행한 날`, value: `${activeDays}일`, max: 10, got: 10 * clamp01(activeDays / (win * 0.7)) },
      { label: "가장 길게 글이 없던 기간", value: `${maxGap}일`, max: 7.5, got: 7.5 * clamp01(1 - maxGap / 14) },
      { label: "제목 고유 비율", value: `${Math.round(uniqueTitleRate * 100)}%`, max: 7.5, got: 7.5 * clamp01((uniqueTitleRate - 0.5) / 0.5) },
    ]),
    axis("reach", "반응·확산도", 35, [
      { label: "최근 7일 인기글 조회수", value: views != null ? `약 ${views.toLocaleString()}회 (${stage}/10단계)` : "입력 필요", max: 17.5, got: views != null ? 17.5 * (stage / 10) : null, note: "조회수는 공개되지 않아 하루 방문자 수로 어림" },
      { label: "글당 댓글+공감", value: manual.avgReactions != null ? `${manual.avgReactions}개` : "입력 필요", max: 10.5, got: manual.avgReactions != null ? 10.5 * clamp01(manual.avgReactions / A.reactionGoalPerPost) : null },
      { label: "이웃 수", value: manual.neighbors != null ? `${manual.neighbors.toLocaleString()}명` : "입력 필요", max: 7, got: manual.neighbors != null ? 7 * clamp01(manual.neighbors / A.neighborGoal) : null, note: `목표 ${A.neighborGoal.toLocaleString()}명` },
    ]),
    axis("fresh", "최신성", 15, [
      { label: "마지막 발행", value: lastPostDays == null ? "글 없음" : lastPostDays === 0 ? "오늘" : `${lastPostDays}일 전`, max: 15, got: lastPostDays == null ? 0 : lastPostDays <= 1 ? 15 : lastPostDays <= 3 ? 12 : lastPostDays <= 7 ? 9 : lastPostDays <= 14 ? 5 : lastPostDays <= 30 ? 2 : 0 },
    ]),
  ];

  // ---- B. 메이트 적합도 ----
  const sums = posts.map((p) => p.summary);
  const fpRate = sums.length ? sums.filter((s) => sentencesOf(s).some(hasFirstPerson)).length / sums.length : 0;
  const factRate = sums.length ? sums.filter((s) => factCount(s) >= 1).length / sums.length : 0;
  const hypePosts = posts.filter((p) => hypeCount(p.title + " " + p.summary) > 0).length;
  const hypeRate = posts.length ? hypePosts / posts.length : 0;
  const B = BLOG_B;
  const st = scored?.struct || null;
  const bAxes: AxisScore[] = [
    axis("exp", "전문성·경험", 25, scored && scored.count
      ? [
          { label: "경험(1인칭) 점수", value: `${Math.round(scored.experience * 100)}/100`, max: 8, got: 8 * scored.experience, note: `채점한 글 ${scored.count}편 평균(최근 글일수록 크게 반영)` },
          { label: "정보성 점수", value: `${Math.round(scored.expertise * B.infoScale * 100)}/100`, max: 8, got: 8 * scored.expertise * B.infoScale },
          { label: "글당 사진 수", value: `${r1(scored.photos)}장`, max: 6, got: 6 * clamp01(scored.photos / B.fullPhotos), note: `${B.fullPhotos}장이면 만점` },
          { label: "동영상을 넣은 글", value: st ? `${Math.round(st.videoRate * 100)}%` : "확인 필요", max: 3, got: st ? 3 * clamp01(st.videoRate / 0.3) : null },
        ]
      : [
          { label: "1인칭 어휘가 보이는 글", value: `${Math.round(fpRate * 100)}%`, max: 10, got: 10 * clamp01(fpRate / 0.6), note: "RSS 요약문 기준 추정" },
          { label: "구체 사실이 보이는 글", value: `${Math.round(factRate * 100)}%`, max: 8, got: 8 * clamp01(factRate / 0.8), note: "RSS 요약문 기준 추정" },
          { label: "글당 사진 수", value: "글 진단 필요", max: 7, got: null },
        ]),
    axis("topic", "주제 일관성", 20, [
      scored?.topic && scored.topic.count >= 5
        ? { label: `최근 ${scored.topic.count}건 중 가장 많은 주제`, value: `${scored.topic.name} ${Math.round(scored.topic.share * 100)}%`, max: 20, got: 20 * clamp01(scored.topic.share), note: "네이버 주제 분류 기준, 100%면 만점" }
        : { label: "가장 많은 주제의 비중", value: "글별 네이버 주제를 읽지 못함", max: 20, got: null, note: "이 항목은 빼고 계산" },
    ]),
    axis("honest", "진정성·투명성", 20, [
      { label: "과장 표현이 있는 글", value: `${hypePosts}편 (${Math.round(hypeRate * 100)}%)`, max: 20, got: 20 * clamp01(1 - hypeRate * 2) },
    ]),
    axis("read", "가독성", 20, st && st.count
      ? [
          { label: "글당 소제목 수", value: `${r1(st.heads)}개`, max: 10, got: 10 * clamp01(st.heads / B.fullHeads), note: `본문을 읽은 ${st.count}편 평균, ${B.fullHeads}개 이상이면 만점` },
          { label: "목록·표를 쓴 글", value: `${Math.round(st.listRate * 100)}%`, max: 5, got: 5 * clamp01(st.listRate) },
          { label: "사진 대비 설명 글", value: `${Math.round(st.textRatio * 100)}%`, max: 5, got: 5 * clamp01(st.textRatio), note: `사진 1장당 ${B.charsPerPhoto}자 목표` },
        ]
      : [{ label: "글 구조", value: "분석하기를 누르면 본문을 읽어 채웁니다", max: 20, got: null }]),
    axis("active", "활동성·최신성", 15, [
      { label: `최근 ${coverageDays}일 하루 평균 발행`, value: `${r1(perDay)}건`, max: 15, got: 15 * clamp01(perDay / 1) },
    ]),
  ];
  aAxes.forEach((a) => a.subs.forEach((s) => { if (s.got != null) s.got = r1(s.got); }));
  bAxes.forEach((a) => a.subs.forEach((s) => { if (s.got != null) s.got = r1(s.got); }));

  const a = index(A.label, aAxes);
  // 인기글 조회수는 공개되지 않아 방문자 수로 어림한 값이므로, 이 지수는 추정으로 표시한다
  if (views != null) a.estimated = true;
  const b = index(B.label, bAxes);
  const score = r1(a.score * OVERALL_WEIGHT.a + b.score * OVERALL_WEIGHT.b);
  return {
    a, b,
    overall: { score, grade: blogGradeOf(score), estimated: a.estimated || b.estimated },
    stats: { posts30d, activeDays30: activeDays, emptyDays30: win - activeDays, coverageDays, perDay: r1(perDay), uniqueTitleRate, avgTitleLen: r1(avgTitleLen), longTitleRate, lastPostDays },
    calendar,
    rhythm: { weekdays, slots, maxGap, total: rhythmTotal },
    topics: topics.slice(0, 8),
  };
}

/** RSS만으로 보는 글별 빠른 신호 (제목 규칙 + 요약문). 정식 점수는 글 진단으로 채점한다. */
export function quickTitleCheck(title: string): { ok: boolean; issues: string[] } {
  const issues: string[] = [];
  const len = [...title].length;
  if (len > 20) issues.push(`제목 ${len}자`);
  if (/[,?!()"'“”‘’…|·:~\[\]]|\p{Extended_Pictographic}/u.test(title)) issues.push("특수문자");
  if (hypeCount(title) > 0) issues.push("과장 표현");
  return { ok: issues.length === 0, issues };
}
