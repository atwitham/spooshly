import { NextRequest, NextResponse } from "next/server";
import { STATE_COOKIE, cookieOptions, exchangeCode, krogerConfigured, saveSession } from "@/lib/server/kroger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Kroger sends the shopper back here after they sign in. */
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const expected = req.cookies.get(STATE_COOKIE)?.value;
  const back = (q: string) => NextResponse.redirect(new URL(expected?.endsWith(".settings") ? `/settings${q}#stores` : `/list/kroger${q}`, req.nextUrl.origin));
  let res: NextResponse;
  if (!krogerConfigured()) res = back("?problem=setup");
  else if (!code || !state || !expected || state !== expected) res = back("?problem=signin");
  else {
    const tokens = await exchangeCode(req, code);
    res = back(tokens ? "?connected=1" : "?problem=signin");
    if (tokens) saveSession(res, tokens);
  }
  res.cookies.set(STATE_COOKIE, "", cookieOptions(0));
  return res;
}
