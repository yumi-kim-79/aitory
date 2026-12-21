"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";

// 포스트핏 시작 화면. 지원하는 블로그(네이버 블로그·티스토리·워드프레스)에서 글 쓰는 장면의 짧은 영상이 가운데에서 커지며 지나가고,
// 마지막에 포스트핏 로고가 가운데에 천천히 자리 잡는다. 8초쯤 뒤 스스로 사라지고, 아무 데나 누르면 바로 넘어간다.
// - 처음 들어왔을 때: 탭마다 한 번(아래 SEEN 스크립트가 두 번째부터 html 에 표시를 붙여 숨긴다).
// - 로그인한 직후: 한 번 더 보여 준다.
// 움직임은 CSS(globals.css 의 pf-splash*)로 하므로 스크립트가 늦게 떠도 화면을 계속 가리지 않는다.
// 로고가 나올 때 직접 만든 짧은 효과음(logo.mp3)을 튼다. 브라우저는 사람이 화면을 누르기 전에는 소리를 막으므로,
// 처음 들어왔을 때는 소리가 안 날 수 있고(막히면 조용히 넘어감) 로그인 버튼을 누른 직후에는 난다.
// 영상은 다른 회사의 실제 화면이나 로고가 아니라 AI로 만든 장면이다(public/postfit/splash, 각 60~100KB).
const SEEN = `try{if(sessionStorage.getItem("postfit-splash"))document.documentElement.setAttribute("data-pf-splash","off");else sessionStorage.setItem("postfit-splash","1")}catch(e){}`;
const CARDS = [
  { id: "naver", name: "네이버 블로그", color: "#34d399" },
  { id: "tistory", name: "티스토리", color: "#fb923c" },
  { id: "wordpress", name: "워드프레스", color: "#60a5fa" },
];

export function Splash() {
  const { user, loading } = useAuth();
  const [run, setRun] = useState(0); // 0은 처음 들어왔을 때, 1부터는 로그인 직후 다시 보여 줄 때
  const [gone, setGone] = useState(false);
  const [skip, setSkip] = useState(false);
  const sawLoggedOut = useRef(false);
  const sound = useRef<HTMLAudioElement | null>(null);
  const email = user?.email;

  // 로그아웃 상태를 본 뒤에 로그인되면(= 방금 로그인) 한 번 더 보여 준다. 새로 고침으로 로그인이 복원될 때는 해당하지 않는다.
  useEffect(() => {
    if (loading) return;
    if (!email) { sawLoggedOut.current = true; return; }
    if (!sawLoggedOut.current) return;
    sawLoggedOut.current = false;
    const t = setTimeout(() => { setGone(false); setSkip(false); setRun((n) => n + 1); }, 0);
    return () => clearTimeout(t);
  }, [loading, email]);

  // 효과음을 미리 받아 둔다
  useEffect(() => {
    const a = new Audio("/postfit/splash/logo.mp3");
    a.preload = "auto";
    a.volume = 0.6;
    sound.current = a;
    return () => { a.pause(); sound.current = null; };
  }, []);

  // 건너뛰면 소리도 멈춘다
  useEffect(() => { if (skip) sound.current?.pause(); }, [skip]);

  // 아무 키나 누르면 넘어간다
  useEffect(() => {
    if (gone) return;
    const onKey = () => setSkip(true);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [gone, run]);

  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: SEEN }} />
      {!gone && (
        <div key={run} role="presentation" onClick={() => setSkip(true)}
          onAnimationStart={(e) => {
            if (e.animationName !== "pf-splash-pop" || skip) return;
            const a = sound.current;
            if (!a) return;
            a.currentTime = 0;
            a.play().catch(() => {}); // 브라우저가 막으면 소리 없이 진행
          }}
          onAnimationEnd={(e) => { if (e.animationName === "pf-splash-out") setGone(true); }}
          className={`pf-splash${run > 0 ? " pf-splash-replay" : ""}${skip ? " pf-splash-skip" : ""}`}>
          <div className="pf-splash-glow" aria-hidden />
          {CARDS.map((c, i) => (
            <div key={c.id} className="pf-splash-card" style={{ animationDelay: `${0.1 + i * 1.45}s`, boxShadow: `0 0 90px ${c.color}40, 0 0 0 1px ${c.color}55` }} aria-hidden>
              {/* 소리 없는 짧은 영상. 영상을 못 트는 브라우저에서는 같은 장면의 그림(poster)이 보인다 */}
              <video src={`/postfit/splash/${c.id}.mp4`} poster={`/postfit/splash/${c.id}.webp`} width={854} height={480} autoPlay muted loop playsInline preload="auto" />
              <span><b style={{ background: c.color }} />{c.name}</span>
            </div>
          ))}
          <div className="pf-splash-brand">
            <svg viewBox="0 0 64 64" width="96" height="96" className="pf-splash-mark" aria-hidden>
              <rect width="64" height="64" rx="15" fill="#22d3ee" />
              <path className="pf-splash-doc" pathLength={100} d="M20 15h17l9 9v22a4 4 0 0 1-4 4H20a4 4 0 0 1-4-4V19a4 4 0 0 1 4-4z" fill="none" stroke="#04141a" strokeWidth="4.5" strokeLinejoin="round" />
              <path className="pf-splash-check" pathLength={100} d="M23 34.5l6 6 12-13" fill="none" stroke="#04141a" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <p className="pf-splash-name">포스트핏</p>
            <p className="pf-splash-tag">어느 블로그든, 올리기 전에 점검하고 올린 뒤에 확인하세요</p>
          </div>
          <button type="button" className="pf-splash-skipbtn" onClick={() => setSkip(true)}>건너뛰기</button>
        </div>
      )}
    </>
  );
}
