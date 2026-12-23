// 베타 명단(blogcheck_beta) 인원 세기(서버 전용). 공개 안내가 자주 물어보므로 1분 동안 기억해 둔다.
import { adminDb } from "@/lib/firebase-admin";
import { betaStatusOf, BetaStatus } from "./beta";

export const BETA_COL = "blogcheck_beta";
let cache: { at: number; count: number } | null = null;

export async function betaCount(fresh = false): Promise<number> {
  if (!fresh && cache && Date.now() - cache.at < 60000) return cache.count;
  const count = (await adminDb.collection(BETA_COL).select().get()).size;
  cache = { at: Date.now(), count };
  return count;
}
/** 명단을 바꾼 뒤에 부른다 */
export const forgetBetaCount = () => { cache = null; };
export const betaOpenToAll = () => process.env.BLOGCHECK_OPEN === "1";
export async function betaStatus(fresh = false): Promise<BetaStatus> {
  return betaStatusOf(await betaCount(fresh), betaOpenToAll());
}
