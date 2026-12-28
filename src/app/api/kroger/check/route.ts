import { NextResponse } from "next/server";
import { findProducts, findStores, krogerConfigured } from "@/lib/server/kroger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Result = { stores: boolean; products: boolean; prices: boolean; pictures: boolean };
let last: { at: number; result: Promise<Result> } | null = null;

async function run(): Promise<Result> {
  // Kroger's own head office ZIP and a plain word: nothing from anyone's kitchen.
  const stores = await findStores("45202");
  const products = await findProducts("milk", stores?.[0]?.id ?? "");
  return {
    stores: !!stores?.length,
    products: !!products?.length,
    prices: !!products?.some((p) => p.price !== null),
    pictures: !!products?.some((p) => p.image_url),
  };
}

/**
 * Says whether Kroger still accepts the app's keys, with a fixed search.
 * Open to anyone, so it answers only yes or no and asks Kroger at most once
 * every 10 minutes per server.
 */
export async function GET() {
  if (!krogerConfigured()) return NextResponse.json({ configured: false });
  if (!last || Date.now() - last.at > 10 * 60_000) last = { at: Date.now(), result: run() };
  try {
    return NextResponse.json({ configured: true, ...(await last.result) });
  } catch {
    last = null;
    return NextResponse.json({ configured: true, stores: false, products: false, prices: false, pictures: false });
  }
}
