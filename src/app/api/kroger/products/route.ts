import { NextRequest, NextResponse } from "next/server";
import { memberFromRequest } from "@/lib/server/auth";
import { krogerConfigured, krogerGet } from "@/lib/server/kroger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface KProduct {
  upc?: string;
  description?: string;
  brand?: string;
  images?: { perspective?: string; featured?: boolean; sizes?: { size?: string; url?: string }[] }[];
  items?: { size?: string; price?: { regular?: number; promo?: number } }[];
}

export async function GET(req: NextRequest) {
  if (!krogerConfigured()) return NextResponse.json({ error: "Kroger isn’t set up yet." }, { status: 501 });
  if (!(await memberFromRequest(req))) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  // Kroger wants 3+ characters and at most 8 words.
  const term = (req.nextUrl.searchParams.get("term") ?? "").replace(/[^\p{L}\p{N} '-]/gu, " ").trim().split(/\s+/).slice(0, 8).join(" ");
  const location = req.nextUrl.searchParams.get("location") ?? "";
  if (term.length < 3) return NextResponse.json({ products: [] });
  const params: Record<string, string> = { "filter.term": term, "filter.limit": "12" };
  if (/^[A-Za-z0-9]{8}$/.test(location)) params["filter.locationId"] = location;
  const data = await krogerGet<{ data?: KProduct[] }>("/v1/products", params);
  if (!data) return NextResponse.json({ error: "Kroger didn’t answer. Try again in a moment." }, { status: 502 });
  const products = (data.data ?? [])
    .filter((p) => p.upc && p.description)
    .map((p) => {
      const img = p.images?.find((i) => i.perspective === "front") ?? p.images?.[0];
      const url = (img?.sizes?.find((s) => s.size === "small") ?? img?.sizes?.[0])?.url ?? null;
      const price = p.items?.[0]?.price;
      return {
        upc: p.upc!,
        description: p.description!,
        size: p.items?.[0]?.size ?? null,
        image_url: url?.startsWith("https://") ? url : null,
        price: (price?.promo && price.promo > 0 ? price.promo : price?.regular) ?? null,
      };
    });
  return NextResponse.json({ products });
}
