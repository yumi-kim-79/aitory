import { giveBackQuota, requireAccess, takeQuota } from "@/lib/blog-check/guard";
import { naverAdReady, naverSearchReady } from "@/lib/blog-check/naver";
import { getPrefs } from "@/lib/blog-check/prefs";
import { MAX_SEEDS, readSource, recommend, SEED_POOL, sourceInfo, sourceSeeds, sourceSpare, Source } from "@/lib/blog-check/recommend";

export const maxDuration = 60;

const EMPTY: Source = { kind: "none", platform: "", label: "", posts: 0, titles: [], tags: [], categories: [], hot: [], postWords: [], notes: [] };

/**
 * 내 블로그 맞춤 추천. source는 블로그 아이디·블로그 주소·글 주소 중 하나(없으면 진단에서 마지막으로 넣은 값).
 * step이 "seeds"면 블로그를 읽어 주제 낱말만 돌려주고(네이버 API 호출 없음, 한도 차감 없음),
 * 아니면 주제 낱말(seeds, 없으면 자동)로 검색어와 글 주제를 추천한다. 결과는 저장하지 않는다.
 * 자동으로 고른 낱말에 연관 검색어가 없으면 다른 낱말로 바꿔 찾으므로, 응답의 seeds가 실제로 쓴 낱말이다.
 */
export async function POST(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const b = (await request.json()) as { source?: string; seeds?: string[]; step?: string };
    const given = (b.seeds || []).map((s) => String(s).trim()).filter(Boolean);
    let input = String(b.source ?? "").trim().slice(0, 500);
    if (!input && b.source === undefined) { const p = await getPrefs(auth); input = p.lastPost || p.lastBlog || p.blogId || ""; }
    let src = EMPTY;
    const notes: string[] = [];
    if (input) {
      try { src = await readSource(input); }
      catch (e) {
        // 주제 낱말을 직접 넣었으면 블로그를 못 읽어도 추천은 한다
        if (!given.length || b.step === "seeds") throw e;
        notes.push(`${e instanceof Error ? e.message : String(e)} 넣은 주제 낱말만으로 추천합니다.`);
      }
    }
    // 후보를 넉넉히 뽑아 앞 5개를 보여 주고, 나머지는 연관 검색어가 없는 낱말을 바꿀 때 쓴다
    const pool = sourceSeeds(src, SEED_POOL);
    const auto = pool.slice(0, MAX_SEEDS);
    const ready = naverSearchReady() && naverAdReady();
    if (b.step === "seeds") return Response.json({ source: sourceInfo(src), input, seeds: auto, ready, notes: src.notes });
    // 화면이 자동 낱말을 그대로 돌려보낸 경우도 자동으로 본다. 사용자가 고쳐 넣은 낱말은 바꾸지 않는다.
    const key = (a: string[]) => a.map((w) => w.replace(/\s/g, "").toLowerCase()).join(",");
    const isAuto = !given.length || key(given) === key(auto);
    const seeds = isAuto ? auto : given;
    if (!seeds.length) return Response.json({ error: input ? "이 블로그에서 주제 낱말을 찾지 못했습니다. 주제 낱말을 직접 넣어 주세요." : "블로그 아이디나 글 주소, 또는 주제 낱말을 넣어 주세요." }, { status: 400 });
    if (!naverSearchReady()) return Response.json({ error: "네이버 검색 API 키가 설정되지 않았습니다." }, { status: 503 });
    const over = await takeQuota(auth, "keyword", 5);
    if (over) return over;
    const rec = await recommend(seeds, src, isAuto ? { spare: sourceSpare(src, pool) } : {}).catch(async (e) => { await giveBackQuota(auth, "keyword", 5).catch(() => {}); throw e; });
    return Response.json({ source: sourceInfo(src), input, auto, ...rec, notes: [...notes, ...src.notes, ...rec.notes] });
  } catch (error) {
    console.error("[blog-check/recommend] 에러:", error instanceof Error ? error.message : error);
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}
