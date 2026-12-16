import { adminDb } from "@/lib/firebase-admin";
import { requireAccess, scopedDocs, takeQuota } from "@/lib/blog-check/guard";
import { keywordGap, KeywordGap, naverAdReady, naverSearchReady } from "@/lib/blog-check/naver";

export const maxDuration = 60;

export async function GET(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  let history: unknown[] = [];
  try {
    const docs = await scopedDocs(auth, "blogcheck_keywords", 300);
    history = docs.map((d) => ({ id: d.id, ...(d.data() as { createdAt?: string }) })).sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || "")).slice(0, 30);
  } catch { /* 기록이 없어도 화면은 뜬다 */ }
  return Response.json({ searchReady: naverSearchReady(), adReady: naverAdReady(), history });
}

export async function POST(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const { keywords } = (await request.json()) as { keywords: string[] };
    const list = [...new Set((keywords || []).map((k) => k.trim()).filter(Boolean))].slice(0, 10);
    if (!list.length) return Response.json({ error: "검색어를 한 줄에 하나씩 넣어 주세요." }, { status: 400 });
    if (!naverSearchReady()) return Response.json({ error: "네이버 검색 API 키가 설정되지 않았습니다. .env.local에 NAVER_HUB_CLIENT_ID, NAVER_HUB_CLIENT_SECRET을 넣어 주세요." }, { status: 503 });
    const over = await takeQuota(auth, "keyword", list.length);
    if (over) return over;
    const results: (KeywordGap | { keyword: string; error: string })[] = [];
    for (const k of list) {
      try {
        const r = await keywordGap(k);
        results.push(r);
        await adminDb.collection("blogcheck_keywords").add({ ...r, uid: auth.sid, createdAt: new Date().toISOString() }).catch(() => {});
      } catch (e) {
        results.push({ keyword: k, error: e instanceof Error ? e.message : String(e) });
      }
    }
    return Response.json({ results, adReady: naverAdReady() });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}
