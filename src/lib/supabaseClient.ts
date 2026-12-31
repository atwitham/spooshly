/* TEST VERSION ONLY, never merged: no real database. Made-up data in this tab's memory. */
type Row = Record<string, any>;
const T = "2026-12-01T00:00:00Z";
const user = { id: "u1", email: "test@example.com" };
const db: Record<string, Row[]> = {
  household_members: [{ user_id: "u1", household_id: "h1", display_name: "Test" }],
  products: [], inventory_items: [], usage_log: [], shopping_list: [], household_settings: [], cookbooks: [], cookbook_recipes: [], name_matches: [], meal_plan: [], planned_meals: [],
  recipes: [{ id: "ribs", household_id: "h1", title: "Made Up Ribs (saved before the fix)", source_url: "https://www.instagram.com/reel/ribs1", image_url: null, servings: "4", total_minutes: 180, ingredients: [{ text: "1 rack ribs (you can use baby back!) Got mine from @made_up_butcher", qty: 1, unit: null, name: "rack ribs Got mine from @made_up_butcher", optional: false, group: null }, { text: "1 tbsp of each: sea salt, garlic powder, chili powder, cumin, paprika, onion powder, pepper", qty: 1, unit: "tbsp", name: "each: sea salt", optional: false, group: null }, { text: "½ cup brown sugar", qty: 0.5, unit: "cup", name: "brown sugar", optional: false, group: null }], steps: ["Heat the oven to 275°F.", "Coat the ribs on both sides with the seasoning and sugar."], notes: null, tags: [], pinned: false, rating: null, created_at: T, updated_at: T }, { id: "r1", household_id: "h1", title: "Made Up Waffles", source_url: "https://www.facebook.com/share/r/waffle1", image_url: null, servings: "4", total_minutes: 20, ingredients: [], steps: ["Mix."], notes: null, tags: [], pinned: false, rating: null, created_at: T, updated_at: T }, {"id": "r2", "household_id": "h1", "title": "Buttermilk Chicken Tenders (saved before the fix)", "source_url": "https://www.facebook.com/share/r/tenders", "image_url": null, "servings": "4", "total_minutes": 45, "ingredients": [{"text": "1 1/2 lbs chicken tenderloins 1 1/2 cup full-fat buttermilk 2 tbsp pickle juice 1–2 tbsp hot sauce 1 tbsp garlic powder 1 tsp onion powder 1 tsp smoked paprika Salt to taste 1/2 tsp cayenne pepper", "name": "1 1/2 lbs chicken tenderloins 1 1/2 cup ", "qty": 1.5, "unit": null, "optional": true, "group": "For the buttermilk chicken marinade"}, {"text": "2 cups all-purpose flour 1/2 cup cornstarch 1 tbsp baking powder 1 tbsp garlic powder 2 tsp onion powder 1 tbsp smoked paprika 1 tsp freshly ground black pepper Salt to taste 1 tsp cayenne pepper For the buttermilk sauce:", "name": "2 cups all-purpose flour 1/2 cup cornsta", "qty": 1.5, "unit": null, "optional": true, "group": "For the seasoned coating"}, {"text": "1/2 cup mayonnaise 1/4 cup full fat buttermilk 2 tbsp sour cream 1 tsp Dijon mustard 1 tsp honey 1 tsp lemon juice 2 tsp garlic powder 1/2 tsp onion powder 1 tsp Worcestershire sauce 1 tbsp finely chopped fresh dill 1 tbsp finely chopped chives Salt and freshly cracked black pepper to taste", "name": "1/2 cup mayonnaise 1/4 cup full fat butt", "qty": 1.5, "unit": null, "optional": true, "group": "For the seasoned coating"}], "steps": ["Marinate the chicken in the buttermilk, pickle juice, hot sauce and spices.", "Mix the coating, dip each piece and fry until golden."], "notes": null, "tags": [], "pinned": false, "rating": null, "created_at": "2026-12-31T00:00:00Z", "updated_at": "2026-12-31T00:00:00Z"}],
};
const store = typeof window === "undefined" ? null : window.sessionStorage;
// The database step: "no-credit" plays a database where it hasn't been run.
const noCredit = !!store?.getItem("no-credit");
if (!noCredit) db.recipes.forEach((r) => (r.credit = null));
const session = () => (store?.getItem("test-in") ? { user, access_token: "test" } : null);
const listeners: ((e: string, s: any) => void)[] = [];
function query(table: string) {
  let rows = (db[table] ??= []);
  let made: Row[] | null = null;
  const q: any = {
    select: () => q, order: () => q, limit: () => q, in: () => q, is: () => q, neq: () => q, gte: () => q, lte: () => q,
    range: (a: number, b: number) => ((rows = rows.slice(a, b + 1)), q),
    eq: (k: string, v: any) => ((rows = rows.filter((r) => r[k] === v)), q.change && rows.forEach((r) => Object.assign(r, q.change)), q),
    insert: (v: Row | Row[]) => {
      if (noCredit && table === "recipes" && "credit" in v) throw new Error("credit was sent to a database without it");
      made = (Array.isArray(v) ? v : [v]).map((r) => ({ id: "n" + Math.random().toString(36).slice(2, 8), created_at: T, updated_at: T, ...r }));
      db[table].push(...made);
      return q;
    },
    upsert: (v: Row) => q.insert(v), update: (v: Row) => ((q.change = v), q), delete: () => q,
    single: async () => ({ data: (made ?? rows)[0] ?? null, error: null }),
    maybeSingle: async () => ({ data: (made ?? rows)[0] ?? null, error: null }),
    then: (ok: any, bad: any) => Promise.resolve({ data: made ?? rows, error: null }).then(ok, bad),
  };
  return q;
}
export const supabase: any = {
  auth: {
    getSession: async () => ({ data: { session: session() } }),
    onAuthStateChange: (f: any) => (listeners.push(f), { data: { subscription: { unsubscribe() {} } } }),
    updateUser: async () => ({ data: {}, error: null }), signOut: async () => (store?.removeItem("test-in"), listeners.forEach((f) => f("SIGNED_OUT", null)), { error: null }),
  },
  from: query, rpc: async () => ({ data: null, error: null }), channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {},
  storage: { from: () => ({ upload: async () => ({ error: null }), getPublicUrl: (p: string) => ({ data: { publicUrl: "/storage/v1/object/public/item-photos/" + p } }) }) },
};
// Stands in for typing a password: signs in by itself 4 seconds after the sign-in page opens.
if (store) setInterval(() => {
  if (location.pathname === "/login" && !session() && !(window as any).__t) (window as any).__t = setTimeout(() => (store.setItem("test-in", "1"), listeners.forEach((f) => f("SIGNED_IN", session()))), 4000);
}, 300);
