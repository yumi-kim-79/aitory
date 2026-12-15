"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card, Empty } from "@/components/blog-check/ui";

interface Kw { title: string; traffic: string }

export default function TrendPage() {
  const [list, setList] = useState<Kw[]>([]);
  const [at, setAt] = useState("");
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");

  useEffect(() => {
    fetch("/api/trend/fetch").then((r) => r.json()).then((j) => {
      if (!j.keywords) throw new Error();
      setList(j.keywords); setAt(j.updatedAt || ""); setState("ok");
    }).catch(() => setState("error"));
  }, []);

  const num = (t: string) => parseInt(t.replace(/[^0-9]/g, ""), 10) || 0;
  const max = Math.max(1, ...list.map((k) => num(k.traffic)));

  return (
    <div>
      <h1 className="mt-8 text-3xl font-bold text-[#eef4fb]">트렌드 분석</h1>
      <p className="mt-2 text-sm text-[#8a99ad]">지금 급상승하는 검색어를 보고, 쓸 만한지 바로 키워드 분석으로 넘깁니다.</p>
      <div className="mt-6">
        <Card title="구글 급상승 검색어 (한국)" right={at && <span className="text-xs text-[#8a99ad]">{new Date(at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })} 기준</span>}>
          {state === "loading" && <Empty>불러오는 중</Empty>}
          {state === "error" && <Empty>급상승 검색어를 가져오지 못했습니다. 잠시 후 다시 열어 주세요.</Empty>}
          {state === "ok" && (
            <ol className="divide-y divide-[rgba(138,153,173,0.12)]">
              {list.map((k, i) => (
                <li key={k.title} className="grid grid-cols-[2em_minmax(0,1fr)_auto] items-center gap-3 py-2.5 text-sm">
                  <span className="font-bold text-[#8a99ad]">{i + 1}</span>
                  <div>
                    <p className="font-semibold text-[#eef4fb]">{k.title}</p>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#1a2333]"><div className="h-full rounded-full bg-[#22d3ee]" style={{ width: `${(num(k.traffic) / max) * 100}%` }} /></div>
                  </div>
                  <span className="flex items-center gap-3">
                    <span className="text-xs tabular-nums text-[#8a99ad]">{k.traffic || "급상승"}</span>
                    <Link href={`/blog-check/keyword?q=${encodeURIComponent(k.title)}`} className="whitespace-nowrap font-semibold text-[#22d3ee]">빈틈 보기</Link>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Card>
        <p className="mt-3 text-xs text-[#56657a]">네이버 검색어 추이 그래프는 검색어트렌드 API를 붙인 뒤에 추가됩니다.</p>
      </div>
    </div>
  );
}
