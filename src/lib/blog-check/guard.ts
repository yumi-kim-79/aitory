import { verifyToken } from "@/lib/middleware";
import { getUserDoc } from "@/lib/auth";
import { adminDb } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";

/**
 * 블로그 진단을 쓸 수 있는 사람과 그 사람의 자료 범위.
 * sid는 자료에 찍는 주인 표시다. 관리자는 모두 "admin"을 써서 공개 전에 쌓은 자료를 그대로 본다.
 */
export interface Access { userId: string; email: string; admin: boolean; sid: string }

const betaId = (email: string) => email.trim().toLowerCase().replace(/\//g, "_");

async function load(request: Request): Promise<{ userId: string; email: string; admin: boolean } | Response> {
  const decoded = await verifyToken(request);
  if (!decoded) return Response.json({ error: "로그인이 필요합니다." }, { status: 401 });
  const userDoc = await getUserDoc(decoded.userId);
  if (!userDoc) return Response.json({ error: "회원 정보를 찾지 못했습니다. 다시 로그인해 주세요." }, { status: 403 });
  return { userId: decoded.userId, email: (userDoc.email || decoded.email || "").toLowerCase(), admin: userDoc.role === "admin" };
}

/** 관리자만 쓰는 기능(명단 수집, 사용량, 베타 사용자 관리)의 첫 줄에서 부른다. */
export async function requireAdmin(request: Request): Promise<Access | Response> {
  const u = await load(request);
  if (u instanceof Response) return u;
  if (!u.admin) return Response.json({ error: "관리자 권한이 필요합니다." }, { status: 403 });
  return { ...u, sid: "admin" };
}

/** 베타 사용자 명단(blogcheck_beta)에 이메일이 있는지. BLOGCHECK_OPEN=1이면 로그인한 누구나. */
export async function isBeta(email: string): Promise<boolean> {
  if (process.env.BLOGCHECK_OPEN === "1") return true;
  if (!email) return false;
  try { return (await adminDb.collection("blogcheck_beta").doc(betaId(email)).get()).exists; } catch { return false; }
}

/** 블로그 진단 API의 첫 줄에서 부른다. 관리자와 베타 사용자만 통과한다. */
export async function requireAccess(request: Request): Promise<Access | Response> {
  const u = await load(request);
  if (u instanceof Response) return u;
  if (u.admin) return { ...u, sid: "admin" };
  if (!(await isBeta(u.email))) return Response.json({ error: "베타 사용 신청이 승인된 계정만 쓸 수 있습니다.", code: "no-beta" }, { status: 403 });
  return { ...u, sid: u.userId };
}

export const betaDocId = betaId;

/** 이 자료가 이 사람 것인지. 주인 표시가 없는 예전 자료는 관리자 것이다. */
export const owns = (a: Access, d: { uid?: string } | undefined) => !!d && (d.uid === a.sid || (a.admin && d.uid === undefined));

/** 날짜처럼 사람마다 겹치는 문서 이름 앞에 주인 표시를 붙인다. 관리자는 예전 이름 그대로. */
export const scopedId = (a: Pick<Access, "admin" | "sid">, id: string) => (a.admin ? id : `${a.sid}_${id}`);

/** 한 사람의 자료만 읽는다. 관리자는 주인 표시가 없는 예전 자료도 함께 본다. 정렬은 부르는 쪽에서 한다. */
export async function scopedDocs(a: Pick<Access, "admin" | "sid">, col: string, limit: number, select?: string[]): Promise<FirebaseFirestore.QueryDocumentSnapshot[]> {
  const q = (base: FirebaseFirestore.Query) => (select ? base.select(...select, "uid") : base);
  const own = await q(adminDb.collection(col).where("uid", "==", a.sid).limit(limit)).get();
  if (!a.admin) return own.docs;
  const legacy = await q(adminDb.collection(col).limit(limit)).get();
  const seen = new Set(own.docs.map((d) => d.id));
  return [...own.docs, ...legacy.docs.filter((d) => d.data().uid === undefined && !seen.has(d.id))];
}

/** 하루 사용 한도 (베타 사용자). 서버 부담과 AI 비용을 막는 용도다. 관리자는 제한이 없다. */
export const DAILY_LIMITS = { blog: 30, ai: 20, keyword: 30, trend: 60, missing: 5 } as const;
export type QuotaKind = keyof typeof DAILY_LIMITS;
const QUOTA_LABEL: Record<QuotaKind, string> = { blog: "블로그 분석", ai: "AI 정밀 채점", keyword: "키워드 조회", trend: "트렌드 조회", missing: "글 누락 확인" };
const kstToday = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);

/** 한도 안이면 사용 횟수를 올리고 null, 넘었으면 429 응답을 돌려준다. */
export async function takeQuota(a: Access, kind: QuotaKind, n = 1): Promise<Response | null> {
  if (a.admin) return null;
  try {
    const ref = adminDb.collection("blogcheck_quota").doc(`${a.userId}_${kstToday()}`);
    const used = Number((await ref.get()).data()?.[kind]) || 0;
    if (used + n > DAILY_LIMITS[kind]) return Response.json({ error: `${QUOTA_LABEL[kind]}은 하루 ${DAILY_LIMITS[kind]}회까지 쓸 수 있습니다. 내일 다시 이용해 주세요.`, code: "quota" }, { status: 429 });
    await ref.set({ uid: a.userId, date: kstToday(), [kind]: FieldValue.increment(n) }, { merge: true });
  } catch (e) { console.error("[blog-check] 한도 확인 실패:", e instanceof Error ? e.message : e); }
  return null;
}

export async function quotaUsed(a: Access): Promise<Record<QuotaKind, number>> {
  const out = { blog: 0, ai: 0, keyword: 0, trend: 0, missing: 0 };
  try {
    const d = (await adminDb.collection("blogcheck_quota").doc(`${a.userId}_${kstToday()}`).get()).data() || {};
    (Object.keys(out) as QuotaKind[]).forEach((k) => { out[k] = Number(d[k]) || 0; });
  } catch { /* 없으면 0 */ }
  return out;
}
