import { giveBackQuota, requireAccess, takeQuota } from "@/lib/blog-check/guard";
import { composeDraft } from "@/lib/blog-check/ai-write";

export const maxDuration = 120;

/** AI 초안 쓰기(프로): 검색어와 글쓴이의 경험 메모로 초안을 만든다. 결과는 서버에 저장하지 않는다. */
export async function POST(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  const b = (await request.json()) as { keyword?: string; memo?: string; kind?: string };
  const keyword = (b.keyword || "").trim().slice(0, 60), memo = (b.memo || "").trim();
  if (!keyword) return Response.json({ error: "어떤 검색어로 쓸 글인지 넣어 주세요." }, { status: 400 });
  if (memo.length < 50) return Response.json({ error: "직접 해 본 일과 알고 있는 사실을 50자 이상 적어 주세요. 겪지 않은 경험은 지어내지 않으므로 메모가 글의 재료가 됩니다." }, { status: 400 });
  const over = await takeQuota(auth, "compose");
  if (over) return over;
  try {
    return Response.json({ result: await composeDraft({ keyword, memo, kind: b.kind }) });
  } catch (e) {
    await giveBackQuota(auth, "compose");
    console.error("[blog-check/compose] 에러:", e instanceof Error ? e.message : e);
    return Response.json({ error: e instanceof Error ? e.message : "초안을 쓰지 못했습니다." }, { status: 500 });
  }
}
