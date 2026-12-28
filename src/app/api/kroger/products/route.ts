import { NextRequest, NextResponse } from "next/server";
import { memberFromRequest } from "@/lib/server/auth";
import { findProducts, krogerConfigured } from "@/lib/server/kroger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!krogerConfigured()) return NextResponse.json({ error: "Kroger isn’t set up yet." }, { status: 501 });
  if (!(await memberFromRequest(req))) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  // Kroger wants 3+ characters and at most 8 words.
  const term = (req.nextUrl.searchParams.get("term") ?? "").replace(/[^\p{L}\p{N} '-]/gu, " ").trim().split(/\s+/).slice(0, 8).join(" ");
  if (term.length < 3) return NextResponse.json({ products: [] });
  const products = await findProducts(term, req.nextUrl.searchParams.get("location") ?? "");
  if (!products) return NextResponse.json({ error: "Kroger didn’t answer. Try again in a moment." }, { status: 502 });
  return NextResponse.json({ products });
}
