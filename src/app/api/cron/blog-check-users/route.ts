import { POSTFIT_URL } from "@/lib/blog-check/site";
import { adminDb } from "@/lib/firebase-admin";
import { allPrefs } from "@/lib/blog-check/prefs";
import { runWatchJob } from "@/lib/blog-check/watch";
import { buildWeeklyReport, reportHtml, reportSubject } from "@/lib/blog-check/report";
import { mailReady, sendMail } from "@/lib/blog-check/mail";
import { naverSearchReady } from "@/lib/blog-check/naver";

export const maxDuration = 60;

/**
 * 사용자별 자동 작업. 매일 아침(한국 시간 9시 10분) Vercel Cron이 부른다.
 * ① 발행 후 노출 확인: 새 글을 확인 목록에 올리고, 하루 지난 글을 확인한다.
 * ② 월요일에는 지난주(월~일) 주간 리포트를 만들어 저장하고, 메일 받기를 켠 사람에게 보낸다(발송 서비스가 연결돼 있을 때).
 * ?report=1 을 붙이면 요일과 상관없이 리포트까지 만든다(확인용).
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const ok = secret ? request.headers.get("authorization") === `Bearer ${secret}` : (request.headers.get("user-agent") || "").includes("vercel-cron");
  if (!ok) return Response.json({ error: "권한이 없습니다." }, { status: 401 });
  const started = Date.now();
  try {
    const prefs = await allPrefs();
    const watch = naverSearchReady() ? await runWatchJob(prefs, { deadline: started + 30000 }) : { skippedAll: "검색 API 키 없음" };

    const kst = new Date(Date.now() + 9 * 3600000);
    const reports = { built: 0, mailed: 0, failed: 0 };
    if (kst.getUTCDay() === 1 || new URL(request.url).searchParams.get("report") === "1") {
      const yesterday = new Date(kst.getTime() - 86400000).toISOString().slice(0, 10);
      const site = POSTFIT_URL;
      for (const p of prefs) {
        if (Date.now() - started > 52000) break;
        const id = `${p.uid}_${yesterday}`;
        try {
          if ((await adminDb.collection("blogcheck_reports").doc(id).get()).exists) continue;
          const scope = { admin: p.uid === "admin", sid: p.uid };
          const r = await buildWeeklyReport(scope, p, yesterday);
          let mailed = false;
          if (p.weeklyMail && p.email && mailReady()) mailed = (await sendMail(p.email, reportSubject(r), reportHtml(r, site))).ok;
          await adminDb.collection("blogcheck_reports").doc(id).set(JSON.parse(JSON.stringify({ uid: p.uid, ...r, mailed })));
          reports.built++; if (mailed) reports.mailed++;
        } catch (e) { reports.failed++; console.error("[cron/blog-check-users] 리포트 실패:", p.uid, e instanceof Error ? e.message : e); }
      }
    }
    return Response.json({ success: true, users: prefs.length, watch, reports, ms: Date.now() - started });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "알 수 없는 오류";
    console.error("[cron/blog-check-users] 에러:", msg);
    return Response.json({ error: msg }, { status: 500 });
  }
}
