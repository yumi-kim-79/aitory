// 메이트 공개 명단을 읽어 월·주제별 문서(blogcheck_mates)로 저장한다. 화면 버튼과 주간 자동 수집이 함께 쓴다.
import { adminDb } from "@/lib/firebase-admin";
import { collectMates, type CollectResult } from "./mate-collect";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export interface MateSaveResult { topic: string; ok: boolean; id?: string; count: number; reason?: string; topicNameSeen?: string | null; debug?: CollectResult["debug"] }

/** 한국 시간 기준 이번 달(YYYY-MM). */
export const kstMonth = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 7);

export async function collectAndSaveMates(month: string, topics: string[]): Promise<MateSaveResult[]> {
  const results: MateSaveResult[] = [];
  for (const t of topics) {
    const r = await collectMates(t);
    if (r.ok) {
      const id = `${month}_${t.replace(/[\/\s]+/g, "-")}`;
      const ref = adminDb.collection("blogcheck_mates").doc(id);
      const old = (await ref.get()).data();
      await ref.set({ month, topic: t, mates: r.mates.slice(0, 500), ours: old?.ours ?? null, source: "auto", topicId: r.topicId, topicNameSeen: r.topicNameSeen ?? null, collectedAt: new Date().toISOString() });
      results.push({ topic: t, ok: true, id, count: r.mates.length, topicNameSeen: r.topicNameSeen ?? null });
    } else {
      results.push({ topic: t, ok: false, reason: r.reason, count: r.mates.length, debug: r.debug });
      // 첫 주제부터 명단을 못 받았으면 나머지도 같으므로 멈춘다
      if (topics.length > 1 && !r.mates.length && results.every((x) => !x.ok)) break;
    }
    if (topics.length > 1) await sleep(300);
  }
  return results;
}
