/** Telling web addresses apart: the same recipe pasted twice, and photos that aren't Splooshly's own yet. Pure. */
import type { Recipe } from "./recipes";

/** Added by apps when a link is shared; the page is the same without them. */
const TRACKING = /^(?:utm_.*|fbclid|gclid|igshid|igsh|mc_[a-z]+|epik|smid|ref|ref_src|source|share|si|_t|_r|srsltid|mibextid|rdid|share_url)$/i;

/** One name for a page, however its link was copied. Null for a site's front page or no link at all. */
export function linkKey(link: string | null | undefined): string | null {
  const text = (link ?? "").trim();
  if (!text) return null;
  let u: URL;
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol)) return null;
  const host = u.hostname.toLowerCase().replace(/^(?:www|m|mobile|amp)\./, "");
  // Instagram, TikTok and YouTube show one video under several addresses.
  const post = host === "instagram.com" && u.pathname.match(/\/(?:reels?|p|tv)\/([\w-]+)/);
  if (post) return `instagram.com ${post[1]}`;
  const tiktok = host.endsWith("tiktok.com") && u.pathname.match(/\/video\/(\d+)/);
  if (tiktok) return `tiktok.com ${tiktok[1]}`;
  const tube = host === "youtu.be" ? u.pathname.slice(1).split("/")[0] : host === "youtube.com" ? u.searchParams.get("v") ?? u.pathname.match(/^\/(?:shorts|embed)\/([\w-]+)/)?.[1] : null;
  if (tube) return `youtube.com ${tube}`;
  const path = u.pathname.replace(/\/(?:amp|print)?\/*$/i, "").replace(/\/+$/, "").toLowerCase();
  const query = Array.from(u.searchParams.entries())
    .filter(([k]) => !TRACKING.test(k))
    .map(([k, v]) => `${k}=${v}`)
    .sort()
    .join("&");
  return path || query ? `${host}${path}${query ? `?${query}` : ""}` : null;
}

/** The saved recipe that came from this same page. */
export function savedFrom<T extends Pick<Recipe, "source_url">>(link: string | null | undefined, saved: T[]): T | null {
  const k = linkKey(link);
  return k ? saved.find((r) => linkKey(r.source_url) === k) ?? null : null;
}

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export const sameTitle = (a: string, b: string) => !!plain(a) && plain(a) === plain(b);

export const PHOTO_BUCKET = "item-photos";
/** Already in Splooshly's own storage. */
export const isOurs = (url: string) => url.includes(`/storage/v1/object/public/${PHOTO_BUCKET}/`);

/** No photo, or one that's still on another site and could disappear. */
export const needsPhoto = (r: Pick<Recipe, "image_url">) => !r.image_url || !isOurs(r.image_url);
