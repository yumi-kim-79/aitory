import { after } from "next/server";
import { adminDb } from "@/lib/firebase-admin";
import { verifyToken } from "@/lib/middleware";
import { getUserDoc } from "@/lib/auth";
import { requireAdmin } from "@/lib/blog-check/guard";
import { kstDay } from "@/lib/blog-check/beta";
import { mailReady, sendMail } from "@/lib/blog-check/mail";

export const maxDuration = 30;
const COL = "blogcheck_feedback";
/** 한 사람이 하루에 보낼 수 있는 의견 수(장난·실수로 쌓이는 것을 막는다) */
const PER_DAY = 20;
const KINDS = ["bug", "idea", "good"] as const;
export type FeedbackKind = (typeof KINDS)[number];
const KIND_LABEL: Record<FeedbackKind, string> = { bug: "불편해요", idea: "이런 게 있으면", good: "좋아요" };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] || c);

/** 사이트 안에서 보낸 의견 저장. 로그인한 누구나 보낼 수 있다. 보고 있던 화면 주소(path)는 화면이 함께 보낸다. */
export async function POST(request: Request) {
  const decoded = await verifyToken(request);
  if (!decoded) return Response.json({ error: "로그인이 필요합니다." }, { status: 401 });
  try {
    const b = (await request.json()) as { text?: string; path?: string; kind?: string };
    const text = String(b.text || "").trim().slice(0, 1000);
    if (text.length < 2) return Response.json({ error: "의견을 한 줄만 적어 주세요." }, { status: 400 });
    const kind: FeedbackKind = (KINDS as readonly string[]).includes(String(b.kind)) ? (b.kind as FeedbackKind) : "bug";
    const raw = String(b.path || "").replace(/[\r\n]/g, "").slice(0, 200);
    // 사이트 안 주소만 받는다(관리자 화면에서 링크로 열리므로)
    const path = /^\/(?!\/)/.test(raw) ? raw : "";
    const userDoc = await getUserDoc(decoded.userId);
    const email = String(userDoc?.email || decoded.email || "").toLowerCase();
    const day = kstDay();
    const sent = await adminDb.collection(COL).where("uid", "==", decoded.userId).where("day", "==", day).select().get();
    if (sent.size >= PER_DAY) return Response.json({ error: `의견은 하루 ${PER_DAY}건까지 보낼 수 있습니다. 급한 일은 카카오톡 채널로 알려 주세요.` }, { status: 429 });
    const ua = (request.headers.get("user-agent") || "").slice(0, 200);
    await adminDb.collection(COL).add({ uid: decoded.userId, email, text, path, kind, ua, day, createdAt: new Date().toISOString(), done: false });
    // 관리자에게 메일로도 알린다(메일이 연결돼 있을 때만, 실패해도 저장은 그대로)
    const to = (process.env.GMAIL_USER || "").trim();
    if (to && mailReady()) {
      after(async () => {
        await sendMail(to, `[포스트핏 의견] ${KIND_LABEL[kind]} · ${path || "화면 모름"}`,
          `<p><b>${esc(KIND_LABEL[kind])}</b> · ${esc(email)} · ${esc(path)}</p><p style="white-space:pre-wrap">${esc(text)}</p><p style="color:#888">포스트핏 &gt; 안내 &gt; 의견 모음에서 모아 볼 수 있습니다.</p>`);
      });
    }
    return Response.json({ success: true });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}

/** 모인 의견(관리자). 최근 것부터 500건. */
export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (auth instanceof Response) return auth;
  try {
    const snap = await adminDb.collection(COL).orderBy("createdAt", "desc").limit(500).get();
    return Response.json({ items: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}

/** {id, done}: 확인함 표시를 바꾼다(관리자). */
export async function PATCH(request: Request) {
  const auth = await requireAdmin(request);
  if (auth instanceof Response) return auth;
  const { id, done } = (await request.json()) as { id?: string; done?: boolean };
  if (!id) return Response.json({ error: "id가 필요합니다." }, { status: 400 });
  await adminDb.collection(COL).doc(String(id)).set({ done: !!done }, { merge: true });
  return Response.json({ success: true });
}

export async function DELETE(request: Request) {
  const auth = await requireAdmin(request);
  if (auth instanceof Response) return auth;
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!id) return Response.json({ error: "id가 필요합니다." }, { status: 400 });
  await adminDb.collection(COL).doc(id).delete();
  return Response.json({ success: true });
}
