export interface DraftMarks {
  img: string[];
  exp: string[];
  draft: string[];
  table: number;
  other: number;
  all: string[];
}
export interface ParsedDraft {
  text: string;
  marks: DraftMarks;
  mdImgs: number;
}

/** 원고 전처리: 머리 메타와 기획 메모를 빼고, 【 】 표시는 세기만 한다. */
export function parseDraft(raw: string): ParsedDraft {
  let lines = raw.replace(/\r/g, "").split("\n");
  if (lines[0]?.trim() === "---") {
    const e = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
    if (e > 0) lines = lines.slice(e + 1);
  } else {
    const e = lines.slice(0, 30).findIndex((l) => l.trim() === "---");
    const h = lines.findIndex((l) => /^#{1,6}\s/.test(l));
    if (e >= 0 && (h < 0 || e < h)) lines = lines.slice(e + 1);
  }
  const cut = lines.findIndex((l) => /^#{1,6}\s*기획\s?메모/.test(l));
  if (cut >= 0) lines = lines.slice(0, cut);
  let text = lines.join("\n");
  const marks: DraftMarks = { img: [], exp: [], draft: [], table: 0, other: 0, all: [] };
  text = text.replace(/【([^】]*)】/g, (m, inner: string) => {
    marks.all.push(m);
    if (/이미지|캡처|사진/.test(inner)) marks.img.push(m);
    else if (/경험\s?초안/.test(inner)) marks.exp.push(m);
    else if (/^\s*초안/.test(inner)) marks.draft.push(m);
    else if (/^\s*표/.test(inner)) marks.table++;
    else marks.other++;
    return "";
  });
  const mdImgs = (text.match(/!\[[^\]]*\]\([^)]*\)/g) || []).length;
  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, "");
  return { text, marks, mdImgs };
}
