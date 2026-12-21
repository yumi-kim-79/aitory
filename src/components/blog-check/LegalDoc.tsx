import { BIZ, bizLines, LEGAL_DOCS, LEGAL_EFFECTIVE, LegalDoc } from "@/lib/blog-check/legal-docs";
import { BcLink } from "@/components/blog-check/site";

/** 이용약관·개인정보처리방침·환불 규정 한 편을 그린다. 로그인 없이 읽는다. */
export default function LegalDocView({ doc }: { doc: LegalDoc }) {
  const biz = bizLines();
  return (
    <article id={`legal-${doc.slug}`} className="mx-auto max-w-3xl py-8">
      <nav aria-label="약관 문서" className="flex flex-wrap gap-1.5">
        {LEGAL_DOCS.map((d) => (
          <BcLink key={d.slug} href={`/blog-check/${d.slug}`} aria-current={d.slug === doc.slug ? "page" : undefined}
            className={`flex min-h-[38px] items-center rounded-full px-4 text-sm font-semibold ${d.slug === doc.slug ? "bg-[rgba(34,211,238,0.14)] text-[#22d3ee]" : "text-[#8a99ad] hover:bg-[#131b28] hover:text-[#eef4fb]"}`}>
            {d.title}
          </BcLink>
        ))}
      </nav>
      <h1 className="mt-6 text-2xl font-bold text-[#eef4fb] sm:text-3xl">{doc.title}</h1>
      <p className="mt-2 text-xs text-[#8a99ad]">시행일 {LEGAL_EFFECTIVE}</p>
      <p className="mt-4 text-[15px] leading-relaxed text-[#c8d3e0]">{doc.lead}</p>
      {doc.sections.map((s) => (
        <section key={s.h} className="mt-8">
          <h2 className="text-lg font-bold text-[#eef4fb]">{s.h}</h2>
          {s.p?.map((t) => <p key={t} className="mt-2 text-[15px] leading-relaxed text-[#c8d3e0]">{t}</p>)}
          {s.list && <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[15px] leading-relaxed text-[#c8d3e0]">{s.list.map((t) => <li key={t}>{t}</li>)}</ol>}
        </section>
      ))}
      <section className="mt-10 rounded-2xl border border-[rgba(138,153,173,0.18)] bg-[#131b28] p-5 text-sm leading-relaxed text-[#8a99ad]">
        <h2 className="text-[15px] font-bold text-[#eef4fb]">사업자 정보와 문의</h2>
        <ul className="mt-2 space-y-0.5">{biz.map((l) => <li key={l}>{l}</li>)}</ul>
        <a href={BIZ.kakao} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block font-semibold text-[#22d3ee] underline">카카오톡 채널로 문의하기</a>
      </section>
    </article>
  );
}
