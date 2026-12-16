"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";

const KEY = "blogcheck-access";

/**
 * 로그인한 사람이 블로그 진단을 쓸 수 있는지(관리자 또는 베타 사용자).
 * 상단 메뉴와 홈 카드를 보여 줄지 정하는 데 쓴다. 한 번 물어본 결과는 탭을 닫을 때까지 기억한다.
 */
export function useBlogCheckAccess(): boolean {
  const { user, getIdToken } = useAuth();
  const email = user?.email || "";
  const admin = user?.role === "admin";
  const [ok, setOk] = useState<{ email: string; access: boolean } | null>(null);
  useEffect(() => {
    if (!email || admin) return;
    let alive = true;
    try {
      const saved = JSON.parse(sessionStorage.getItem(KEY) || "null") as { email: string; access: boolean } | null;
      if (saved && saved.email === email) { Promise.resolve().then(() => { if (alive) setOk(saved); }); return () => { alive = false; }; }
    } catch { /* 저장소를 못 쓰면 서버에 묻는다 */ }
    (async () => {
      try {
        const token = await getIdToken();
        if (!token) return;
        const j = await (await fetch("/api/blog-check/me", { headers: { Authorization: `Bearer ${token}` } })).json();
        const v = { email, access: !!j.access };
        try { sessionStorage.setItem(KEY, JSON.stringify(v)); } catch { /* 무시 */ }
        if (alive) setOk(v);
      } catch { /* 메뉴만 안 보인다 */ }
    })();
    return () => { alive = false; };
  }, [email, admin, getIdToken]);
  return admin || (!!ok && ok.email === email && ok.access);
}
