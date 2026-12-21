import { adminDb } from "@/lib/firebase-admin";
import { requireAccess, takeQuota } from "@/lib/blog-check/guard";
import { naverSearchReady } from "@/lib/blog-check/naver";
import { resolvePostUrl, fetchNaverPost, fetchPostList } from "@/lib/blog-check/naver-blog";
import { appendCheck, checkExposure, RANK_DAYS, Watch, WATCH_COL, WATCH_DAYS, WATCH_MAX_ACTIVE, watchId } from "@/lib/blog-check/watch";

export const maxDuration = 60;
const fail = (error: unknown, status = 500) => Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status });

async function mine(sid: string): Promise<(Watch & { id: string })[]> {
  const snap = await adminDb.collection(WATCH_COL).where("uid", "==", sid).limit(200).get();
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Watch) })).sort((a, b) => (b.publishedAt || b.createdAt).localeCompare(a.publishedAt || a.createdAt));
}

/** 노출 확인 목록(최근 40편). */
export async function GET(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try { return Response.json({ items: (await mine(auth.sid)).slice(0, 40), days: WATCH_DAYS, rankDays: RANK_DAYS, max: WATCH_MAX_ACTIVE, searchReady: naverSearchReady() }); } catch (e) { return fail(e); }
}

/**
 * action "add": 글 주소(와 검색어)를 확인 목록에 올린다. 발행한 지 하루가 지났으면 바로 한 번 확인한다.
 * action "check": 지금 한 번 확인한다(하루 한도는 글 누락 확인과 같이 쓴다).
 * action "keyword": 순위를 볼 검색어를 바꾼다.
 */
export async function POST(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const b = (await request.json()) as { action?: string; url?: string; keyword?: string; id?: string };
    const keyword = (b.keyword || "").trim().slice(0, 60);
    if (b.action === "check" || b.action === "keyword") {
      const ref = adminDb.collection(WATCH_COL).doc(String(b.id || ""));
      const w = (await ref.get()).data() as Watch | undefined;
      if (!w || w.uid !== auth.sid) return Response.json({ error: "확인 목록에서 글을 찾지 못했습니다." }, { status: 404 });
      if (b.action === "keyword") {
        // 검색어를 정하면 순위 추적 대상이 된다. 확인이 끝난 글도 오늘부터 다시 센다.
        const again = keyword && w.done ? { done: false, createdAt: new Date().toISOString() } : {};
        await ref.set({ keyword, ...again }, { merge: true });
        return Response.json({ item: { id: ref.id, ...w, keyword, ...again } });
      }
      if (!naverSearchReady()) return Response.json({ error: "네이버 검색 API 키가 설정되지 않았습니다." }, { status: 503 });
      const over = await takeQuota(auth, "missing");
      if (over) return over;
      const next = await appendCheck(ref.id, w, await checkExposure(w));
      return Response.json({ item: { id: ref.id, ...next } });
    }
    const at = await resolvePostUrl(b.url || "");
    if (!at) return Response.json({ error: "네이버 블로그 글 주소를 넣어 주세요. 예: https://blog.naver.com/아이디/글번호" }, { status: 400 });
    const all = await mine(auth.sid);
    const id = watchId(auth.sid, at.blogId, at.logNo);
    if (all.some((w) => w.id === id)) return Response.json({ error: "이미 확인 목록에 있는 글입니다." }, { status: 400 });
    if (all.filter((w) => !w.done).length >= WATCH_MAX_ACTIVE) return Response.json({ error: `한 번에 ${WATCH_MAX_ACTIVE}편까지 지켜볼 수 있습니다. 끝난 글을 지우거나 확인이 끝나기를 기다려 주세요.` }, { status: 400 });
    // 제목과 발행 시각은 글 목록에서 찾고, 목록에 없으면 글 화면에서 제목만 읽는다
    const listed = (await fetchPostList(at.blogId, 30, 2).catch(() => [])).find((p) => p.logNo === at.logNo);
    const title = listed?.title || (await fetchNaverPost(at.blogId, at.logNo)).title;
    if (!title) return Response.json({ error: "글 제목을 읽지 못했습니다. 공개 글인지 확인해 주세요." }, { status: 400 });
    let w: Watch = { uid: auth.sid, blogId: at.blogId, logNo: at.logNo, url: `https://blog.naver.com/${at.blogId}/${at.logNo}`, title, ...(keyword ? { keyword } : {}), ...(listed?.publishedAt ? { publishedAt: listed.publishedAt } : {}), createdAt: new Date().toISOString(), done: false, checks: [] };
    await adminDb.collection(WATCH_COL).doc(id).set(w);
    const ageH = w.publishedAt ? (Date.now() - Date.parse(w.publishedAt)) / 3600000 : 0;
    if (ageH >= 20 && naverSearchReady() && !(await takeQuota(auth, "missing"))) w = await appendCheck(id, w, await checkExposure(w));
    return Response.json({ item: { id, ...w } });
  } catch (e) {
    console.error("[blog-check/watch] 에러:", e instanceof Error ? e.message : e);
    return fail(e);
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const ref = adminDb.collection(WATCH_COL).doc(new URL(request.url).searchParams.get("id") || "-");
    const w = (await ref.get()).data() as Watch | undefined;
    if (!w || w.uid !== auth.sid) return Response.json({ error: "확인 목록에서 글을 찾지 못했습니다." }, { status: 404 });
    await ref.delete();
    return Response.json({ success: true });
  } catch (e) { return fail(e); }
}
