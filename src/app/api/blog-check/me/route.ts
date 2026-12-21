import { verifyToken } from "@/lib/middleware";
import { getUserDoc } from "@/lib/auth";
import { isBeta, limitsOf, quotaUsed } from "@/lib/blog-check/guard";
import { resolvePlan } from "@/lib/blog-check/plan";
import { QUOTA } from "@/lib/blog-check/plans";

export const maxDuration = 15;

/** 지금 로그인한 사람이 블로그 진단을 쓸 수 있는지, 적용되는 요금제, 오늘·이번 달 쓴 횟수. 화면이 메뉴와 안내를 정하는 데 쓴다. */
export async function GET(request: Request) {
  const decoded = await verifyToken(request);
  if (!decoded) return Response.json({ access: false, admin: false, reason: "login" }, { status: 401 });
  const userDoc = await getUserDoc(decoded.userId);
  const admin = userDoc?.role === "admin";
  const email = (userDoc?.email || decoded.email || "").toLowerCase();
  const access = admin || (await isBeta(email));
  if (!access) return Response.json({ access: false, admin: false, reason: "no-beta", email });
  const plan = await resolvePlan(email, admin);
  const used = admin ? null : await quotaUsed({ userId: decoded.userId });
  const periods = Object.fromEntries(Object.entries(QUOTA).map(([k, v]) => [k, v.period]));
  return Response.json({ access: true, admin, email, plan, limits: admin ? null : limitsOf(plan), used, periods });
}
