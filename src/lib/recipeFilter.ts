/** Search, filters and sorting for the recipe lists. Pure. */
import { coreTokens, titleCase } from "./match";
import { tokens } from "./normalize";
import type { Recipe, RecipeMatch } from "./recipes";
import { isStaple } from "./staple";

export type RecipeSort = "newest" | "az" | "rating" | "quickest" | "fewest";
export const SORTS: { value: RecipeSort; label: string; short: string }[] = [
  { value: "newest", label: "Newest first", short: "Newest" },
  { value: "az", label: "A to Z", short: "A to Z" },
  { value: "quickest", label: "Quickest first", short: "Quickest" },
  { value: "fewest", label: "Fewest things to buy", short: "Least to buy" },
  { value: "rating", label: "Highest rated", short: "Top rated" },
];
export const TIMES = [15, 30, 45, 60];

export interface RecipeFilter {
  q: string;
  /** Every one of these has to be in the recipe. */
  ingredients: string[];
  /** Any one of these tags is enough. */
  tags: string[];
  maxMinutes: number | null;
  sort: RecipeSort;
}
export const NO_FILTER: RecipeFilter = { q: "", ingredients: [], tags: [], maxMinutes: null, sort: "newest" };
export const isFiltering = (f: RecipeFilter) => !!f.q.trim() || f.ingredients.length > 0 || f.tags.length > 0 || f.maxMinutes !== null;

/** "chicken" finds chicken thighs; "chicken thighs" doesn't find chicken broth. */
export function hasIngredient(r: Recipe, wanted: string): boolean {
  const w = coreTokens(wanted);
  return w.length > 0 && r.ingredients.some((i) => w.every((x) => coreTokens(i.name).includes(x)));
}

export function applyFilter(list: RecipeMatch[], f: RecipeFilter): RecipeMatch[] {
  const words = tokens(f.q);
  const tags = f.tags.map((t) => t.toLowerCase());
  return list.filter(({ recipe: r }) => {
    if (f.maxMinutes !== null && !(r.total_minutes && r.total_minutes <= f.maxMinutes)) return false;
    if (tags.length && !(r.tags ?? []).some((t) => tags.includes(t.toLowerCase()))) return false;
    if (!f.ingredients.every((i) => hasIngredient(r, i))) return false;
    if (!words.length) return true;
    const hay = tokens(`${r.title} ${(r.tags ?? []).join(" ")} ${r.ingredients.map((i) => i.name).join(" ")}`);
    return words.every((w) => hay.some((h) => h.startsWith(w)));
  });
}

const title = (m: RecipeMatch) => m.recipe.title.replace(/^[^a-z0-9]+/i, "");
const stars = (r: Recipe) => (isStaple(r) ? 6 : r.rating ?? 0);
/** Pinned recipes stay on top, whatever the order. */
export function sortRecipes(list: RecipeMatch[], sort: RecipeSort): RecipeMatch[] {
  const az = (a: RecipeMatch, b: RecipeMatch) => title(a).localeCompare(title(b), undefined, { sensitivity: "base", numeric: true });
  const by: Record<RecipeSort, (a: RecipeMatch, b: RecipeMatch) => number> = {
    newest: (a, b) => (a.recipe.created_at < b.recipe.created_at ? 1 : a.recipe.created_at > b.recipe.created_at ? -1 : 0),
    az,
    rating: (a, b) => stars(b.recipe) - stars(a.recipe) || az(a, b),
    quickest: (a, b) => (a.recipe.total_minutes || 1e9) - (b.recipe.total_minutes || 1e9) || az(a, b),
    fewest: (a, b) => (a.items.length ? a.need.length : 1e9) - (b.items.length ? b.need.length : 1e9) || az(a, b),
  };
  return [...list].sort((a, b) => Number(!!b.recipe.pinned) - Number(!!a.recipe.pinned) || by[sort](a, b));
}

/** Ingredients to offer as filters, most used first. */
export function commonIngredients(recipes: Recipe[], skip: string[] = []): string[] {
  const seen = new Map<string, { name: string; n: number }>();
  const no = new Set(skip.map((s) => coreTokens(s).join(" ")));
  for (const r of recipes) {
    const mine = new Set<string>();
    for (const i of r.ingredients) {
      const core = coreTokens(i.name);
      const key = core.join(" ");
      if (!core.length || core.length > 3 || no.has(key) || mine.has(key)) continue;
      mine.add(key);
      const had = seen.get(key);
      if (had) had.n++;
      else seen.set(key, { name: titleCase(key), n: 1 });
    }
  }
  return Array.from(seen.values())
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))
    .map((x) => x.name);
}

/** Every tag in use, most used first. */
export function allTags(recipes: Recipe[]): string[] {
  const n = new Map<string, { tag: string; n: number }>();
  for (const r of recipes) for (const t of r.tags ?? []) n.set(t.toLowerCase(), { tag: n.get(t.toLowerCase())?.tag ?? t, n: (n.get(t.toLowerCase())?.n ?? 0) + 1 });
  return Array.from(n.values())
    .sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag))
    .map((x) => x.tag);
}

export const SUGGESTED_TAGS = ["Breakfast", "Lunch", "Dinner", "Dessert", "Snack", "Side dish", "Soup", "Salad", "Quick", "Slow cooker", "Grill", "Vegetarian", "Kid friendly", "Make ahead"];
