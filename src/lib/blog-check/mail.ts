// 메일 발송: Gmail 계정으로 보낸다(SMTP, smtp.gmail.com:465). 별도 패키지 없이 Node의 tls만 쓴다.
// 환경변수 GMAIL_USER(보내는 Gmail 주소)와 GMAIL_APP_PASSWORD(구글 계정의 "앱 비밀번호" 16자리)가 있어야 한다.
// 없으면 mailReady()가 false이고, 리포트는 화면에서만 보인다. Gmail은 하루 약 500통까지 보낼 수 있다.
import tls from "node:tls";

const user = () => (process.env.GMAIL_USER || "").trim();
const pass = () => (process.env.GMAIL_APP_PASSWORD || "").replace(/\s/g, "");
export const mailReady = () => !!(user() && pass());

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const word = (s: string) => `=?UTF-8?B?${b64(s)}?=`;
const lines76 = (s: string) => s.replace(/(.{76})/g, "$1\r\n");
const okAddr = (s: string) => /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(s);

/** SMTP 대화 한 번. 서버 응답 코드가 기대와 다르면 그 줄을 오류로 던진다. */
function smtp(to: string, data: string, timeoutMs = 15000): Promise<void> {
  return new Promise((resolve, reject) => {
    const sock = tls.connect({ host: "smtp.gmail.com", port: 465, servername: "smtp.gmail.com" });
    const steps: [string | null, number][] = [
      [null, 220], [`EHLO postfit.local`, 250], ["AUTH LOGIN", 334], [b64(user()), 334], [b64(pass()), 235],
      [`MAIL FROM:<${user()}>`, 250], [`RCPT TO:<${to}>`, 250], ["DATA", 354], [`${data}\r\n.`, 250], ["QUIT", 221],
    ];
    let i = 0, buf = "", done = false;
    const end = (e?: Error) => { if (done) return; done = true; sock.destroy(); if (e) reject(e); else resolve(); };
    sock.setTimeout(timeoutMs, () => end(new Error("메일 서버가 응답하지 않습니다.")));
    sock.on("error", (e) => end(e));
    sock.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      // 여러 줄 응답은 "250-..."로 이어지고 마지막 줄만 "250 ..."이다
      const last = buf.split("\r\n").filter(Boolean).pop() || "";
      if (!buf.endsWith("\r\n") || !/^\d{3} /.test(last)) return;
      buf = "";
      const code = Number(last.slice(0, 3));
      if (code !== steps[i][1]) return end(new Error(i === 4 ? "Gmail 로그인에 실패했습니다. 앱 비밀번호를 확인해 주세요." : `메일 서버 오류: ${last.slice(0, 120)}`));
      i++;
      if (i >= steps.length) return end();
      sock.write(`${steps[i][0]}\r\n`);
    });
  });
}

export async function sendMail(to: string, subject: string, html: string): Promise<{ ok: boolean; error?: string }> {
  if (!mailReady()) return { ok: false, error: "메일 발송이 아직 연결되지 않았습니다." };
  const rcpt = to.trim();
  if (!okAddr(rcpt) || !okAddr(user())) return { ok: false, error: "메일 주소를 확인해 주세요." };
  const name = (process.env.BLOGCHECK_MAIL_NAME || "포스트핏").replace(/[\r\n]/g, "");
  const message = [
    `From: ${word(name)} <${user()}>`,
    `To: <${rcpt}>`,
    `Subject: ${word(subject.replace(/[\r\n]/g, " ").slice(0, 150))}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${Date.now()}.${Math.random().toString(36).slice(2)}@${user().split("@")[1]}>`,
    "MIME-Version: 1.0",
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    lines76(b64(html)),
  ].join("\r\n");
  try { await smtp(rcpt, message); return { ok: true }; }
  catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}
