import Anthropic from "@anthropic-ai/sdk";
import { adminDb } from "@/lib/firebase-admin";
import { requireAccess, takeQuota } from "@/lib/blog-check/guard";
import { DraftInput, Finding, runRules, summarize } from "@/lib/blog-check/rules";
import { AiResult, buildAnswerItemsPrompt, buildScoringPrompt, parseJsonLoose, SCORING_MODEL, SCORING_SYSTEM } from "@/lib/blog-check/prompt";
import { bumpClaudeUsage, naverSearch, naverSearchReady } from "@/lib/blog-check/naver";
import { AxisKey, RUBRIC_VERSION } from "@/lib/blog-check/rubric";
import { fetchNaverPost, resolvePostUrl } from "@/lib/blog-check/naver-blog";

export const maxDuration = 120;

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const norm = (s: string) => s.replace(/\s+/g, "");

// 이 모델은 답하기 전에 생각하는 분량도 출력 토큰에 들어가므로, 답이 잘리지 않게 한도를 넉넉히 준다. temperature는 받지 않는다.
async function ask(prompt: string, system?: string, maxTokens = 3000): Promise<string> {
  const res = await client.messages.create({
    model: SCORING_MODEL,
    max_tokens: Math.max(8000, maxTokens * 3),
    ...(system ? { system } : {}),
    messages: [{ role: "user", content: prompt }],
  });
  await bumpClaudeUsage(res.usage?.input_tokens || 0, res.usage?.output_tokens || 0);
  return res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
}

/** 진행 단계를 한 줄씩(JSON) 스트리밍으로 보낸다: {step} ... {done} 또는 {error} */
export async function POST(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;

  const body = (await request.json()) as DraftInput & { url?: string; useAi?: boolean; save?: boolean };
  // 발행 후 진단은 글 주소만 있어도 된다: 본문과 사진 수를 직접 읽어 온다
  let fetchedBody = "";
  if (!body.body?.trim() && body.url) {
    const ref = await resolvePostUrl(body.url);
    if (!ref) return Response.json({ error: "글 하나의 주소를 넣어 주세요. 예: blog.naver.com/아이디/글번호 (블로그 첫 화면 주소로는 진단할 수 없습니다)" }, { status: 400 });
    body.url = `https://blog.naver.com/${ref.blogId}/${ref.logNo}`;
    try {
      const post = await fetchNaverPost(ref.blogId, ref.logNo);
      fetchedBody = post.text;
      body.body = post.text;
      if (!body.title?.trim()) body.title = post.title;
      if (body.photosManual == null) body.photosManual = post.photos;
      body.stage = "post";
    } catch (e) {
      return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
    }
  }
  if (!body.title?.trim() || !body.body?.trim()) return Response.json({ error: "제목과 본문을 넣어 주세요. 이미 올린 글은 글 주소만 넣어도 됩니다." }, { status: 400 });
  const input: DraftInput = { title: body.title.trim(), body: body.body, keyword: body.keyword?.trim(), stage: body.stage === "post" ? "post" : "pre", kind: body.kind, photosManual: body.photosManual ?? null };

  if (body.useAi !== false) {
    const over = await takeQuota(auth, "ai");
    if (over) return over;
  }

  const encoder = new TextEncoder();
  const readable = new ReadableStream({
    async start(controller) {
      const send = (o: unknown) => controller.enqueue(encoder.encode(JSON.stringify(o) + "\n"));
      try {
        send({ step: "rules" });
        const rule = runRules(input);
        let ai: AiResult | null = null;
        let rank: number | null | undefined;
        let answerItems: string[] | null = null;
        const notes: string[] = [];

        if (body.useAi !== false) {
          if (input.keyword && naverSearchReady()) {
            send({ step: "answers" });
            try {
              const tops = await naverSearch("blog", input.keyword, "sim", 100);
              answerItems = parseJsonLoose<string[]>(await ask(buildAnswerItemsPrompt(input.keyword, tops.slice(0, 10)), undefined, 500), "[");
              if (input.stage === "post" && body.url) {
                const logNo = body.url.match(/(\d{9,})/)?.[1];
                const idx = logNo ? tops.findIndex((t) => t.link.includes(logNo)) : -1;
                rank = idx >= 0 ? idx + 1 : null;
              }
            } catch (e) {
              notes.push("대표 답 수집 실패: " + (e instanceof Error ? e.message : String(e)));
            }
          } else if (input.keyword) {
            notes.push("네이버 검색 API 키가 없어 대표 답은 AI가 아는 범위에서 판단했고, 검색 순위는 확인하지 못했습니다.");
          }
          send({ step: "scoring" });
          const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
          ai = parseJsonLoose<AiResult>(await ask(buildScoringPrompt(input, rule, answerItems, today), SCORING_SYSTEM), "{");
          if (!ai?.scores) { ai = null; notes.push("AI 응답을 읽지 못해 규칙 점수만 냈습니다."); }
        }

        const summary = summarize(rule, ai?.scores || null, !!input.keyword);
        const bodyN = norm(rule.cleanText + input.title);
        const aiFindings: Finding[] = (ai?.findings || [])
          .filter((f) => f?.reason)
          .map((f) => ({ axis: f.axis as AxisKey, by: "ai" as const, reason: f.reason, quote: f.quote && bodyN.includes(norm(f.quote).slice(0, 25)) ? f.quote : undefined, fix: f.fix || undefined, ask: f.ask || undefined }));
        const findings = [...rule.findings, ...aiFindings];
        const result = {
          id: "", fetchedBody,
          stage: input.stage, title: input.title, keyword: input.keyword || "", kind: input.kind || "", url: body.url || "",
          total: summary.total, grade: summary.grade, axes: summary.axes, items: summary.items, ai: summary.ai,
          findings, metrics: rule.metrics, sections: rule.sections,
          titleAlternatives: (ai?.titleAlternatives || []).filter(Boolean).slice(0, 3),
          missingAnswerItems: ai?.missingAnswerItems || [], answerItems: answerItems || [],
          experienceQuestions: ai?.experienceQuestions || [],
          rank: rank === undefined ? undefined : rank, notes,
          rubricVersion: RUBRIC_VERSION, model: ai ? SCORING_MODEL : "", createdAt: new Date().toISOString(),
        };

        if (body.save !== false) {
          send({ step: "saving" });
          try {
            const { id: _omit, fetchedBody: _fb, items: _items, sections: _sections, rank: r, ...doc } = result;
            void _omit; void _fb; void _items; void _sections;
            const ref = await adminDb.collection("blogcheck_scores").add(JSON.parse(JSON.stringify({ ...doc, rank: r ?? null, photos: rule.metrics.imgN, findingCount: findings.length, userId: auth.userId, uid: auth.sid })));
            result.id = ref.id;
          } catch (e) {
            notes.push("기록 저장 실패: " + (e instanceof Error ? e.message : String(e)));
          }
        }
        send({ done: result });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        console.error("[blog-check/draft] 에러:", msg);
        send({ error: msg });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(readable, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-cache, no-transform" } });
}
