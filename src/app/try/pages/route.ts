import { NextResponse } from "next/server";
import { fetchPage } from "@/lib/server/fetchPage";
import { recipeFromHtml } from "@/lib/recipeImport";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const URLS = ["https://www.budgetbytes.com/dragon-noodles/", "https://www.recipetineats.com/chicken-stir-fry/", "https://cookieandkate.com/best-lentil-soup-recipe/", "https://www.allrecipes.com/recipe/23600/worlds-best-lasagna/", "https://www.seriouseats.com/the-best-slow-cooked-bolognese-sauce-recipe", "https://www.loveandlemons.com/pesto-recipe/", "https://sallysbakingaddiction.com/chewy-chocolate-chip-cookies/", "https://www.simplyrecipes.com/recipes/homemade_pizza/", "https://www.bonappetit.com/recipe/bas-best-chocolate-chip-cookies", "https://www.skinnytaste.com/turkey-chili-taco-soup/", "https://www.foodnetwork.com/recipes/alton-brown/baked-macaroni-and-cheese-recipe-1939524", "https://minimalistbaker.com/easy-1-pot-red-lentil-soup/"];
export async function GET() {
  const out = await Promise.all(URLS.map(async (u) => {
    const t = Date.now();
    try { const p = await fetchPage(u); const r = recipeFromHtml(p.html, p.url); return `${u} -> ${r ? `${r.title}: ${r.ingredients.length} ingredients, ${r.steps.length} steps` : "NO RECIPE"} (${Date.now() - t} ms, ${p.html.length})`; }
    catch (e) { return `${u} -> ${(e as { code?: string }).code ?? "ERR"} ${(e as Error).message}`; }
  }));
  return new NextResponse(out.join("\n"), { headers: { "content-type": "text/plain" } });
}
