import { PostfitMark } from "@/components/blog-check/Logo";

const POINTS = ["블로그 아이디만 넣으면 등급과 고칠 곳이 나옵니다", "초안을 붙여 넣으면 깎인 문장과 고친 예시를 알려 줍니다", "분석과 추천은 기간 제한 없이 무료입니다"];

/** 포스트핏 로그인·가입 화면 옆에 두는 소개. 넓은 화면에서만 보인다. */
export function AuthBrand() {
  return (
    <aside className="pf-rise hidden w-full max-w-sm lg:block">
      <PostfitMark size={56} />
      <p className="mt-6 text-[32px] font-bold leading-tight text-[#eef4fb]" style={{ fontFamily: "var(--font-display)" }}>올리기 전에 점검하고,<br />올린 뒤에 확인하세요</p>
      <ul className="mt-6 space-y-3 text-[15px] leading-relaxed text-[#c8d3e0]">
        {POINTS.map((t) => <li key={t} className="flex gap-2.5"><span className="flex-none text-[#22d3ee]" aria-hidden>✓</span>{t}</li>)}
      </ul>
    </aside>
  );
}
