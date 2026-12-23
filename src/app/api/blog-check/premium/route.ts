import { adminDb } from "@/lib/firebase-admin";
import { Access, giveBackQuota, requireAccess, requirePlan, takeMonthlyExtra, takeQuota } from "@/lib/blog-check/guard";
import { limitOf, PREMIUM_COVERS, PREMIUM_MEMO_PER, PREMIUM_REVISES } from "@/lib/blog-check/plans";
import { composePremium, PREMIUM_BODY_MAX, PREMIUM_MEMO_MAX, PREMIUM_REQUEST_MAX, revisePremium, suggestMemos } from "@/lib/blog-check/ai-premium";
import { IMAGE_DESC_MAX, imageReady, makeCover } from "@/lib/blog-check/ai-image";

export const maxDuration = 300;

// 고급 글 한 건의 남은 횟수만 적는다(글과 표지는 서버에 저장하지 않는다). 문서 이름이 화면에 돌려주는 표(ticket)다.
const COL = "blogcheck_premium";
type Kind = "revises" | "covers";
const MAX: Record<Kind, number> = { revises: PREMIUM_REVISES, covers: PREMIUM_COVERS };
const leftOf = (d: Record<string, unknown>) => ({ revise: Math.max(0, PREMIUM_REVISES - (Number(d.revises) || 0)), cover: Math.max(0, PREMIUM_COVERS - (Number(d.covers) || 0)) });

/** 이 사람의 표인지 확인하고 횟수를 하나 쓴다. 다 썼으면 응답을 돌려준다. */
async function spendTicket(a: Access, id: string, kind: Kind): Promise<{ left: { revise: number; cover: number } } | Response> {
  if (!/^[A-Za-z0-9]{10,40}$/.test(id)) return Response.json({ error: "글을 먼저 만들어 주세요." }, { status: 400 });
  const ref = adminDb.collection(COL).doc(id);
  return adminDb.runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data();
    if (!d || d.uid !== a.userId) return Response.json({ error: "이 글의 기록을 찾지 못했습니다. 글을 다시 만들어 주세요." }, { status: 404 });
    if ((Number(d[kind]) || 0) >= MAX[kind]) {
      return Response.json({ error: kind === "revises" ? `이 글은 ${PREMIUM_REVISES}번까지 고칠 수 있습니다. 더 고치려면 본문을 직접 다듬거나 새 글로 만들어 주세요.` : `표지 배경은 글 한 건에 ${PREMIUM_COVERS}장까지 만들 수 있습니다. 제목 글자와 색은 계속 바꿀 수 있습니다.`, code: "ticket" }, { status: 429 });
    }
    const next = { ...d, [kind]: (Number(d[kind]) || 0) + 1 };
    tx.update(ref, { [kind]: next[kind] });
    return { left: leftOf(next) };
  });
}
const giveBackTicket = async (id: string, kind: Kind, n: number) => { try { await adminDb.collection(COL).doc(id).update({ [kind]: Math.max(0, n) }); } catch { /* 되돌리지 못해도 넘어간다 */ } };

/**
 * 고급 글 만들기(울트라). step에 따라:
 * - memos: 검색어에 맞는 메모 예시(월 한도는 줄지 않고, 한 달에 월 한도 × PREMIUM_MEMO_PER번까지)
 * - write: 고른 메모로 글 쓰기(월 한도 1건을 쓴다)
 * - revise: 고쳐 달라는 말대로 다시 쓰기(글 한 건에 PREMIUM_REVISES번)
 * - cover: 주제에 맞는 표지 배경 만들기(글 한 건에 PREMIUM_COVERS장)
 */
