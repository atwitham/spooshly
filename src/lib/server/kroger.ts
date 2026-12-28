/**
 * Kroger's public API (developer.kroger.com). Needs KROGER_CLIENT_ID and
 * KROGER_CLIENT_SECRET in the deployment; without them every route says
 * "not set up" and the app hides the feature.
 *
 * The API can add to a cart. It can't read the cart or place an order, so
 * checkout always happens in Kroger's own app.
 *
 * Each phone connects once. The Kroger sign-in is kept in an encrypted,
 * http-only cookie on that phone, so it never reaches page scripts or the
 * database.
 */
import crypto from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";

const BASE = process.env.KROGER_API_BASE || "https://api.kroger.com";
export const COOKIE = "kroger_session";
export const STATE_COOKIE = "kroger_state";
const CART_SCOPE = "cart.basic:write";

export const krogerConfigured = () => !!process.env.KROGER_CLIENT_ID && !!process.env.KROGER_CLIENT_SECRET;

const secureCookies = process.env.NODE_ENV === "production";
export const cookieOptions = (maxAge: number) => ({ httpOnly: true, secure: secureCookies, sameSite: "lax" as const, path: "/api/kroger", maxAge });
const SESSION_AGE = 60 * 60 * 24 * 180;

interface Tokens {
  access: string;
  refresh: string | null;
  expires: number;
}

const key = () => crypto.createHash("sha256").update(`splooshly-kroger:${process.env.KROGER_CLIENT_SECRET}`).digest();

export function seal(t: Tokens) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([c.update(JSON.stringify(t), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString("base64url");
}

export function unseal(s: string | undefined): Tokens | null {
  if (!s) return null;
  try {
    const b = Buffer.from(s, "base64url");
    const d = crypto.createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8")) as Tokens;
  } catch {
    return null;
  }
}

export const redirectUri = (req: NextRequest) => process.env.KROGER_REDIRECT_URI || `${req.nextUrl.origin}/api/kroger/callback`;

export function authorizeUrl(req: NextRequest, state: string) {
  const q = new URLSearchParams({ scope: CART_SCOPE, response_type: "code", client_id: process.env.KROGER_CLIENT_ID!, redirect_uri: redirectUri(req), state });
  return `${BASE}/v1/connect/oauth2/authorize?${q}`;
}

async function token(params: Record<string, string>) {
  const res = await fetch(`${BASE}/v1/connect/oauth2/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${Buffer.from(`${process.env.KROGER_CLIENT_ID}:${process.env.KROGER_CLIENT_SECRET}`).toString("base64")}`,
    },
    body: new URLSearchParams(params),
    cache: "no-store",
  });
  if (!res.ok) return null;
  const j = (await res.json()) as { access_token?: string; refresh_token?: string; expires_in?: number };
  if (!j.access_token) return null;
  return { access: j.access_token, refresh: j.refresh_token ?? null, expires: Date.now() + (j.expires_in ?? 1800) * 1000 };
}

export const exchangeCode = (req: NextRequest, code: string) => token({ grant_type: "authorization_code", code, redirect_uri: redirectUri(req) });

/** The signed-in shopper's token, renewed when needed. Kroger's refresh tokens work once, so the new one must be saved. */
export async function userTokens(req: NextRequest, force = false): Promise<{ tokens: Tokens; renewed: boolean } | null> {
  const t = unseal(req.cookies.get(COOKIE)?.value);
  if (!t) return null;
  if (!force && t.expires > Date.now() + 60_000) return { tokens: t, renewed: false };
  if (!t.refresh) return null;
  const next = await token({ grant_type: "refresh_token", refresh_token: t.refresh });
  return next ? { tokens: { ...next, refresh: next.refresh ?? t.refresh }, renewed: true } : null;
}

export function saveSession(res: NextResponse, t: Tokens) {
  res.cookies.set(COOKIE, seal(t), cookieOptions(SESSION_AGE));
}

