// 블로그 진단 베타 공개 준비: 공개 전에 쌓인 자료에 주인 표시(uid: "admin")를 찍는다.
// 다른 사용자의 자료가 섞여 들어오기 전에 한 번 실행한다. 여러 번 실행해도 결과는 같다.
// 실행: cd /Users/yusungyun/aitory && node scripts/blogcheck-stamp-admin.mjs
import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { readFileSync } from "fs";

const env = {};
for (const line of readFileSync(".env.local", "utf-8").split("\n")) {
  const idx = line.indexOf("=");
  if (idx > 0 && !line.startsWith("#")) {
    let val = line.slice(idx + 1).trim();
    if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
    env[line.slice(0, idx).trim()] = val;
  }
}
if (!getApps().length) {
  initializeApp({ credential: cert({ projectId: env.FIREBASE_PROJECT_ID, clientEmail: env.FIREBASE_CLIENT_EMAIL, privateKey: (env.FIREBASE_PRIVATE_KEY || "").replace(/\\n/g, "\n") }) });
}
const db = getFirestore();

const COLS = ["blogcheck_analyses", "blogcheck_scores", "blogcheck_citations", "blogcheck_refresh", "blogcheck_daily", "blogcheck_keywords", "blogcheck_ours"];
for (const col of COLS) {
  const snap = await db.collection(col).get();
  const todo = snap.docs.filter((d) => d.data().uid === undefined);
  for (let i = 0; i < todo.length; i += 400) {
    const batch = db.batch();
    todo.slice(i, i + 400).forEach((d) => batch.set(d.ref, { uid: "admin" }, { merge: true }));
    await batch.commit();
  }
  console.log(`${col}: 전체 ${snap.size}건 중 ${todo.length}건에 표시`);
}
console.log("끝");
