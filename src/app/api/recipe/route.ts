import { NextRequest, NextResponse } from "next/server";
import { memberFromRequest } from "@/lib/server/auth";
import { PageError, fetchPage } from "@/lib/server/fetchPage";
import { captionFrom, pageImages, recipeFromHtml } from "@/lib/recipeImport";
import { isFacebook } from "@/lib/sharedRecipe";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Reads a recipe from a web link. Free: no AI, just the page's own recipe data. */
export async function POST(req: NextRequest) {
  if (!(await memberFromRequest(req))) return NextResponse.json({ error: "Sign in again to import recipes." }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { url?: unknown } | null;
  const url = typeof body?.url === "string" ? body.url.trim().slice(0, 2000) : "";
  if (!url) return NextResponse.json({ error: "Paste a link first." }, { status: 400 });
  // Facebook asks apps not to collect its pages without permission. The app asks for the caption instead.
  if (isFacebook(url)) return NextResponse.json({ error: "Facebook shares the link but not the words. Add the caption instead.", code: "blocked" }, { status: 422 });
  try {
    const page = await fetchPage(url);
    const recipe = recipeFromHtml(page.html, page.url);
    if (!recipe)
      return NextResponse.json({ error: "I couldn’t find a recipe on that page.", code: "no_recipe", url: page.url, images: pageImages(page.html, page.url), caption: captionFrom(page.html) }, { status: 422 });
    return NextResponse.json({ recipe: { ...recipe, images: pageImages(page.html, page.url, recipe.image_url) } });
  } catch (e) {
    if (e instanceof PageError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.code === "bad_url" ? 400 : 422 });
    return NextResponse.json({ error: "Something went wrong reading that page. Try again, or paste the text." }, { status: 500 });
  }
}
