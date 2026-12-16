import { requireAdmin } from "@/lib/blog-check/guard";
import { collectAndSaveMates } from "@/lib/blog-check/mate-store";
import { probePastMates } from "@/lib/blog-check/mate-collect";
import { MATE_TOPICS } from "@/lib/blog-check/mate-topics";

export const maxDuration = 60;

/** 메이트 공개 명단을 자동으로 읽어 월·주제별로 저장한다. topic을 주면 한 주제, all이면 25개 주제 전부. */
export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (auth instanceof Response) return auth;
  try {
    const { month, topic, all, probe } = (await request.json()) as { month: string; topic?: string; all?: boolean; probe?: boolean };
    if (!/^\d{4}-\d{2}$/.test(month || "")) return Response.json({ error: "월(YYYY-MM)이 필요합니다." }, { status: 400 });
    const topics = all ? [...MATE_TOPICS] : topic && (MATE_TOPICS as readonly string[]).includes(topic) ? [topic] : [];
    if (!topics.length) return Response.json({ error: "주제가 필요합니다." }, { status: 400 });
    if (probe) return Response.json({ probe: await probePastMates(topics[0], month) });
    return Response.json({ results: await collectAndSaveMates(month, topics) });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}
