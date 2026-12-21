/** 포스트핏 로고 마크: 글(문서) 안의 체크 표시. 파비콘(public/postfit/icon.svg)과 같은 그림이다. */
export function PostfitMark({ size = 24, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} role="img" aria-label="포스트핏 로고">
      <rect width="64" height="64" rx="15" fill="#22d3ee" />
      <path d="M20 15h17l9 9v22a4 4 0 0 1-4 4H20a4 4 0 0 1-4-4V19a4 4 0 0 1 4-4z" fill="none" stroke="#04141a" strokeWidth="4.5" strokeLinejoin="round" />
      <path d="M23 34.5l6 6 12-13" fill="none" stroke="#04141a" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
