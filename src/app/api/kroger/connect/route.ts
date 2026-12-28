import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { STATE_COOKIE, authorizeUrl, cookieOptions, krogerConfigured } from "@/lib/server/kroger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Sends the shopper to Kroger's own sign-in page. */
export async function GET(req: NextRequest) {
  if (!krogerConfigured()) return NextResponse.redirect(new URL("/list/kroger?problem=setup", req.nextUrl.origin));
  const state = crypto.randomBytes(24).toString("base64url");
  const res = NextResponse.redirect(authorizeUrl(req, state));
  res.cookies.set(STATE_COOKIE, state, cookieOptions(600));
  return res;
}
