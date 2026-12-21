// 초안·완성본의 【AI 이미지: 장면】 자리에 넣을 이미지를 구글 제미나이로 만든다(프로 기능).
// 화면 캡처, 실제 제품·장소 사진처럼 지어내면 안 되는 것은 만들지 않는다. 그런 자리는 글에 【캡처: …】로 남긴다.
// 환경변수: GEMINI_API_KEY(필수), GEMINI_IMAGE_MODEL(선택, 모델을 바꿀 때).
import { adminDb } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";

// 앱몬스터 블로그 이미지를 만들 때 써 온 것과 같은 호출 방식·모델이다.
export const IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || "gemini-3.1-flash-image";
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${IMAGE_MODEL}:generateContent`;
export const imageReady = () => !!process.env.GEMINI_API_KEY;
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

const kstToday = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);

/** 장면 설명 한 줄로 정사각형 이미지 한 장을 만든다. 글자와 로고, 실제 화면은 넣지 않게 한다. */
export async function makeImage(o: { desc: string; title?: string; keyword?: string }): Promise<MadeImage> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("이미지 생성 키(GEMINI_API_KEY)가 설정되지 않았습니다.");
  const prompt = [
    "블로그 글 본문에 넣을 사진 한 장을 만든다.",
    `장면: ${o.desc.slice(0, IMAGE_DESC_MAX)}`,
    o.title || o.keyword ? `글의 주제: ${(o.title || o.keyword || "").slice(0, 80)}` : "",
    "조건: 실제로 찍은 듯한 자연스러운 사진, 정사각형 구도, 밝고 깔끔한 배경.",
    "글자, 숫자, 자막, 로고, 워터마크, 상표는 넣지 않는다. 앱이나 웹사이트의 실제 화면을 흉내 내지 않는다. 실존 인물의 얼굴을 그리지 않는다.",
  ].filter(Boolean).join("\n");
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "1:1" } } }),
    signal: AbortSignal.timeout(100_000),
  });
  const text = await res.text();
  if (!res.ok) {
    console.error("[blog-check/image] 제미나이 응답", res.status, text.slice(0, 400));
    throw new Error(res.status === 429 ? "이미지 생성 요청이 몰려 있습니다. 잠시 뒤 다시 해 주세요." : res.status === 401 || res.status === 403 ? "이미지 생성 키가 맞지 않거나 권한이 없습니다." : "이미지를 만들지 못했습니다. 장면 설명을 바꿔 다시 해 주세요.");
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
