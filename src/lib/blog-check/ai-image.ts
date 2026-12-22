// 초안·완성본의 【AI 이미지: 장면】 자리에 넣을 이미지를 구글 제미나이로 만든다(프로 기능).
// 화면 캡처, 실제 제품·장소 사진처럼 지어내면 안 되는 것은 만들지 않는다. 그런 자리는 글에 【캡처: …】로 남긴다.
// 환경변수: GEMINI_API_KEY(필수), GEMINI_IMAGE_MODEL(선택, 모델을 바꿀 때).
import { createHash } from "node:crypto";
import { adminDb } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";

// 앱몬스터 블로그 이미지를 만들 때 써 온 것과 같은 호출 방식·모델이다.
export const IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || "gemini-3.1-flash-image";
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${IMAGE_MODEL}:generateContent`;
/** 환경변수에 붙여 넣다 섞인 공백·줄바꿈·따옴표를 떼어 낸 키 */
const apiKey = () => (process.env.GEMINI_API_KEY || "").trim().replace(/^["']|["']$/g, "").trim();
export const imageReady = () => !!apiKey();
/** 서버에 들어 있는 키가 내가 넣으려던 키와 같은지 견줄 때 쓰는 지문. 키 자체는 내보내지 않는다. */
export const keyFingerprint = () => { const k = apiKey(); return { length: k.length, fingerprint: k ? createHash("sha256").update(k).digest("hex").slice(0, 10) : "", model: IMAGE_MODEL }; };
export const IMAGE_DESC_MAX = 300;

export interface MadeImage { mime: string; data: string }

/** 응답 어디에 있든 이미지 한 장을 찾는다(candidates[].content.parts[].inlineData 가 기본 모양). */
function findImage(node: unknown, depth = 0): MadeImage | null {
  if (!node || typeof node !== "object" || depth > 8) return null;
  if (Array.isArray(node)) {
    for (let i = node.length - 1; i >= 0; i--) { const f = findImage(node[i], depth + 1); if (f) return f; }
    return null;
  }
  const o = node as Record<string, unknown>;
  const mime = (o.mime_type || o.mimeType) as string | undefined;
  if (typeof o.data === "string" && o.data.length > 1000 && (o.type === "image" || (typeof mime === "string" && mime.startsWith("image/")))) {
    return { mime: typeof mime === "string" ? mime : "image/png", data: o.data };
  }
  const last = o.output_image as { data?: unknown; mime_type?: unknown } | undefined;
  if (last && typeof last.data === "string" && last.data.length > 1000) return { mime: typeof last.mime_type === "string" ? last.mime_type : "image/jpeg", data: last.data };
  for (const k of Object.keys(o)) { const f = findImage(o[k], depth + 1); if (f) return f; }
  return null;
}

/** 구글이 돌려준 오류를 사용자가 알아볼 말로 바꾼다. 한도 초과(429)는 무료 등급 한도인지, 얼마나 기다리면 되는지까지 알려 준다. */
export function geminiError(status: number, text: string): string {
  if (status === 401 || status === 403) return "이미지 생성 키가 맞지 않거나 권한이 없습니다. 관리자에게 알려 주세요.";
  if (status === 429) {
    const wait = Number(text.match(/"retryDelay"\s*:\s*"(\d+)(?:\.\d+)?s"/)?.[1] || text.match(/retry in (\d+)/i)?.[1] || 0);
    const free = /free_tier/i.test(text);
    if (/limit:\s*0\b/.test(text)) return "구글 이미지 생성 한도가 0으로 잡혀 있습니다. 이 모델은 지금 쓰는 키의 무료 등급에서 쓸 수 없어, 관리자가 키의 요금 등급을 올려야 합니다.";
    const when = wait > 0 && wait <= 120 ? `${wait}초 뒤` : /PerDay/i.test(text) ? "내일(한국 시간 오후 5시쯤 한도가 다시 채워집니다)" : "잠시 뒤";
    return `구글 이미지 생성 한도를 넘었습니다${free ? "(무료 등급 한도)" : ""}. ${when} 다시 해 주세요. 사용 횟수는 줄지 않았습니다.`;
  }
  if (status >= 500) return "구글 이미지 생성 서버가 잠시 응답하지 않습니다. 잠시 뒤 다시 해 주세요.";
  return "이미지를 만들지 못했습니다. 장면 설명을 바꿔 다시 해 주세요.";
}

const kstToday = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);

/** 장면 설명 한 줄로 정사각형 이미지 한 장을 만든다. 글자와 로고, 실제 화면은 넣지 않게 한다. */
export async function makeImage(o: { desc: string; title?: string; keyword?: string }): Promise<MadeImage> {
  return generate([
    "블로그 글 본문에 넣을 사진 한 장을 만든다.",
    `장면: ${o.desc.slice(0, IMAGE_DESC_MAX)}`,
    o.title || o.keyword ? `글의 주제: ${(o.title || o.keyword || "").slice(0, 80)}` : "",
    "조건: 실제로 찍은 듯한 자연스러운 사진, 정사각형 구도, 밝고 깔끔한 배경.",
    "글자, 숫자, 자막, 로고, 워터마크, 상표는 넣지 않는다. 앱이나 웹사이트의 실제 화면을 흉내 내지 않는다. 실존 인물의 얼굴을 그리지 않는다.",
  ].filter(Boolean).join("\n"));
}

/** 표지 배경의 그림 방식. 화면의 고르는 칸과 함께 쓴다. */
export const COVER_STYLES = {
  photo: { label: "실사 사진", prompt: "실제로 찍은 듯한 사진. 자연광, 얕은 심도, 선명한 주제." },
  illust: { label: "일러스트", prompt: "깔끔한 평면 일러스트. 단순한 도형과 또렷한 색면, 과하지 않은 색 수." },
  three: { label: "3D 그림", prompt: "부드러운 조명의 3D 렌더링. 둥글고 단순한 형태, 매끈한 질감." },
  minimal: { label: "단순한 배경", prompt: "여백이 넓은 단순한 구성. 주제를 나타내는 사물 하나만 크게, 배경은 한두 가지 색." },
} as const;
export type CoverStyle = keyof typeof COVER_STYLES;

/**
 * 글 주제에 맞는 표지 배경 한 장을 만든다(울트라의 고급 글).
 * 제목 글자는 화면에서 따로 얹으므로 그림에는 글자를 넣지 않는다. 아래쪽을 따로 비우라고 하면 사진이 두 장을 이어 붙인 듯 끊겨 나와서(2026-12-22 확인), 한 장면으로 이어지게만 한다.
 */
export async function makeCover(o: { scene: string; title: string; keyword?: string; style?: string; tone?: string }): Promise<MadeImage> {
  const style = COVER_STYLES[(o.style as CoverStyle) in COVER_STYLES ? (o.style as CoverStyle) : "photo"];
  return generate([
    "블로그 글의 표지(썸네일) 배경으로 쓸 정사각형 이미지 한 장을 만든다.",
    `글 제목: ${o.title.slice(0, 80)}`,
    o.keyword ? `글의 검색어: ${o.keyword.slice(0, 60)}` : "",
    `장면: ${o.scene.slice(0, IMAGE_DESC_MAX)}`,
    `그림 방식: ${style.prompt}`,
    o.tone ? `색과 분위기: ${o.tone.slice(0, 80)}` : "",
    "구도: 화면 전체가 이어진 한 장의 장면이다. 주제는 화면 가운데에서 조금 위쪽에 크게 두고, 아래쪽은 같은 장면의 바닥·땅·탁자·하늘처럼 단순한 부분이 자연스럽게 이어지게 한다. 화면을 나누거나 띠, 여백, 테두리를 따로 붙이지 않는다. 작은 썸네일로 줄여도 무엇인지 알아볼 수 있어야 한다.",
    "글자가 보이는 것은 그리지 않는다: 글자, 숫자, 자막, 로고, 워터마크, 상표를 넣지 않고, 지도·간판·표지판·번호판·책 표지·포장지·화면처럼 글자가 적히는 물건은 빼거나 글자가 없는 면만 보이게 한다. 앱이나 웹사이트의 실제 화면을 흉내 내지 않는다. 실존 인물의 얼굴을 그리지 않는다.",
  ].filter(Boolean).join("\n"));
}

async function generate(prompt: string): Promise<MadeImage> {
  const key = apiKey();
  if (!key) throw new Error("이미지 생성 키(GEMINI_API_KEY)가 설정되지 않았습니다.");
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "1:1" } } }),
    signal: AbortSignal.timeout(100_000),
  });
  const text = await res.text();
  if (!res.ok) {
    // 구글의 오류 본문은 여러 줄이라 한 줄로 줄여 남긴다(한도 숫자와 다시 시도할 시간까지 보이게).
    console.error("[blog-check/image] 제미나이 응답", res.status, text.replace(/\s+/g, " ").slice(0, 1500));
    throw new Error(geminiError(res.status, text));
  }
  let json: unknown = null;
  try { json = JSON.parse(text); } catch { /* 아래에서 처리 */ }
  const img = findImage(json);
  if (!img) {
    console.error("[blog-check/image] 응답에 이미지 없음:", text.slice(0, 400));
    throw new Error("이미지가 만들어지지 않았습니다. 장면 설명을 바꿔 다시 해 주세요.");
  }
  try { await adminDb.collection("blogcheck_usage").doc(kstToday()).set({ geminiImages: FieldValue.increment(1) }, { merge: true }); } catch { /* 사용량 기록 실패는 넘어간다 */ }
  return img;
}
