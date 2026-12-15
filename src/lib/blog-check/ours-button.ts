// 즐겨찾기 단추(북마클릿)에 담기는 코드.
// 로그인한 내 블로그 화면(프로필의 "9.1만 인용" 배지와 그 팝업)에서 누르면 화면 글자에서 인용수만 읽어
// 이 도구 주소 뒤에 붙여 새 탭으로 연다. 쿠키나 다른 내용은 읽지도 보내지도 않는다.
// 아래 함수는 글자 그대로 단추에 담기므로, 바깥 값을 쓰지 않고 옛 문법으로만 쓴다.

/* eslint-disable no-var */
function run(origin: string) {
  var V = "(\\d[\\d,]*(?:\\.\\d+)?)\\s*(억|만|천)?";
  var toNum = function (n: string, u: string | undefined) {
    var x = parseFloat(n.replace(/,/g, "")) * (u === "억" ? 1e8 : u === "만" ? 1e4 : u === "천" ? 1e3 : 1);
    return isFinite(x) ? Math.round(x) : NaN;
  };
  var docs: Document[] = [document];
  try { for (var i = 0; i < window.frames.length; i++) { try { docs.push(window.frames[i].document); } catch (e) { /* 다른 사이트 틀은 건너뛴다 */ } } } catch (e) { /* 무시 */ }
  var total = NaN, approx = 0, month = "", basis = "";
  for (var j = 0; j < docs.length; j++) {
    var sel = "";
    try { sel = String(docs[j].getSelection() || ""); } catch (e) { /* 무시 */ }
    var s = sel.match(new RegExp(V));
    if (s && isNaN(total)) { total = toNum(s[1], s[2]); approx = s[2] ? 1 : 0; }
  }
  for (var k = 0; k < docs.length; k++) {
    var body = docs[k].body;
    var t = body ? body.innerText : "";
    var a = t.match(new RegExp("누적\\s*인용수?\\s*[:：]?\\s*" + V)) || t.match(new RegExp(V + "\\s*인용(?!수)"));
    if (a && isNaN(total)) { total = toNum(a[1], a[2]); approx = a[2] ? 1 : 0; }
    var b = t.match(new RegExp("(\\d{1,2})월\\s*인용수\\s*\\([^)]*선정[^)]*\\)\\s*[:：]\\s*" + V));
    if (b && !basis) basis = b[1] + ":" + toNum(b[2], b[3]);
    var m = t.match(new RegExp("(\\d{1,2})월\\s*인용수\\s*[:：]\\s*" + V));
    if (m && !month) month = m[1] + ":" + toNum(m[2], m[3]);
  }
  if (isNaN(total)) { alert("인용수를 찾지 못했습니다. 내 블로그 프로필의 '인용' 배지가 보이는 화면에서 눌러 주세요."); return; }
  window.open(origin + "/blog-check/mate?ours=" + total + "&approx=" + approx + (month ? "&m=" + month : "") + (basis ? "&b=" + basis : ""), "_blank");
}
/* eslint-enable no-var */

export function bookmarkletCode(origin: string) {
  return `javascript:${encodeURIComponent(`(${run.toString()})(${JSON.stringify(origin)});`)}`;
}
/** 단추가 넘겨준 "12:20000" 꼴을 읽는다. */
export function parseMonthPair(v: string | null): { month: number; count: number } | null {
  const m = (v || "").match(/^(\d{1,2}):(\d{1,12})$/);
  return m && Number(m[1]) >= 1 && Number(m[1]) <= 12 ? { month: Number(m[1]), count: Number(m[2]) } : null;
}