let appToken: Tokens | null = null;
/** Product and store lookups don't need the shopper to be signed in. */
export async function krogerGet<T>(path: string, params: Record<string, string>): Promise<T | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!appToken || appToken.expires < Date.now() + 60_000 || attempt > 0) appToken = await token({ grant_type: "client_credentials", scope: "product.compact" });
    if (!appToken) return null;
    const res = await fetch(`${BASE}${path}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${appToken.access}`, Accept: "application/json" }, cache: "no-store" });
    if (res.status === 401) continue;
    return res.ok ? ((await res.json()) as T) : null;
  }
  return null;
}

export async function addToCart(access: string, items: { upc: string; quantity: number; modality: "PICKUP" | "DELIVERY" }[]) {
  const res = await fetch(`${BASE}/v1/cart/add`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ items }),
    cache: "no-store",
  });
  return res.status;
}

interface KProduct {
  upc?: string;
  description?: string;
  images?: { perspective?: string; sizes?: { size?: string; url?: string }[] }[];
  items?: { size?: string; price?: { regular?: number; promo?: number } }[];
}

/** Products for a search, in the shape the app shows. Null when Kroger doesn't answer. */
export async function findProducts(term: string, location = "") {
  const params: Record<string, string> = { "filter.term": term, "filter.limit": "12" };
  if (/^[A-Za-z0-9]{8}$/.test(location)) params["filter.locationId"] = location;
  const data = await krogerGet<{ data?: KProduct[] }>("/v1/products", params);
  if (!data) return null;
  return (data.data ?? [])
    .filter((p) => p.upc && p.description)
    .map((p) => {
      const img = p.images?.find((i) => i.perspective === "front") ?? p.images?.[0];
      const url = (img?.sizes?.find((s) => s.size === "small") ?? img?.sizes?.[0])?.url ?? null;
      // Kroger sends prices only when the search names a store, and 0 for "no sale".
      const { regular = 0, promo = 0 } = p.items?.[0]?.price ?? {};
      const sale = promo > 0 && (!regular || promo < regular);
      return {
        upc: p.upc!,
        description: p.description!,
        size: p.items?.[0]?.size ?? null,
        image_url: url?.startsWith("https://") ? url : null,
        price: (sale ? promo : regular) || null,
        was: sale && regular ? regular : null,
      };
    });
}

interface KLocation {
  locationId?: string;
  name?: string;
  departments?: { name?: string }[];
  address?: { addressLine1?: string; city?: string };
  geolocation?: { latitude?: number; longitude?: number };
  chain?: string;
}

/** Kroger stores near a ZIP code or a point, nearest first for a point. Null when Kroger doesn't answer. */
export async function findStores(from: string | { lat: number; lon: number }) {
  const near = typeof from === "string" ? null : from;
  const start: Record<string, string> = near ? { "filter.latLong.near": `${near.lat},${near.lon}`, "filter.radiusInMiles": "25" } : { "filter.zipCode.near": from as string };
  const data = await krogerGet<{ data?: KLocation[] }>("/v1/locations", { ...start, "filter.limit": "24" });
  if (!data) return null;
  // Close enough to put nearby stores in order.
  const far = (l: KLocation) =>
    near && l.geolocation?.latitude !== undefined && l.geolocation.longitude !== undefined
      ? Math.hypot(l.geolocation.latitude - near.lat, (l.geolocation.longitude - near.lon) * Math.cos((near.lat * Math.PI) / 180))
      : Infinity;
  const stores = (data.data ?? [])
    // Kroger's list includes warehouses and Shell fuel stations. Warehouses have no departments, and neither has grocery prices.
    .filter((l) => l.locationId && l.departments?.length && !/^shell/i.test(l.chain ?? ""));
  if (near) stores.sort((a, b) => (far(a) === far(b) ? 0 : far(a) - far(b)));
  return stores
    .slice(0, 8)
    .map((l) => ({ id: l.locationId!, name: l.name ?? "Kroger", address: [l.address?.addressLine1, l.address?.city].filter(Boolean).join(", ") }));
}