export async function POST(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  // 울트라 요금제이거나, 따로 건수를 받은 사람(공개 기간, 베타 테스터)만 쓴다
  const lack = limitOf(auth.plan, "premium") > 0 ? null : requirePlan(auth, "ultra", "고급 글 만들기");
  if (lack) return lack;
  const b = (await request.json()) as { step?: string; keyword?: string; kind?: string; memo?: string; ticket?: string; title?: string; body?: string; request?: string; scene?: string; style?: string; tone?: string };
  const keyword = (b.keyword || "").trim().slice(0, 60);
  if (!keyword) return Response.json({ error: "어떤 검색어로 쓸 글인지 넣어 주세요." }, { status: 400 });
  const fail = (e: unknown, what: string) => {
    console.error(`[blog-check/premium] ${b.step} 에러:`, e instanceof Error ? e.message : e);
    return Response.json({ error: e instanceof Error ? e.message : what }, { status: 500 });
  };

  if (b.step === "memos") {
    const monthly = limitOf(auth.plan, "premium");
    if (!auth.admin && monthly <= 0) return Response.json({ error: "고급 글 만들기는 울트라 요금제부터 쓸 수 있습니다.", code: "plan", need: "ultra" }, { status: 402 });
    if (!(await takeMonthlyExtra(auth, "premiumMemo", monthly * PREMIUM_MEMO_PER))) return Response.json({ error: `메모 예시는 한 달에 ${monthly * PREMIUM_MEMO_PER}번까지 받을 수 있습니다. 메모를 직접 적어 글을 만들어 주세요.`, code: "quota" }, { status: 429 });
    try { return Response.json({ memos: await suggestMemos({ keyword, kind: b.kind }) }); } catch (e) { return fail(e, "메모 예시를 만들지 못했습니다."); }
  }

  if (b.step === "write") {
    const memo = (b.memo || "").trim().slice(0, PREMIUM_MEMO_MAX);
    const over = await takeQuota(auth, "premium");
    if (over) return over;
    try {
      const result = await composePremium({ keyword, memo, kind: b.kind });
      const doc = { uid: auth.userId, revises: 0, covers: 0, createdAt: new Date().toISOString() };
      const ref = await adminDb.collection(COL).add(doc);
      return Response.json({ result, ticket: ref.id, left: leftOf(doc) });
    } catch (e) {
      await giveBackQuota(auth, "premium");
      return fail(e, "글을 쓰지 못했습니다.");
    }
  }

  if (b.step === "revise") {
    const title = (b.title || "").trim(), body = (b.body || "").trim(), ask = (b.request || "").trim().slice(0, PREMIUM_REQUEST_MAX);
    if (ask.length < 5) return Response.json({ error: "어디를 어떻게 고칠지 5자 이상 적어 주세요." }, { status: 400 });
    if (!title || body.length < 200) return Response.json({ error: "고칠 글이 없습니다. 글을 먼저 만들어 주세요." }, { status: 400 });
    if (body.length > PREMIUM_BODY_MAX) return Response.json({ error: `본문이 너무 깁니다. ${PREMIUM_BODY_MAX.toLocaleString()}자 안으로 줄여 주세요.` }, { status: 400 });
    const t = await spendTicket(auth, b.ticket || "", "revises");
    if (t instanceof Response) return t;
    try {
      return Response.json({ result: await revisePremium({ keyword, kind: b.kind, title, body, request: ask }), left: t.left });
    } catch (e) {
      await giveBackTicket(b.ticket || "", "revises", PREMIUM_REVISES - t.left.revise - 1);
      return fail(e, "글을 고치지 못했습니다.");
    }
  }

  if (b.step === "cover") {
    const scene = (b.scene || "").trim().slice(0, IMAGE_DESC_MAX), title = (b.title || "").trim() || keyword;
    if (scene.length < 5) return Response.json({ error: "표지에 어떤 장면을 넣을지 5자 이상 적어 주세요." }, { status: 400 });
    if (!imageReady()) return Response.json({ error: "이미지 생성이 아직 준비되지 않았습니다. 관리자가 이미지 생성 키를 넣어야 합니다.", code: "not-ready" }, { status: 503 });
    const t = await spendTicket(auth, b.ticket || "", "covers");
    if (t instanceof Response) return t;
    try {
      return Response.json({ image: await makeCover({ scene, title, keyword, style: b.style, tone: (b.tone || "").trim() }), left: t.left });
    } catch (e) {
      await giveBackTicket(b.ticket || "", "covers", PREMIUM_COVERS - t.left.cover - 1);
      return fail(e, "표지를 만들지 못했습니다.");
    }
  }

  return Response.json({ error: "알 수 없는 요청입니다." }, { status: 400 });
}
