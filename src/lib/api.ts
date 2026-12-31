/* TEST VERSION ONLY, never merged: canned answers, no server. */
export async function api<T>(path: string, init: { method?: string; body?: any } = {}): Promise<{ ok: true; data: T } | { ok: false; error: string; code?: string; images?: string[]; caption?: string | null }> {
  await new Promise((r) => setTimeout(r, 400));
  (window as any).__asked = [...((window as any).__asked ?? []), init.body?.url ?? path];
  if (String(init.body?.url).includes("example.com/lemon-soup"))
    return { ok: true, data: { recipe: { title: "Test Lemon Soup (from the site)", source_url: init.body.url, image_url: null, images: [], servings: "4", total_minutes: 30, tags: [], ingredients: [{ text: "2 lemons", name: "lemons", qty: 2, unit: null, note: null, group: null }], steps: ["Simmer."] } } as unknown as T };
  const u = String(init.body?.url);
  if (u.includes("instagram.com/reel/good"))
    return { ok: true, data: { recipe: { title: "Test Insta Tacos", source_url: u, image_url: null, images: [], servings: null, total_minutes: null, tags: [], ingredients: [{ text: "8 tortillas", name: "tortillas", qty: 8, unit: null, note: null, group: null }], steps: ["Fill and fold."] } } as unknown as T };
  if (u.includes("blocked.example")) return { ok: false, error: "That site doesn’t let other apps read its pages.", code: "blocked" };
  if (u.includes("gone.example")) return { ok: false, error: "That page doesn’t exist any more. Check the link.", code: "not_found" };
  return { ok: false, error: "I couldn’t find a recipe on that page.", code: "no_recipe", images: [], caption: null };
}
