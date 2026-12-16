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
      // 달이 바뀐 직후 새 명단이 발표되기 전에는 지난달 명단이 그대로 온다. 그것을 새 달 이름으로 저장하지 않는다.
      if (!old && Number(new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(8, 10)) <= 7 && month === kstMonth()) {
        const [y, mo] = month.split("-").map(Number);
        const pm = new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 7);
        const before = (await adminDb.collection("blogcheck_mates").doc(`${pm}_${t.replace(/[\/\s]+/g, "-")}`).get()).data();
        const ids = (ms: { blogId: string }[]) => ms.map((m) => m.blogId).sort().join(",");
        if (Array.isArray(before?.mates) && before.mates.length && ids(before.mates) === ids(r.mates)) {
          results.push({ topic: t, ok: false, count: r.mates.length, reason: "지난달과 같은 명단입니다. 새 달 명단이 아직 발표되지 않은 것으로 보고 저장하지 않았습니다." });
          if (topics.length > 1) await sleep(300);
          continue;
        }
      }
      // 같은 달 안에서 다시 가져오면, 직전 수집의 순위를 남겨 등락을 보여 준다 (같은 날 다시 누르면 그 전 기록을 유지)
      const day = (iso?: string) => (iso ? new Date(new Date(iso).getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10) : "");
      const nowIso = new Date().toISOString();
      let prev = old?.prev ?? null;
      if (Array.isArray(old?.mates) && old.mates.length && day(old.collectedAt) !== day(nowIso)) {
        const sorted = [...(old.mates as { blogId: string; citationsTotal: number }[])].sort((a, b) => b.citationsTotal - a.citationsTotal);
        prev = { collectedAt: old.collectedAt ?? null, ranks: Object.fromEntries(sorted.filter((m) => m.blogId).map((m, i) => [m.blogId, i + 1])) };
      }
      await ref.set({ month, topic: t, mates: r.mates.slice(0, 500), ours: old?.ours ?? null, prev, source: "auto", topicId: r.topicId, topicNameSeen: r.topicNameSeen ?? null, rawFirst: r.rawFirst ?? null, collectedAt: nowIso });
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
