// 구글 기준 점검. 티스토리·워드프레스처럼 구글·다음 검색으로 읽히는 글에 쓴다.
// 네이버 기준 채점(rules.ts)과 따로, 검색 결과에 어떻게 보이고 검색 로봇이 어떻게 읽는지를 항목별로 본다.
// 기준은 구글 검색 센터 문서의 권장 사항(제목, 요약문, 소제목 구조, 사진 설명글, 링크)이고, 글자 수 숫자는 한글 검색 결과에서 잘리는 길이를 어림한 값이다.
import type { SeoFacts } from "./web-post";

export type SeoState = "ok" | "warn" | "bad" | "info";
export interface SeoItem { key: string; label: string; state: SeoState; value: string; fix?: string }
export interface SeoCheck { items: SeoItem[]; ok: number; total: number; score: number; /** 글 화면을 읽어 본 것인지(주소 진단), 붙여넣은 글만 본 것인지 */ full: boolean }

export const SEO_TITLE_MAX = 32; // 한글 제목이 구글 검색 결과에서 잘리기 시작하는 어림 길이
export const SEO_DESC: [number, number] = [50, 160];

const norm = (s: string) => s.replace(/\s/g, "").toLowerCase();

/** 붙여넣은 글만으로 볼 수 있는 항목(제목, 검색어, 소제목, 첫 문단) */
function textItems(title: string, body: string, keyword: string, heads: number): SeoItem[] {
  const items: SeoItem[] = [];
  const tLen = title.trim().length;
  items.push(tLen === 0 ? { key: "title", label: "제목 길이", state: "bad", value: "제목 없음", fix: "글 제목을 넣어 주세요." }
    : tLen > SEO_TITLE_MAX ? { key: "title", label: "제목 길이", state: "warn", value: `${tLen}자`, fix: `검색 결과에서 뒤가 잘릴 수 있습니다. 핵심 말을 앞쪽 ${SEO_TITLE_MAX}자 안에 두세요.` }
    : tLen < 12 ? { key: "title", label: "제목 길이", state: "warn", value: `${tLen}자`, fix: "제목이 짧아 무슨 글인지 알기 어렵습니다. 무엇을, 누구에게 알려 주는 글인지 보태 주세요." }
    : { key: "title", label: "제목 길이", state: "ok", value: `${tLen}자` });
  if (keyword.trim()) {
    const k = norm(keyword), t = norm(title);
    const at = t.indexOf(k);
    const words = keyword.trim().split(/\s+/).filter(Boolean);
    const allIn = words.every((w) => t.includes(norm(w)));
    items.push(at >= 0 && at <= Math.max(8, t.length / 2) ? { key: "kwTitle", label: "제목 속 검색어", state: "ok", value: "앞쪽에 있음" }
      : at >= 0 || allIn ? { key: "kwTitle", label: "제목 속 검색어", state: "warn", value: at >= 0 ? "뒤쪽에 있음" : "낱말이 흩어져 있음", fix: `"${keyword.trim()}"를 제목 앞쪽에 붙여 쓰면 검색 결과에서 눈에 띕니다.` }
      : { key: "kwTitle", label: "제목 속 검색어", state: "bad", value: "없음", fix: `제목에 "${keyword.trim()}"를 넣어 주세요.` });
    const first = norm(body.replace(/^##.*$/gm, "").trim().slice(0, 300));
    items.push(words.every((w) => first.includes(norm(w))) ? { key: "kwIntro", label: "첫 문단 속 검색어", state: "ok", value: "있음" }
      : { key: "kwIntro", label: "첫 문단 속 검색어", state: "warn", value: "없음", fix: "첫 두세 문장에 검색어와 글의 결론을 적어 주세요. 요약문을 따로 안 쓰면 이 부분이 검색 결과에 나옵니다." });
  }
  items.push(heads >= 2 ? { key: "heads", label: "소제목", state: "ok", value: `${heads}개` }
    : { key: "heads", label: "소제목", state: "warn", value: `${heads}개`, fix: "내용을 2개 이상 소제목으로 나눠 주세요. 글쓰기 화면의 '제목2'·'제목3' 서식을 써야 검색 로봇이 소제목으로 읽습니다." });
  return items;
}

/** 글 화면을 읽었을 때 더 보는 항목 */
function pageItems(seo: SeoFacts): SeoItem[] {
  const items: SeoItem[] = [];
  if (seo.noindex) items.push({ key: "noindex", label: "검색 허용", state: "bad", value: "검색 제외 표시 있음", fix: "이 글에는 검색에서 빼 달라는 표시(noindex)가 있습니다. 블로그 설정이나 검색 최적화 플러그인에서 풀어야 검색에 나옵니다." });
  else items.push({ key: "noindex", label: "검색 허용", state: "ok", value: "허용" });
  const dLen = seo.description.length;
  items.push(dLen === 0 ? { key: "desc", label: "검색 결과 요약문", state: "bad", value: "없음", fix: "요약문(메타 설명)이 없습니다. 글의 결론을 한두 문장으로 적어 넣어 주세요." }
    : dLen < SEO_DESC[0] ? { key: "desc", label: "검색 결과 요약문", state: "warn", value: `${dLen}자`, fix: `요약문이 짧습니다. ${SEO_DESC[0]}자 이상으로, 이 글에서 얻는 답을 적어 주세요.` }
    : { key: "desc", label: "검색 결과 요약문", state: "ok", value: `${dLen}자${dLen > SEO_DESC[1] ? " (뒤는 잘려 보임)" : ""}` });
  items.push(seo.imgs === 0 ? { key: "alt", label: "사진 설명글", state: "info", value: "사진 없음" }
    : seo.imgsNoAlt === 0 ? { key: "alt", label: "사진 설명글", state: "ok", value: `${seo.imgs}장 모두 있음` }
    : { key: "alt", label: "사진 설명글", state: seo.imgsNoAlt === seo.imgs ? "bad" : "warn", value: `${seo.imgs}장 중 ${seo.imgsNoAlt}장 없음`, fix: "사진마다 무엇을 찍은 사진인지 설명글(대체 텍스트)을 넣어 주세요. 이미지 검색에 잡히고, 사진이 안 뜰 때도 내용이 전해집니다." });
  items.push(seo.linksIn > 0 ? { key: "linkIn", label: "내 다른 글 링크", state: "ok", value: `${seo.linksIn}개` }
    : { key: "linkIn", label: "내 다른 글 링크", state: "warn", value: "없음", fix: "관련된 내 글 한두 편을 본문에서 이어 주세요. 검색 로봇이 다른 글을 찾아가고, 읽는 사람도 더 머뭅니다." });
  items.push(seo.linksOut > 0 ? { key: "linkOut", label: "출처 링크", state: "ok", value: `${seo.linksOut}개` }
    : { key: "linkOut", label: "출처 링크", state: "info", value: "없음", fix: "수치나 공식 안내를 옮겼다면 원문 링크를 달아 주세요." });
  items.push(seo.h1 === 1 ? { key: "h1", label: "큰 제목(h1)", state: "ok", value: "1개" }
    : { key: "h1", label: "큰 제목(h1)", state: "info", value: `${seo.h1}개`, fix: seo.h1 === 0 ? "화면에 큰 제목 표시(h1)가 없습니다. 스킨·테마가 글 제목을 h1로 내보내는지 확인해 보세요." : "큰 제목 표시(h1)가 여러 개입니다. 본문 소제목은 '제목2'부터 쓰는 편이 좋습니다. 스킨·테마 때문일 수도 있습니다." });
  items.push(seo.ogImage ? { key: "og", label: "공유할 때 대표 사진", state: "ok", value: "있음" }
    : { key: "og", label: "공유할 때 대표 사진", state: "warn", value: "없음", fix: "대표 사진을 정해 주세요. 카카오톡·SNS에 공유될 때 사진이 함께 나옵니다." });
  items.push(seo.viewport ? { key: "mobile", label: "휴대폰 화면 맞춤", state: "ok", value: "되어 있음" }
    : { key: "mobile", label: "휴대폰 화면 맞춤", state: "bad", value: "안 되어 있음", fix: "휴대폰 화면에 맞추는 설정이 없습니다. 반응형 스킨·테마로 바꿔 주세요." });
  items.push(seo.jsonLd ? { key: "ld", label: "글 정보 표시(구조화 데이터)", state: "ok", value: "있음" }
    : { key: "ld", label: "글 정보 표시(구조화 데이터)", state: "info", value: "없음", fix: "글쓴이·발행일을 검색 로봇에 알려 주는 표시가 없습니다. 워드프레스는 검색 최적화 플러그인으로 넣을 수 있습니다." });
  return items;
}

export function seoCheck(input: { title: string; body: string; keyword?: string; heads: number; seo?: SeoFacts | null }): SeoCheck {
  const title = input.seo?.titleTag ? input.title || input.seo.titleTag : input.title;
  const heads = input.seo ? Math.max(input.heads, input.seo.h2 + input.seo.h3) : input.heads;
  const items = [...textItems(title, input.body, input.keyword || "", heads), ...(input.seo ? pageItems(input.seo) : [])];
  const graded = items.filter((i) => i.state !== "info");
  const ok = graded.filter((i) => i.state === "ok").length;
  const pts = graded.reduce((s, i) => s + (i.state === "ok" ? 1 : i.state === "warn" ? 0.5 : 0), 0);
  return { items, ok, total: graded.length, score: graded.length ? Math.round((pts / graded.length) * 100) : 0, full: !!input.seo };
}
