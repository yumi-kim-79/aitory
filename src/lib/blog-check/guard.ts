import { verifyToken } from "@/lib/middleware";
import { getUserDoc } from "@/lib/auth";

/** 모든 blog-check API의 첫 줄에서 부른다. 공개 전까지 관리자 전용. */
export async function requireAdmin(request: Request): Promise<{ userId: string } | Response> {
  const decoded = await verifyToken(request);
  if (!decoded) return Response.json({ error: "로그인이 필요합니다." }, { status: 401 });
  const userDoc = await getUserDoc(decoded.userId);
  if (!userDoc || userDoc.role !== "admin") {
    return Response.json({ error: "관리자 권한이 필요합니다." }, { status: 403 });
  }
  return { userId: decoded.userId };
}
