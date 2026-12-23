import { adminDb } from "@/lib/firebase-admin";
import { betaDocId, requireAdmin } from "@/lib/blog-check/guard";
import { BETA_CAP, benefitUntil, betaUntilOf } from "@/lib/blog-check/beta";
import { BETA_COL as COL, betaStatus, forgetBetaCount } from "@/lib/blog-check/beta-store";

export const maxDuration = 30;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 베타 사용자 명단. 여기에 이메일이 있는 계정만 블로그 진단을 쓸 수 있다. 관리자 전용. */
export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (auth instanceof Response) return auth;
  try {
    const snap = await adminDb.collection(COL).limit(500).get();
    const items = snap.docs.map((d) => d.data() as { email: string; memo?: string; addedAt?: string; until?: string })
      .map((x) => ({ ...x, until: betaUntilOf(x) }))
      .sort((a, b) => (b.addedAt || "").localeCompare(a.addedAt || ""));
    return Response.json({ items, open: process.env.BLOGCHECK_OPEN === "1", cap: BETA_CAP, status: await betaStatus(true) });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}

/**
 * emails: 한 번에 여러 개 추가. 이미 있으면 메모만 고친다. 혜택 종료일은 beta.ts 의 규칙으로 정한다.
 * 새로 넣는 사람까지 더해 모집 인원(50명)을 넘으면 넣지 않고 409를 돌려준다. force: true 면 그래도 넣는다(시험 계정 등).
 */
export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (auth instanceof Response) return auth;
  try {
    const { emails, memo, force } = (await request.json()) as { emails: string[]; memo?: string; force?: boolean };
    const list = [...new Set((emails || []).map((e) => String(e).trim().toLowerCase()).filter((e) => EMAIL.test(e)))].slice(0, 200);
    if (!list.length) return Response.json({ error: "이메일을 한 줄에 하나씩 넣어 주세요." }, { status: 400 });
    const now = new Date();
    const refs = list.map((email) => adminDb.collection(COL).doc(betaDocId(email)));
    const [olds, all] = await Promise.all([adminDb.getAll(...refs), adminDb.collection(COL).select().get()]);
    const fresh = olds.filter((d) => !d.exists).length;
    const left = Math.max(0, BETA_CAP - all.size);
    if (fresh > left && !force) {
      return Response.json({
        error: left <= 0 ? `모집 인원 ${BETA_CAP}명이 이미 찼습니다. 새로 넣으려는 ${fresh}명은 추가하지 않았습니다.` : `남은 자리는 ${left}명인데 새로 넣으려는 사람이 ${fresh}명입니다. 아무도 추가하지 않았습니다.`,
        code: "full", cap: BETA_CAP, count: all.size, left, fresh,
      }, { status: 409 });
    }
    const batch = adminDb.batch();
    list.forEach((email, i) => {
      const old = olds[i].data();
      const addedAt = old?.addedAt || now.toISOString();
      batch.set(refs[i], { email, memo: (memo || old?.memo || "").slice(0, 100), addedAt, until: betaUntilOf({ until: old?.until, addedAt }) || benefitUntil(addedAt), addedBy: auth.email }, { merge: true });
    });
    await batch.commit();
    forgetBetaCount();
    return Response.json({ success: true, count: list.length, fresh, total: all.size + fresh, cap: BETA_CAP });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAdmin(request);
  if (auth instanceof Response) return auth;
  const email = new URL(request.url).searchParams.get("email") || "";
  if (!EMAIL.test(email)) return Response.json({ error: "이메일이 필요합니다." }, { status: 400 });
  await adminDb.collection(COL).doc(betaDocId(email)).delete();
  forgetBetaCount();
  return Response.json({ success: true });
}
