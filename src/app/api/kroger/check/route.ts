import { NextResponse } from "next/server";
import { findProducts, findStores, krogerConfigured } from "@/lib/server/kroger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Result = { stores: boolean; products: boolean; prices: boolean; pictures: boolean; pricesWithoutStore?: boolean; storesWithPrices?: string; withoutPrices?: string[] };
let last: { at: number; result: Promise<Result> } | null = null;

async function run(): Promise<Result> {
  // Kroger's own head office ZIP and a plain word: nothing from anyone's kitchen.
  const stores = await findStores("45202");
  const priced = (list: Awaited<ReturnType<typeof findProducts>>) => !!list?.some((p) => p.price !== null);
  const [noStore, ...lists] = await Promise.all([findProducts("milk"), ...(stores ?? []).map((s) => findProducts("milk", s.id))]);
  const products = lists[0] ?? noStore;
  return {
    stores: !!stores?.length,
    products: !!products?.length,
    prices: priced(products),
    pictures: !!products?.some((p) => p.image_url),
    pricesWithoutStore: priced(noStore),
    storesWithPrices: `${lists.filter(priced).length} of ${lists.length}`,
    withoutPrices: (stores ?? []).filter((_, i) => !priced(lists[i])).map((s) => `${s.name} (${s.chain}, ${s.departments} departments)`),
  };
}

/**
 * Says whether Kroger still accepts the app's keys, with a fixed search.
 * Open to anyone, so it answers only yes, no, a count and names of public places, and asks Kroger at most once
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
