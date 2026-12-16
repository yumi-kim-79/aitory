import { adminDb } from "@/lib/firebase-admin";
import { betaDocId, requireAdmin } from "@/lib/blog-check/guard";

export const maxDuration = 30;
const COL = "blogcheck_beta";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 베타 사용자 명단. 여기에 이메일이 있는 계정만 블로그 진단을 쓸 수 있다. 관리자 전용. */
export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (auth instanceof Response) return auth;
  try {
    const snap = await adminDb.collection(COL).limit(500).get();
    const items = snap.docs.map((d) => d.data() as { email: string; memo?: string; addedAt?: string; until?: string }).sort((a, b) => (b.addedAt || "").localeCompare(a.addedAt || ""));
    return Response.json({ items, open: process.env.BLOGCHECK_OPEN === "1" });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}

/** emails: 한 번에 여러 개 추가. 이미 있으면 메모만 고친다. 혜택 기간(until)은 추가한 날부터 3개월. */
export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (auth instanceof Response) return auth;
  try {
    const { emails, memo } = (await request.json()) as { emails: string[]; memo?: string };
    const list = [...new Set((emails || []).map((e) => String(e).trim().toLowerCase()).filter((e) => EMAIL.test(e)))].slice(0, 200);
    if (!list.length) return Response.json({ error: "이메일을 한 줄에 하나씩 넣어 주세요." }, { status: 400 });
    const now = new Date();
    const until = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 3, now.getUTCDate())).toISOString().slice(0, 10);
    const batch = adminDb.batch();
    for (const email of list) {
      const ref = adminDb.collection(COL).doc(betaDocId(email));
      const old = (await ref.get()).data();
      batch.set(ref, { email, memo: (memo || old?.memo || "").slice(0, 100), addedAt: old?.addedAt || now.toISOString(), until: old?.until || until, addedBy: auth.email }, { merge: true });
    }
    await batch.commit();
    return Response.json({ success: true, count: list.length });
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
  return Response.json({ success: true });
}
