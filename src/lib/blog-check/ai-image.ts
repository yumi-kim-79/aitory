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

// 지시문은 영어 틀에 한국어 장면을 끼워 넣는다. 앱몬스터 블로그 이미지를 만들며 다듬은 규칙을 옮겼다:
// 실제 카메라로 찍은 사진처럼, 글의 주제가 속한 장소와 물건으로, 사람과 풍경은 한국 기준으로, AI 티(떠다니는 아이콘·네온·홀로그램)는 금지.
const LOOK = "Photorealistic photograph with a shot-on-camera look: full-frame camera, 35mm lens, natural light, realistic textures and reflections, everyday real-world objects.";
const PLACE = "Setting and people: South Korea unless the scene says another country (ordinary Korean adults in plain everyday clothes, Korean homes, streets, shops and offices). People are invented ordinary people, never the main close-up subject; side or back views are fine.";
const AVOID = "No floating icons, glowing shields, neon lines, holograms, robots, heavy purple or blue lighting, or perfectly symmetric stock-art composition. No text, letters, numbers, captions, logos, brand marks, trademarked characters or watermarks. Anything that normally carries writing (signboards, maps, license plates, book covers, packaging, posters, menus, wall calendars, clock faces) is left out or shown blank; phone and laptop screens are heavily blurred. Never imitate a real app or website interface. No celebrity or real-person likeness.";

/**
 * 본문에 넣을 정사각형 이미지 한 장. 장면 설명에 더해 글의 검색어·제목과 그 자리의 본문(context)을 함께 줘서 글 내용에 맞는 사진이 나오게 한다.
 */
export async function makeImage(o: { desc: string; title?: string; keyword?: string; context?: string }): Promise<MadeImage> {
  return generate([
    "Square image for the body of a Korean blog post.",
    LOOK,
    `Scene (follow this exactly; it is written in Korean): ${o.desc.slice(0, IMAGE_DESC_MAX)}`,
    o.title || o.keyword ? `The blog post is about: ${[o.keyword, o.title].filter(Boolean).join(" / ").slice(0, 140)}` : "",
    o.context ? `The paragraph this image sits next to (use it to choose the right objects, place and moment; do not draw its words): ${o.context.slice(0, 360)}` : "",
    "Show the concrete objects, tools, food or place that this post actually talks about, in the moment the scene describes. A reader should be able to tell the topic of the post from the picture alone. Balanced composition filling the frame.",
    PLACE,
    AVOID,
  ].filter(Boolean).join("\n"));
}

/** 표지 배경의 그림 방식. 화면의 고르는 칸과 함께 쓴다. */
export const COVER_STYLES = {
  photo: { label: "실사 사진", prompt: LOOK },
  illust: { label: "일러스트", prompt: "Clean flat editorial illustration: simple shapes, clear color fields, a limited palette." },
  three: { label: "3D 그림", prompt: "Soft-lit 3D render: rounded simple forms, smooth matte materials." },
  minimal: { label: "단순한 배경", prompt: "Minimal composition with generous empty space: one object that stands for the topic, large, on a one- or two-color background." },
} as const;
export type CoverStyle = keyof typeof COVER_STYLES;

/**
 * 글 주제에 맞는 표지(썸네일) 배경 한 장(울트라의 고급 글).
 * 어느 글에나 쓸 수 있는 배경이 아니라 장소(뒤) + 주제를 상징하는 물건(앞) + 사람(선택)을 한 장에 담는다.
 * 제목 글자는 화면에서 따로 얹으므로 그림에는 글자를 넣지 않고, 주제는 위쪽 절반에 두고 아래쪽은 어둡게 가라앉힌다.
 */
export async function makeCover(o: { scene: string; title: string; keyword?: string; style?: string; tone?: string }): Promise<MadeImage> {
  const key = (o.style as CoverStyle) in COVER_STYLES ? (o.style as CoverStyle) : "photo";
  return generate([
    "Square cover (thumbnail) background for a Korean blog post. A headline will be added over the lower part later, so the picture itself must contain no writing.",
    COVER_STYLES[key].prompt,
    `Blog post: ${[o.keyword, o.title].filter(Boolean).join(" / ").slice(0, 140)}`,
    `Scene (written in Korean; follow it): ${o.scene.slice(0, IMAGE_DESC_MAX)}`,
    "Build it as one continuous scene with depth: (1) BACKGROUND - the place where this topic happens, (2) FOREGROUND - the real object that stands for the topic, large and sharp, (3) optional SIDE - a person or silhouette doing the thing. It must not look like a generic desk-and-laptop picture that could fit any post.",
    o.tone ? `Color and mood: ${o.tone.slice(0, 80)}` : "",
    "Keep every main subject within the upper half of the frame. The lower 45 percent continues the same scene (floor, table, ground) and fades naturally into darker shadow, suitable for headline text; no hard horizontal seam, band, border or split. Recognizable even as a small thumbnail.",
    key === "photo" ? PLACE : "Setting: South Korea unless the scene says another country.",
    AVOID,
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
