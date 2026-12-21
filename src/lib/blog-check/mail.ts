// 메일 발송. 발송 서비스가 연결되기 전에는 mailReady()가 false이고, 리포트는 화면에서만 보인다.
// RESEND_API_KEY와 BLOGCHECK_MAIL_FROM(예: "포스트핏 <report@내도메인>")이 있으면 Resend로 보낸다.

export const mailReady = () => !!(process.env.RESEND_API_KEY && process.env.BLOGCHECK_MAIL_FROM);

export async function sendMail(to: string, subject: string, html: string): Promise<{ ok: boolean; error?: string }> {
  if (!mailReady()) return { ok: false, error: "메일 발송 서비스가 아직 연결되지 않았습니다." };
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.BLOGCHECK_MAIL_FROM, to: [to], subject, html }),
      cache: "no-store",
    });
    if (!res.ok) return { ok: false, error: `메일 발송 실패 (${res.status}): ${(await res.text()).replace(/\s+/g, " ").slice(0, 160)}` };
    return { ok: true };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}
