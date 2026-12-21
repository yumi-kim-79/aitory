import { BcLink as Link } from "@/components/blog-check/site";
import { GUIDES, type GuideArticle } from "@/lib/blog-check/guide";

/** 가이드 글 한 편. 로그인 없이 누구나 읽을 수 있다. */
export function GuideArticleView({ article }: { article: GuideArticle }) {
  const others = GUIDES.filter((g) => g.slug !== article.slug);
  return (
    <article className="mx-auto max-w-3xl pt-8">
      <p className="text-sm"><Link href="/blog-check/guide" className="text-[#22d3ee] hover:underline">가이드</Link></p>
      <h1 className="mt-2 text-3xl font-bold leading-snug text-[#eef4fb]">{article.title}</h1>
      <p className="mt-2 text-xs text-[#56657a]">{article.updated} 기준</p>
      <p className="mt-5 rounded-2xl border border-[rgba(34,211,238,0.3)] bg-[rgba(34,211,238,0.06)] px-5 py-4 text-[15px] leading-relaxed text-[#c8d3e0]">{article.summary}</p>
      <div className="mt-6 space-y-4 text-[15px] leading-[1.8] text-[#c8d3e0]">
        {article.blocks.map((b, i) => {
          if ("h" in b) return <h2 key={i} className="pt-4 text-xl font-bold text-[#eef4fb]">{b.h}</h2>;
          if ("p" in b) return <p key={i}>{b.p}</p>;
          if ("list" in b) return <ul key={i} className="list-disc space-y-1.5 pl-5">{b.list.map((x, j) => <li key={j}>{x}</li>)}</ul>;
          if ("note" in b) return <p key={i} className="rounded-xl bg-[#131b28] px-4 py-3 text-sm text-[#8a99ad]">{b.note}</p>;
          return (
            <div key={i} className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-[rgba(138,153,173,0.24)] text-left text-xs text-[#8a99ad]">{b.table.head.map((h) => <th key={h} className="px-2 py-2 font-medium first:pl-0">{h}</th>)}</tr></thead>
                <tbody>{b.table.rows.map((r, j) => <tr key={j} className="border-b border-[rgba(138,153,173,0.1)]">{r.map((c, k) => <td key={k} className={`px-2 py-2 first:pl-0 ${k === 0 ? "font-semibold text-[#eef4fb]" : ""}`}>{c}</td>)}</tr>)}</tbody>
              </table>
            </div>
          );
        })}
      </div>
      <div className="mt-10 rounded-2xl border border-[rgba(138,153,173,0.18)] bg-[#131b28] p-5">
        <p className="font-bold text-[#eef4fb]">내 블로그는 몇 점일까요</p>
        <p className="mt-1 text-sm text-[#8a99ad]">블로그 아이디만 넣으면 위 기준으로 바로 계산해 드립니다.</p>
        <Link href="/blog-check" className="mt-4 inline-flex min-h-[44px] items-center rounded-xl bg-[#22d3ee] px-5 text-[15px] font-bold text-[#04141a]">블로그 분석하러 가기</Link>
      </div>
      <h2 className="mt-10 text-lg font-bold text-[#eef4fb]">함께 읽어 보세요</h2>
      <ul className="mt-3 space-y-2">{others.map((g) => <li key={g.slug}><Link href={`/blog-check/guide/${g.slug}`} className="text-[#22d3ee] hover:underline">{g.title}</Link></li>)}</ul>
    </article>
  );
}
