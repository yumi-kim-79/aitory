// 블로그 진단 "인용 추적" 첫 자료 넣기.
// 출처: Google Drive marketing/블로그_유입검색어.md 의 "갱신 대상 목록"과 12/11·12/14 인용 확인 기록 (2026-12-15에 옮김)
// 실행: cd /Users/yusungyun/aitory && node scripts/seed-blogcheck-citations.mjs
// 문서 ID가 고정이라 여러 번 실행해도 중복되지 않는다. 화면에서 고친 마지막 발행일은 덮어쓴다.
import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { readFileSync } from "fs";

const env = {};
for (const line of readFileSync(".env.local", "utf-8").split("\n")) {
  const idx = line.indexOf("=");
  if (idx > 0 && !line.startsWith("#")) {
    let val = line.slice(idx + 1).trim();
    if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
    env[line.slice(0, idx).trim()] = val;
  }
}
if (!getApps().length) {
  initializeApp({ credential: cert({ projectId: env.FIREBASE_PROJECT_ID, clientEmail: env.FIREBASE_CLIENT_EMAIL, privateKey: (env.FIREBASE_PRIVATE_KEY || "").replace(/\\n/g, "\n") }) });
}
const db = getFirestore();
const addDays = (d, n) => new Date(new Date(d + "T00:00:00Z").getTime() + n * 86400000).toISOString().slice(0, 10);
const src = (s) => s.split(",").map((x) => { const [blogName, postedAgo = ""] = x.split("|").map((y) => y.trim()); return { blogName, postedAgo }; });

// [검색어, 다른 표기, 인용 상태, 인용 확인일, 마지막 발행일, 쓴 질문]
const REFRESH = [
  ["구글 스토리지 부족 해결", ["구글 저장공간 부족", "지메일 스토리지", "구글 드라이브 용량 부족"], "없음", "2026-12-14", "2026-12-14", ["기본 해결 순서", "꽉 차면 메일이 안 오는 이유(반송)와 다시 받는 순서"]],
  ["아이폰 예약문자 보내기", ["아이폰 예약문자", "나중에 보내기"], "없음", "2026-12-14", "2026-12-11", ["기본 방법", "안됨", "폰이 꺼져 있어도(오프라인) 전송되나·오프라인에서 수정/취소"]],
  ["아이폰 가려진 앱 풀기", ["앱 숨기기 해제", "가려짐 폴더"], "없음", "2026-12-14", "2026-12-15", ["기본 방법", "풀었는데 홈 화면에 안 보이는 이유(앱 보관함 상단)·가린 동안 알림이 안 오는 이유"]],
  ["firebase 사용법", ["firebase 요금제", "firestore"], "없음", "2026-12-11", "2026-12-15", ["기본 사용법·요금", "무료(Spark)로 쓰다 한도를 넘으면 요금이 나오나 멈추나(Blaze 예산 알림·지출 한도)"]],
  ["chatgpt 네이버페이 결제방법", ["챗지피티 결제", "카카오페이"], "이미지 묶음", "2026-12-14", "2026-12-15", ["결제 방법·해지·환불", "결제수단 변경·이중 결제(12/8)", "네이버페이가 안 보이거나 결제가 안 될 때 확인 순서"]],
  ["클로드 요금제", ["클로드 프로 사용량", "크레딧"], "없음", "2026-12-14", "2026-11-17", ["요금제 비교"]],
  ["아이폰 용량 정리", ["시스템 데이터 삭제", "ios 저장공간", "아이폰 업데이트 용량 부족"], "", "", "2026-12-16", ["기본 정리", "업데이트할 공간이 부족할 때(앱 일시 제거 계속·업데이트 삭제·맥 Finder)"]],
  ["알리페이 카드등록", ["알리페이 등록", "신분인증 안될때"], "", "", "2026-11-15", ["등록 방법·오류"]],
  ["hwpx 파일 열기", ["HWP HWPX"], "", "", "2026-11-25", ["여는 방법"]],
  ["구글 otp 사용법", ["구글 백업코드"], "", "", "", ["기본 사용법"]], // 마지막 발행 "12월 초" — 정확한 날짜 미상
  ["카톡 저장공간 관리", ["카톡 만료된 파일 용량"], "", "", "", ["기본 정리"]], // 마지막 발행 "12월 초" — 정확한 날짜 미상
  ["제미나이 학습 설정", ["제미나이 기록 설정", "활동 기록"], "", "", "2026-11-21", ["설정 방법"]],
];

// [검색어, 확인일, 우리 블로그(sources/images/none), 출처]
const CITES = [
  ["구글 스토리지 부족 해결", "2026-12-11", "none", []],
  ["아이폰 예약문자 보내기", "2026-12-11", "none", []],
  ["firebase 사용법", "2026-12-11", "none", []],
  ["chatgpt 네이버페이 결제방법", "2026-12-11", "sources", []],
  ["클로드 요금제", "2026-12-11", "none", []],
  ["반택 뜻", "2026-12-11", "none", []],
  ["웅진프리드라이프", "2026-12-11", "none", []],
  ["구글 스토리지 부족 해결", "2026-12-14", "none", src("지훈, IT붐, 앱노트, 막히면여기, 테크집 주인장")],
  ["아이폰 예약문자 보내기", "2026-12-14", "none", src("인기노트|4일 전, 잇모리|2주 전, 풍차돌리기|10/11, 미생|5일 전")],
  ["아이폰 가려진 앱 풀기", "2026-12-14", "none", src("Apple Support, 나셀프|3일 전")],
  ["chatgpt 네이버페이 결제방법", "2026-12-14", "images", []],
  ["클로드 요금제", "2026-12-14", "none", src("Claude 공식, 긍정에너지|1주 전, 프랭키|6일 전, 이덴|5시간 전, 다모아 카페|11/1, M84|5일 전")],
];

const batch = db.batch();
REFRESH.forEach(([keyword, variants, citationStatus, citationCheckedAt, lastPublishedAt, askedQuestions], i) => {
  batch.set(db.collection("blogcheck_refresh").doc(`seed_${String(i + 1).padStart(2, "0")}`), {
    keyword, variants, askedQuestions, lastPublishedAt,
    nextDueAt: lastPublishedAt ? addDays(lastPublishedAt, 10) : "",
    ...(citationStatus ? { citationStatus, citationCheckedAt } : {}),
    updatedAt: new Date().toISOString(),
  }, { merge: true });
});
CITES.forEach(([keyword, checkedAt, ourBlog, sources], i) => {
  batch.set(db.collection("blogcheck_citations").doc(`seed_${checkedAt}_${String(i + 1).padStart(2, "0")}`), { keyword, checkedAt, briefingShown: true, ourBlog, sources, createdAt: new Date().toISOString() });
});
await batch.commit();
console.log(`갱신 대상 ${REFRESH.length}개, 인용 확인 ${CITES.length}건을 넣었습니다.`);
process.exit(0);
