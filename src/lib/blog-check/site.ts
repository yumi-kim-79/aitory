// 포스트핏(postfit.kr)과 Aitory가 한 저장소의 같은 코드로 돌아간다.
// 포스트핏은 Firebase App Hosting 에 올리고 NEXT_PUBLIC_SITE=postfit 으로 빌드한다(apphosting.yaml).
// 그 빌드에서는 /blog-check 아래 화면이 맨 앞 주소(/keyword, /draft …)로 보인다(next.config.ts 의 rewrites).

export const IS_POSTFIT = process.env.NEXT_PUBLIC_SITE === "postfit";
export const POSTFIT_URL = "https://postfit.kr";
export const BC_PREFIX = "/blog-check";

/** "/blog-check/keyword?q=1" → "/keyword?q=1", "/blog-check" → "/" */
export function stripBc(path: string): string {
  if (path === BC_PREFIX) return "/";
  if (path.startsWith(BC_PREFIX + "/") || path.startsWith(BC_PREFIX + "?") || path.startsWith(BC_PREFIX + "#")) {
    const rest = path.slice(BC_PREFIX.length);
    return rest.startsWith("/") ? rest : "/" + rest;
  }
  return path;
}
