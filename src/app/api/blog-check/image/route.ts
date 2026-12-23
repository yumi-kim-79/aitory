import { giveBackQuota, requireAccess, requireAdmin, requirePlan, takeQuota } from "@/lib/blog-check/guard";
import { IMAGE_DESC_MAX, imageReady, keyFingerprint, makeImage } from "@/lib/blog-check/ai-image";

export const maxDuration = 120;

/** 관리자 확인용: 서버에 들어 있는 이미지 생성 키의 길이와 지문(키 자체는 아님), 쓰는 모델. */
export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (auth instanceof Response) return auth;
  return Response.json(keyFingerprint());
}

/** AI 이미지 만들기(프로): 초안·완성본의 【AI 이미지: 장면】 한 곳에 넣을 이미지를 만든다. 결과는 서버에 저장하지 않는다. */
export async function POST(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  const lack = requirePlan(auth, "pro", "AI 이미지 만들기");
  if (lack) return lack;
  const b = (await request.json()) as { desc?: string; title?: string; keyword?: string; context?: string };
  const desc = (b.desc || "").trim().slice(0, IMAGE_DESC_MAX);
  if (desc.length < 5) return Response.json({ error: "어떤 장면인지 5자 이상 적어 주세요." }, { status: 400 });
  if (!imageReady()) return Response.json({ error: "이미지 생성이 아직 준비되지 않았습니다. 관리자가 이미지 생성 키를 넣어야 합니다.", code: "not-ready" }, { status: 503 });
  const over = await takeQuota(auth, "image");
  if (over) return over;
  try {
    const img = await makeImage({ desc, title: (b.title || "").trim(), keyword: (b.keyword || "").trim(), context: (b.context || "").trim().slice(0, 360) });
    return Response.json({ image: img });
  } catch (e) {
    await giveBackQuota(auth, "image");
    console.error("[blog-check/image] 에러:", e instanceof Error ? e.message : e);
    // 관리자에게는 서버에 들어 있는 키의 지문을 함께 보여 준다(넣으려던 키와 같은지 견주는 용도, 키 자체는 아님).
    const fp = keyFingerprint();
    const who = auth.admin ? ` [관리자 확인용: 키 길이 ${fp.length}, 지문 ${fp.fingerprint}, 모델 ${fp.model}]` : "";
    return Response.json({ error: (e instanceof Error ? e.message : "이미지를 만들지 못했습니다.") + who }, { status: 500 });
  }
}
