import { NextRequest, NextResponse } from "next/server";
import { memberFromRequest } from "@/lib/server/auth";
import { findStores, krogerConfigured } from "@/lib/server/kroger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** A POST, so where someone is stays out of web addresses and the logs that keep them. Nothing is saved. */
export async function POST(req: NextRequest) {
  if (!krogerConfigured()) return NextResponse.json({ error: "Kroger isn’t set up yet." }, { status: 501 });
  if (!(await memberFromRequest(req))) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { zip?: unknown; near?: { lat?: unknown; lon?: unknown } } | null;
  const lat = body?.near?.lat;
  const lon = body?.near?.lon;
  const near = typeof lat === "number" && typeof lon === "number" && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
  const zip = typeof body?.zip === "string" && /^\d{5}$/.test(body.zip) ? body.zip : null;
  const from = near ?? zip;
  if (!from) return NextResponse.json({ error: "Enter a 5-digit ZIP code." }, { status: 400 });
  const locations = await findStores(from);
  if (!locations) return NextResponse.json({ error: "Kroger didn’t answer. Try again in a moment." }, { status: 502 });
  return NextResponse.json({ locations });
}
