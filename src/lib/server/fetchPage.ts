/**
 * Fetches a web page someone pasted a link to. Refuses anything that isn't a
 * normal public website (private networks, odd ports, other protocols), on
 * every redirect and at the moment of connecting, and stops at 4 MB or 12 s.
 */
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import zlib from "node:zlib";

export class PageError extends Error {
  constructor(
    public code: "bad_url" | "blocked" | "not_found" | "not_page" | "unreachable",
    message: string
  ) {
    super(message);
  }
}

const MAX_BYTES = 4_000_000;
const TIMEOUT = 12_000;

const privateNets = new net.BlockList();
for (const [a, p] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) privateNets.addSubnet(a, p, "ipv4");

/** True only for ordinary public internet addresses. */
export function isPublicAddress(ip: string): boolean {
  const v = net.isIP(ip);
  if (v === 4) return !privateNets.check(ip, "ipv4");
  if (v !== 6) return false;
  const mapped = ip.match(/^::(?:ffff:)?(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return isPublicAddress(mapped[1]);
  // Global unicast is 2000::/3; leave out tunnels and documentation ranges.
  return /^[23][0-9a-f]{3}:/i.test(ip) && !/^(2002:|2001:(0{0,3}|0?db8|0{0,2}2[0-9a-f]):)/i.test(ip) && !/^2001::/i.test(ip);
}

const guardedLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "", 4);
    const list = addresses as unknown as dns.LookupAddress[];
    if (!list.length || list.some((a) => !isPublicAddress(a.address))) return callback(new PageError("bad_url", "private address"), "", 4);
    if (options.all) return (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, list);
    callback(null, list[0].address, list[0].family);
  });
};

export function checkUrl(input: string): URL {
  let u: URL;
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(input.trim()) ? input.trim() : `https://${input.trim()}`);
  } catch {
    throw new PageError("bad_url", "That doesn’t look like a web link.");
  }
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const okPort = u.port === "" || u.port === "80" || u.port === "443";
  if (!/^https?:$/.test(u.protocol) || !okPort || u.username || u.password || (net.isIP(host) ? !isPublicAddress(host) : !host.includes(".") || /\.(local|internal|localhost)$/i.test(host)))
    throw new PageError("bad_url", "That link can’t be opened. Paste the web address of a recipe page.");
  u.hash = "";
  return u;
}

function once(u: URL, accept = "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5"): Promise<{ status: number; location: string | null; type: string; body: Buffer; cut: boolean }> {
  return new Promise((resolve, reject) => {
    const mod = u.protocol === "https:" ? https : http;
    const req = mod.get(
      u,
      {
        lookup: guardedLookup,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; Splooshly/1.0; recipe import)",
          Accept: accept,
          "Accept-Language": "en-US,en;q=0.9",
          "Accept-Encoding": "gzip, deflate, br",
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const type = String(res.headers["content-type"] ?? "");
        const location = status >= 300 && status < 400 ? res.headers.location ?? null : null;
        if (location || status >= 400) {
          res.resume();
          clearTimeout(timer);
          return resolve({ status, location, type, body: Buffer.alloc(0), cut: false });
        }
        const enc = String(res.headers["content-encoding"] ?? "").toLowerCase();
        const stream = enc === "gzip" ? res.pipe(zlib.createGunzip()) : enc === "br" ? res.pipe(zlib.createBrotliDecompress()) : enc === "deflate" ? res.pipe(zlib.createInflate()) : res;
        const chunks: Buffer[] = [];
        let size = 0;
        const finish = () => {
          clearTimeout(timer);
          resolve({ status, location: null, type, body: Buffer.concat(chunks), cut: size > MAX_BYTES });
        };
        stream.on("data", (c: Buffer) => {
          chunks.push(c);
          size += c.length;
          if (size > MAX_BYTES) {
            // The recipe data is near the top; what we have is enough.
            stream.removeAllListeners("data");
            finish();
            req.destroy();
          }
        });
        stream.on("end", finish);
        stream.on("error", (e: Error) => (clearTimeout(timer), reject(e)));
        res.on("error", (e: Error) => (clearTimeout(timer), reject(e)));
      }
    );
    const timer = setTimeout(() => req.destroy(new PageError("unreachable", "timeout")), TIMEOUT);
    req.on("error", (e) => (clearTimeout(timer), reject(e)));
  });
}

export async function fetchPage(input: string): Promise<{ url: string; html: string }> {
  let u = checkUrl(input);
  for (let hop = 0; hop < 6; hop++) {
    let r;
    try {
      r = await once(u);
    } catch (e) {
      if (e instanceof PageError && e.code === "bad_url") throw new PageError("bad_url", "That link can’t be opened. Paste the web address of a recipe page.");
      throw new PageError("unreachable", "That site didn’t answer. Check the link, or paste the recipe text instead.");
    }
    if (r.location) {
      let next: string;
      try {
        next = new URL(r.location, u).toString();
      } catch {
        break;
      }
      u = checkUrl(next);
      continue;
    }
    if (r.status === 404 || r.status === 410) throw new PageError("not_found", "That page doesn’t exist any more. Check the link.");
    if (r.status >= 400) throw new PageError("blocked", "That site doesn’t let other apps read its pages.");
    if (r.type && !/html|xml|text\/plain/i.test(r.type)) throw new PageError("not_page", "That link isn’t a web page.");
    return { url: u.toString(), html: r.body.toString(/charset=(iso-8859-1|latin1|windows-1252)/i.test(r.type) ? "latin1" : "utf8") };
  }
  throw new PageError("unreachable", "That link kept redirecting. Open it in your browser and copy the final address.");
}

/** Fetches a recipe's photo with the same guards, so Splooshly can keep its own copy. */
export async function fetchImage(input: string): Promise<{ type: string; bytes: Buffer }> {
  let u = checkUrl(input);
  for (let hop = 0; hop < 5; hop++) {
    let r;
    try {
      r = await once(u, "image/jpeg,image/png,image/webp;q=0.9,image/*;q=0.5");
    } catch (e) {
      if (e instanceof PageError && e.code === "bad_url") throw e;
      throw new PageError("unreachable", "That photo didn’t load.");
    }
    if (r.location) {
      try {
        u = checkUrl(new URL(r.location, u).toString());
      } catch {
        break;
      }
      continue;
    }
    const type = r.type.split(";")[0].trim().toLowerCase();
    if (r.status >= 400) throw new PageError(r.status === 404 || r.status === 410 ? "not_found" : "blocked", "That photo can’t be copied.");
    if (!/^image\/(jpeg|jpg|png|webp|gif|avif)$/.test(type) || r.cut || !r.body.length) throw new PageError("not_page", "That isn’t a photo Splooshly can copy.");
    return { type, bytes: r.body };
  }
  throw new PageError("unreachable", "That photo didn’t load.");
}
