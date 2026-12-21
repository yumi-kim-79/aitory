import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * 사용자가 넣은 주소를 서버가 대신 읽을 때 쓰는 안전한 읽기.
 * 내부망·자기 자신 주소는 막고, 넘어가는 주소(리다이렉트)도 매번 다시 확인한다.
 */
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function privateIp(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  if (v === 6) {
    const s = ip.toLowerCase();
    const mapped = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1];
    if (mapped) return privateIp(mapped);
    return s === "::" || s === "::1" || s.startsWith("fc") || s.startsWith("fd") || s.startsWith("fe8") || s.startsWith("fe9") || s.startsWith("fea") || s.startsWith("feb") || s.startsWith("::ffff:") || s.startsWith("64:ff9b:");
  }
  return true;
}

/** 공개 웹 주소인지 확인한다. 아니면 오류. */
export async function assertPublicUrl(raw: string): Promise<URL> {
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`); } catch { throw new Error("주소 형식이 맞지 않습니다."); }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("http 또는 https 주소만 읽을 수 있습니다.");
  if (u.port && u.port !== "80" && u.port !== "443") throw new Error("이 주소는 읽을 수 없습니다.");
  if (u.username || u.password) throw new Error("이 주소는 읽을 수 없습니다.");
  const host = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host.includes(".") && !host.includes(":")) throw new Error("이 주소는 읽을 수 없습니다.");
  if (/(^|\.)(localhost|local|internal|lan|home|corp)$/.test(host)) throw new Error("이 주소는 읽을 수 없습니다.");
  if (isIP(host)) { if (privateIp(host)) throw new Error("이 주소는 읽을 수 없습니다."); return u; }
  let addrs: { address: string }[];
  try { addrs = await lookup(host, { all: true }); } catch { throw new Error("주소를 찾지 못했습니다. 주소를 확인해 주세요."); }
  if (!addrs.length || addrs.some((a) => privateIp(a.address))) throw new Error("이 주소는 읽을 수 없습니다.");
  return u;
}

export interface Fetched { url: string; status: number; type: string; text: string }

/** 공개 주소의 글자 내용을 읽는다. 크기와 시간을 제한하고, 한글 예전 인코딩(euc-kr)도 읽는다. */
export async function safeFetch(raw: string, opts: { accept?: string; maxBytes?: number; timeoutMs?: number; referer?: string } = {}): Promise<Fetched> {
  const maxBytes = opts.maxBytes ?? 3_000_000;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? 12000);
  try {
    let u = await assertPublicUrl(raw);
    let res: Response | null = null;
    for (let hop = 0; hop < 5; hop++) {
      res = await fetch(u, {
        headers: { "User-Agent": UA, Accept: opts.accept || "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", "Accept-Language": "ko-KR,ko;q=0.9,en;q=0.7", ...(opts.referer ? { Referer: opts.referer } : {}) },
        redirect: "manual", cache: "no-store", signal: ctl.signal,
      });
      const loc = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
      if (!loc) break;
      u = await assertPublicUrl(new URL(loc, u).toString());
      res = null;
    }
    if (!res) throw new Error("주소가 너무 여러 번 넘어갑니다.");
    const type = res.headers.get("content-type") || "";
    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = res.body?.getReader();
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        chunks.push(value);
        size += value.length;
        if (size >= maxBytes) { await reader.cancel().catch(() => {}); break; }
      }
    }
    const buf = new Uint8Array(size);
    let at = 0;
    for (const c of chunks) { buf.set(c, at); at += c.length; }
    let charset = type.match(/charset=["']?([\w-]+)/i)?.[1]?.toLowerCase() || "";
    if (!charset) {
      const headTxt = new TextDecoder("latin1").decode(buf.subarray(0, 2048));
      charset = headTxt.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1]?.toLowerCase() || headTxt.match(/<\?xml[^>]+encoding=["']([\w-]+)/i)?.[1]?.toLowerCase() || "utf-8";
    }
    let text: string;
    try { text = new TextDecoder(charset).decode(buf); } catch { text = new TextDecoder("utf-8").decode(buf); }
    return { url: u.toString(), status: res.status, type, text };
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") throw new Error("응답이 너무 늦어 읽지 못했습니다. 잠시 뒤 다시 해 주세요.");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
