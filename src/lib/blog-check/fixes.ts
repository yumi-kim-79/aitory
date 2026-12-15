// 규칙 검사 결과를 "고칠 점" 몇 줄로 묶는다. 글 목록 표에서 글마다 보여 주는 용도.
// 문구는 무엇이 부족한지와 어떻게 고치는지만 말하고, 겪지 않은 경험을 지어내 주지 않는다(질문으로 묻는다).
import { AXES, AxisKey, ITEMS } from "./rubric";
import type { RuleResult } from "./rules";

export interface PostFix { axis: AxisKey; label: string; got: number; max: number; text: string }

const max = (id: string) => ITEMS.find((i) => i.id === id)?.max ?? 0;
const names = (heads: string[]) => heads.slice(0, 2).map((h) => `"${h.length > 18 ? h.slice(0, 18) + "…" : h}"`).join(", ");
const r1 = (n: number) => Math.round(n * 10) / 10;

/** 잃은 점수가 큰 순서로 고칠 점을 돌려준다. title은 제목 원문. */
export function buildFixes(rule: RuleResult, title: string): PostFix[] {
  const S = rule.scores, M = rule.metrics;
  const core = rule.sections.filter((s) => !s.meta && s.chars > 40);
  const out: PostFix[] = [];
  const add = (axis: AxisKey, id: string, label: string, text: string) => {
    const m = max(id), got = r1(S[id] ?? 0);
    if (m - got >= 0.5) out.push({ axis, label, got, max: m, text });
  };

  const noFp = core.filter((s) => s.fpN < 2).map((s) => s.head);
  if (noFp.length) add("experience", "fpPerSec", "직접 해 본 문장", `소제목 ${core.length}곳 중 ${noFp.length}곳에 직접 해 본 문장이 부족해요(${names(noFp)} 등). 그 단계에서 실제로 무엇을 눌렀고 어떤 화면을 봤는지 떠올려 "제가 ~해 보니"처럼 두 문장씩 넣어 보세요.`);
  else if (!core.length) add("experience", "fpPerSec", "직접 해 본 문장", "소제목으로 나뉜 본문이 없어 경험 문장을 확인하지 못했어요. 소제목을 4~6개 두고, 각 소제목 아래에 직접 해 본 문장을 두 개씩 넣어 보세요.");
  add("experience", "photos", "사진·캡처", `사진·캡처가 ${M.imgN}장이에요. 실제 화면 캡처나 직접 찍은 사진을 단계마다 넣어 6장 이상, 가능하면 10장 안팎으로 맞춰 보세요.`);
  if (M.leftMarks) add("experience", "drafts", "남은 표시", `발행한 글에 【】 같은 작업 표시가 ${M.leftMarks}곳 남아 있어요. 지우거나 실제 내용으로 바꿔 주세요.`);

  const noFact = core.filter((s) => s.facts < 1).map((s) => s.head);
  if (noFact.length) add("expertise", "factsRule", "구체 정보", `소제목 ${noFact.length}곳에 숫자·날짜·버전·메뉴 경로 같은 구체 정보가 없어요(${names(noFact)} 등). "설정 > 계정 > 기기 관리", "2026년 12월 기준", "월 5만 회"처럼 확인할 수 있는 값을 넣어 보세요.`);

  const sum: string[] = [];
  if (!M.hasSummary) sum.push("글 맨 앞에 3줄 요약");
  if (!M.hasEnd) sum.push("글 끝에 정리 단락");
  if (sum.length) add("readability", "summary", "요약·정리", `${sum.join("과 ")}이 없어요. 읽는 사람이 결론을 먼저 알 수 있게 핵심 세 줄을 맨 위에 두고, 마지막에 "정리하면"으로 한 번 더 묶어 주세요.`);
  const st: string[] = [];
  if (M.longParas) st.push(`3줄을 넘는 긴 문단이 ${M.longParas}개 있어요. 두세 문장마다 줄을 나눠 주세요`);
  if (M.heads < 4 || M.heads > 6) st.push(`소제목이 ${M.heads}개예요. 4~6개가 읽기 좋아요`);
  if (st.length) add("readability", "structure", "문단·소제목", st.join(". ") + ".");
  const noOrd = core.filter((s) => s.ord < 2).map((s) => s.head);
  if (noOrd.length) add("readability", "order", "순서 표현", `소제목 ${noOrd.length}곳에 순서를 알려 주는 말이 부족해요(${names(noOrd)} 등). "먼저", "그다음", "이어서", "마지막으로"를 넣어 따라 하기 쉽게 써 보세요.`);

  if (M.hype) add("accuracy", "hype", "과장 표현", `"무조건", "최고" 같은 과장 표현이 ${M.hype}곳 있어요. 근거가 되는 수치나 조건으로 바꿔 쓰면 믿음이 가요.`);

  if (M.tLen > 20) add("title", "tLen", "제목 길이", `제목이 ${M.tLen}자예요("${title.length > 24 ? title.slice(0, 24) + "…" : title}"). 핵심 검색어를 앞에 두고 20자 안으로 줄여 보세요.`);
  add("title", "tChar", "제목 기호", "제목에 특수문자가 들어 있어요. 고유 명칭에 꼭 필요한 기호가 아니면 빼 주세요.");

  return out.sort((a, b) => (b.max - b.got) - (a.max - a.got)).slice(0, 6);
}

/** 축 이름(경험, 전문성 …)을 붙여 한 줄로 만든다. */
export const fixLine = (f: PostFix) => `${AXES.find((a) => a.key === f.axis)?.label || ""} · ${f.label} (${f.got}/${f.max}점)`;
