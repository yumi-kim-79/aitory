// 사용자별 설정: 내 블로그 아이디, 주간 리포트 메일, 새 글 자동 노출 확인. 문서 이름은 자료 주인 표시(sid)다.
import { adminDb } from "@/lib/firebase-admin";
import type { Access } from "./guard";

export interface Prefs { uid: string; blogId?: string; email?: string; weeklyMail?: boolean; autoWatch?: boolean; weeklyGoal?: number; citationsMonth?: number | null; /** 진단에서 마지막으로 넣은 블로그(아이디·주소, 플랫폼 무관)와 글 주소. 맞춤 추천이 이어서 쓴다. */ lastBlog?: string; lastPost?: string; updatedAt?: string }
const COL = "blogcheck_prefs";

export async function getPrefs(a: Pick<Access, "sid">): Promise<Prefs> {
  try {
    const d = (await adminDb.collection(COL).doc(a.sid).get()).data() as Prefs | undefined;
    if (d) return d;
  } catch { /* 없으면 기본값 */ }
  return { uid: a.sid };
}

export async function savePrefs(a: Pick<Access, "sid">, patch: Partial<Prefs>): Promise<Prefs> {
  const clean = JSON.parse(JSON.stringify({ ...patch, uid: a.sid, updatedAt: new Date().toISOString() })) as Prefs;
  await adminDb.collection(COL).doc(a.sid).set(clean, { merge: true });
  return { ...(await getPrefs(a)), ...clean };
}

/** 자동 작업(노출 확인, 주간 리포트)이 돌 대상: 내 블로그를 정해 둔 사람 모두. */
export async function allPrefs(limit = 300): Promise<Prefs[]> {
  const snap = await adminDb.collection(COL).limit(limit).get();
  return snap.docs.map((d) => d.data() as Prefs).filter((p) => !!p.blogId);
}
