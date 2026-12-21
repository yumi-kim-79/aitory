// 포스트핏을 열 때 잠깐 보이는 시작 화면. 로고가 그려지고 1.5초쯤 뒤 스스로 사라진다.
// 움직임은 모두 CSS(globals.css 의 pf-splash*)로 하므로 스크립트가 늦게 떠도 화면을 가리지 않는다.
// 한 번 본 뒤에는 같은 탭에서 다시 띄우지 않는다(아래 SEEN 스크립트가 html 에 표시를 붙인다).
const SEEN = `try{if(sessionStorage.getItem("postfit-splash"))document.documentElement.setAttribute("data-pf-splash","off");else sessionStorage.setItem("postfit-splash","1")}catch(e){}`;

export function Splash() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: SEEN }} />
      <div className="pf-splash" aria-hidden>
        <div className="pf-splash-glow" />
        <svg viewBox="0 0 64 64" width="92" height="92" className="pf-splash-mark">
          <rect width="64" height="64" rx="15" fill="#22d3ee" />
          <path className="pf-splash-doc" pathLength={100} d="M20 15h17l9 9v22a4 4 0 0 1-4 4H20a4 4 0 0 1-4-4V19a4 4 0 0 1 4-4z" fill="none" stroke="#04141a" strokeWidth="4.5" strokeLinejoin="round" />
          <path className="pf-splash-check" pathLength={100} d="M23 34.5l6 6 12-13" fill="none" stroke="#04141a" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <p className="pf-splash-name">포스트핏</p>
        <p className="pf-splash-tag">올리기 전에 점검하고, 올린 뒤에 확인하세요</p>
      </div>
    </>
  );
}
