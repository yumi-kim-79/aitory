import { POSTFIT_URL } from "@/lib/blog-check/site";
import { requireAccess, scopedDocs } from "@/lib/blog-check/guard";
import { getPrefs } from "@/lib/blog-check/prefs";
import { buildWeeklyReport, reportHtml, reportSubject } from "@/lib/blog-check/report";
import { mailReady, sendMail } from "@/lib/blog-check/mail";

export const maxDuration = 60;
// 메일 속 단추는 늘 포스트핏 주소로 건다
const site = () => POSTFIT_URL;

/** 지금까지의 7일을 묶은 리포트 미리보기와 지난 리포트 목록. */
export async function GET(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const prefs = await getPrefs(auth);
    const past = await scopedDocs(auth, "blogcheck_reports", 60).then((d) => d.map((x) => x.data() as { to?: string }).sort((a, b) => (b.to || "").localeCompare(a.to || "")).slice(0, 8)).catch(() => []);
    if (!prefs.blogId) return Response.json({ report: null, past, mailReady: mailReady(), prefs: { ...prefs, email: prefs.email || auth.email } });
    const report = await buildWeeklyReport(auth, prefs);
    return Response.json({ report, past, mailReady: mailReady(), prefs: { ...prefs, email: prefs.email || auth.email } });
  } catch (error) {
    console.error("[blog-check/report] 에러:", error instanceof Error ? error.message : error);
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}

/** 지금 리포트를 내 메일로 한 번 보내 본다. 받는 주소는 설정에 저장한 내 주소뿐이다. */
export async function POST(request: Request) {
  const auth = await requireAccess(request);
  if (auth instanceof Response) return auth;
  try {
    const prefs = await getPrefs(auth);
    if (!prefs.blogId) return Response.json({ error: "먼저 내 블로그를 정해 주세요." }, { status: 400 });
    if (!mailReady()) return Response.json({ error: "메일 발송 서비스가 아직 연결되지 않았습니다." }, { status: 503 });
    const report = await buildWeeklyReport(auth, prefs);
    const sent = await sendMail(prefs.email || auth.email, reportSubject(report), reportHtml(report, site()));
    if (!sent.ok) return Response.json({ error: sent.error }, { status: 502 });
    return Response.json({ success: true, to: prefs.email || auth.email });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, { status: 500 });
  }
}
