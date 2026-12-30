import { NextResponse } from "next/server";
import { DEFAULT_SHOP } from "@/lib/howIShop";
import { pickForMe } from "@/lib/pickForMe";
import { findProducts, findStores, krogerConfigured } from "@/lib/server/kroger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Result = { stores: boolean; products: boolean; prices: boolean; pictures: boolean; pricesWithoutStore?: boolean; storesWithPrices?: string; storesByLocation?: boolean; clearPicks?: string; noClearPick?: string[] };
/** Plain words, not anyone's list, to see that "Pick for me" finds everyday food in Kroger's real answers. */
const BASICS = ["Milk", "Eggs", "Butter", "Bananas", "Garlic", "Yellow Onion", "Ground Beef", "Boneless Chicken Breast", "Cheddar Cheese", "Greek Yogurt", "Apple Cider Vinegar", "Olive Oil", "White Rice", "Tortillas", "Black Beans", "Toilet Paper", "Paper Towels", "Broccoli"];
let last: { at: number; result: Promise<Result> } | null = null;

async function run(): Promise<Result> {
  // Kroger's own head office, by ZIP and by map, and a plain word: nothing from anyone's kitchen.
  const stores = await findStores("45202");
  const priced = (list: Awaited<ReturnType<typeof findProducts>>) => !!list?.some((p) => p.price !== null);
  const [near, noStore, ...lists] = await Promise.all([findStores({ lat: 39.1, lon: -84.51 }), findProducts("milk"), ...(stores ?? []).map((s) => findProducts("milk", s.id))]);
  const products = lists[0] ?? noStore;
  const basics = await Promise.all(BASICS.map(async (w) => ({ w, found: !!pickForMe(w, (await findProducts(w, stores?.[0]?.id)) ?? [], DEFAULT_SHOP) })));
  return {
    stores: !!stores?.length,
    products: !!products?.length,
    prices: priced(products),
    pictures: !!products?.some((p) => p.image_url),
    pricesWithoutStore: priced(noStore),
    storesWithPrices: `${lists.filter(priced).length} of ${lists.length}`,
    storesByLocation: !!near?.length,
    clearPicks: `${basics.filter((b) => b.found).length} of ${basics.length}`,
    noClearPick: basics.filter((b) => !b.found).map((b) => b.w),
  };
}

/**
 * Says whether Kroger still accepts the app's keys, with a fixed search.
 * Open to anyone, so it answers only yes, no, a count or its own words, and asks Kroger at most once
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
