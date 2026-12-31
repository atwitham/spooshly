/* TEST VERSION ONLY, never merged: no real database. Made-up data in this tab's memory. */
type Row = Record<string, any>;
const T = "2026-12-01T00:00:00Z";
const user = { id: "u1", email: "test@example.com" };
const db: Record<string, Row[]> = {
  household_members: [{ user_id: "u1", household_id: "h1", display_name: "Test" }],
  products: [], inventory_items: [], usage_log: [], shopping_list: [], household_settings: [], cookbooks: [], cookbook_recipes: [], name_matches: [], meal_plan: [], planned_meals: [],
  recipes: [{ id: "r1", household_id: "h1", title: "Made Up Waffles", source_url: "https://www.facebook.com/share/r/waffle1", image_url: null, servings: "4", total_minutes: 20, ingredients: [], steps: ["Mix."], notes: null, tags: [], pinned: false, rating: null, created_at: T, updated_at: T }],
};
const store = typeof window === "undefined" ? null : window.sessionStorage;
const session = () => (store?.getItem("test-in") ? { user, access_token: "test" } : null);
const listeners: ((e: string, s: any) => void)[] = [];
function query(table: string) {
  let rows = (db[table] ??= []);
  let made: Row[] | null = null;
  const q: any = {
    select: () => q, order: () => q, limit: () => q, in: () => q, is: () => q, neq: () => q, gte: () => q, lte: () => q,
    range: (a: number, b: number) => ((rows = rows.slice(a, b + 1)), q),
    eq: (k: string, v: any) => ((rows = rows.filter((r) => r[k] === v)), q),
    insert: (v: Row | Row[]) => {
      made = (Array.isArray(v) ? v : [v]).map((r) => ({ id: "n" + Math.random().toString(36).slice(2, 8), created_at: T, updated_at: T, ...r }));
      db[table].push(...made);
      return q;
    },
    upsert: (v: Row) => q.insert(v), update: (v: Row) => (setTimeout(() => rows.forEach((r) => Object.assign(r, v))), q), delete: () => q,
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
