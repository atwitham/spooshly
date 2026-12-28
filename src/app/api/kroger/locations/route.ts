import { NextRequest, NextResponse } from "next/server";
import { memberFromRequest } from "@/lib/server/auth";
import { krogerConfigured, krogerGet } from "@/lib/server/kroger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface KLocation {
  locationId?: string;
  name?: string;
  address?: { addressLine1?: string; city?: string };
}

export async function GET(req: NextRequest) {
  if (!krogerConfigured()) return NextResponse.json({ error: "Kroger isn’t set up yet." }, { status: 501 });
  if (!(await memberFromRequest(req))) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  const zip = req.nextUrl.searchParams.get("zip") ?? "";
  if (!/^\d{5}$/.test(zip)) return NextResponse.json({ error: "Enter a 5-digit ZIP code." }, { status: 400 });
  const data = await krogerGet<{ data?: KLocation[] }>("/v1/locations", { "filter.zipCode.near": zip, "filter.limit": "8" });
  if (!data) return NextResponse.json({ error: "Kroger didn’t answer. Try again in a moment." }, { status: 502 });
  return NextResponse.json({
    locations: (data.data ?? [])
      .filter((l) => l.locationId)
      .map((l) => ({ id: l.locationId!, name: l.name ?? "Kroger", address: [l.address?.addressLine1, l.address?.city].filter(Boolean).join(", ") })),
  });
}
