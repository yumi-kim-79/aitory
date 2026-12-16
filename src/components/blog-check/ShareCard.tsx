"use client";

import { useState } from "react";
import { btnGhostCls } from "@/components/blog-check/ui";

export interface ShareData { title: string; blogId: string; score: number; grade: string; a: number; aGrade: string; b: number; bGrade: string; date: string; estimated?: boolean }

const W = 1080, H = 1080;
const color = (v: number) => (v >= 80 ? "#34d399" : v >= 60 ? "#22d3ee" : v >= 50 ? "#fbbf24" : "#fb7185");

/** 진단 결과를 정사각형 그림 한 장으로 그린다. SNS나 블로그에 올릴 수 있게 PNG로 내려받는다. */
function draw(d: ShareData): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  const font = (px: number, w = 700) => `${w} ${px}px Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif`;
  g.fillStyle = "#0b111a"; g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(W / 2, 430, 60, W / 2, 430, 620);
  glow.addColorStop(0, "rgba(34,211,238,0.16)"); glow.addColorStop(1, "rgba(34,211,238,0)");
  g.fillStyle = glow; g.fillRect(0, 0, W, H);

  g.textAlign = "left"; g.textBaseline = "alphabetic";
  g.fillStyle = "#22d3ee"; g.font = font(34); g.fillText("Aitory 블로그 진단", 80, 110);
  g.textAlign = "right"; g.fillStyle = "#8a99ad"; g.font = font(28, 500); g.fillText(d.date, W - 80, 110);

  // 블로그 이름 (길면 줄인다)
  g.textAlign = "center"; g.fillStyle = "#eef4fb"; g.font = font(46);
  let name = d.title || d.blogId;
  while (g.measureText(name).width > W - 200 && name.length > 4) name = name.slice(0, -2);
  if (name !== (d.title || d.blogId)) name += "…";
  g.fillText(name, W / 2, 215);
  g.fillStyle = "#8a99ad"; g.font = font(28, 500); g.fillText(`blog.naver.com/${d.blogId}`, W / 2, 262);

  // 반원 게이지
  const cx = W / 2, cy = 590, r = 250, lw = 44;
  g.lineCap = "round"; g.lineWidth = lw;
  g.strokeStyle = "#1a2333"; g.beginPath(); g.arc(cx, cy, r, Math.PI, 2 * Math.PI); g.stroke();
  const v = Math.max(0, Math.min(100, d.score));
  g.strokeStyle = color(v); g.beginPath(); g.arc(cx, cy, r, Math.PI, Math.PI + (Math.PI * v) / 100); g.stroke();
  g.fillStyle = "#eef4fb"; g.font = font(170, 800); g.fillText(d.score.toFixed(1), cx, cy - 20);
  g.fillStyle = color(v); g.font = font(54, 800); g.fillText(`${d.grade} 등급${d.estimated ? " · 추정" : ""}`, cx, cy + 62);

  // 두 지수
  const box = (x: number, label: string, score: number, grade: string) => {
    const bw = 430, bh = 190, y = 730;
    g.fillStyle = "#131b28"; g.strokeStyle = "rgba(138,153,173,0.24)"; g.lineWidth = 2;
    g.beginPath(); g.roundRect(x, y, bw, bh, 28); g.fill(); g.stroke();
    g.textAlign = "left"; g.fillStyle = "#8a99ad"; g.font = font(30, 500); g.fillText(label, x + 36, y + 62);
    g.fillStyle = "#eef4fb"; g.font = font(76, 800); g.fillText(score.toFixed(1), x + 36, y + 150);
    g.textAlign = "right"; g.fillStyle = color(score); g.font = font(44, 800); g.fillText(grade, x + bw - 36, y + 150);
  };
  box(80, "최적화 지수", d.a, d.aGrade);
  box(570, "메이트 적합도", d.b, d.bGrade);

  g.textAlign = "center"; g.fillStyle = "#56657a"; g.font = font(26, 500);
  g.fillText("공개 자료로 계산한 참고 점수입니다 · aitory.vercel.app/blog-check", W / 2, 1010);
  return c;
}

export function ShareCard({ data }: { data: ShareData }) {
  const [msg, setMsg] = useState("");
  const save = () => {
    try {
      const url = draw(data).toDataURL("image/png");
      const a = document.createElement("a");
      a.href = url; a.download = `aitory-${data.blogId}-${data.date.replace(/[^\d]/g, "")}.png`;
      document.body.appendChild(a); a.click(); a.remove();
      setMsg("그림을 저장했습니다.");
    } catch { setMsg("이 브라우저에서는 그림을 만들지 못했습니다."); }
  };
  return (
    <span className="inline-flex items-center gap-2">
      <button id="share-card" type="button" className={btnGhostCls} onClick={save}>결과 카드 저장</button>
      {msg && <span className="text-xs text-[#8a99ad]">{msg}</span>}
    </span>
  );
}
