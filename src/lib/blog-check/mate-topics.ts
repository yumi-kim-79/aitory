// 네이버 메이트 선정 주제 25개와, 네이버 블로그 주제(블로그 정보의 주제 분류)를 메이트 주제로 잇는 표.
export const MATE_TOPICS = [
  "국내여행", "해외여행", "푸드", "레시피", "패션", "뷰티", "리빙", "반려동물", "건강", "육아",
  "영화", "방송", "애니메이션", "공연/전시", "음악", "책", "예술", "IT/테크", "자동차", "교육",
  "경제", "사회", "스포츠", "게임", "취미",
] as const;

const BLOG_TO_MATE: Record<string, string> = {
  "문학·책": "책", "영화": "영화", "미술·디자인": "예술", "공연·전시": "공연/전시", "음악": "음악",
  "드라마": "방송", "스타·연예인": "방송", "만화·애니": "애니메이션", "방송": "방송",
  "육아·결혼": "육아", "반려동물": "반려동물", "패션·미용": "패션", "인테리어·DIY": "리빙",
  "요리·레시피": "레시피", "상품리뷰": "리빙", "원예·재배": "취미", "게임": "게임", "스포츠": "스포츠",
  "사진": "예술", "자동차": "자동차", "취미": "취미", "국내여행": "국내여행", "세계여행": "해외여행",
  "맛집": "푸드", "IT·컴퓨터": "IT/테크", "사회·정치": "사회", "건강·의학": "건강",
  "비즈니스·경제": "경제", "어학·외국어": "교육", "교육·학문": "교육",
};
const key = (s: string) => s.replace(/[\s·.,/&]/g, "");

/** 블로그 주제 이름으로 메이트 주제를 찾는다. 못 찾으면 빈 문자열. */
export function mateTopicOf(blogTopic: string): string {
  if (!blogTopic) return "";
  const k = key(blogTopic);
  for (const [b, m] of Object.entries(BLOG_TO_MATE)) if (key(b) === k) return m;
  return MATE_TOPICS.find((t) => key(t) === k) || "";
}
/** 예전에 자유롭게 적어 저장한 주제 이름(예: "IT·테크")을 공식 이름으로 맞춘다. */
export function normalizeMateTopic(t: string): string {
  return MATE_TOPICS.find((x) => key(x) === key(t)) || t;
}
