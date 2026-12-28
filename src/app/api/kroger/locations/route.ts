import { NextRequest, NextResponse } from "next/server";
import { memberFromRequest } from "@/lib/server/auth";
import { findStores, krogerConfigured } from "@/lib/server/kroger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!krogerConfigured()) return NextResponse.json({ error: "Kroger isn’t set up yet." }, { status: 501 });
  if (!(await memberFromRequest(req))) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  const zip = req.nextUrl.searchParams.get("zip") ?? "";
  if (!/^\d{5}$/.test(zip)) return NextResponse.json({ error: "Enter a 5-digit ZIP code." }, { status: 400 });
  const locations = await findStores(zip);
  if (!locations) return NextResponse.json({ error: "Kroger didn’t answer. Try again in a moment." }, { status: 502 });
  return NextResponse.json({ locations });
}
