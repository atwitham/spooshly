/**
 * What's on hand for a recipe, and which recipes to suggest. Pure.
 */
import { daysUntil } from "./dates";
import { type Ingredient, allIngredients, ingredientBase, looksRunTogether, splitIngredients } from "./ingredients";
import { scaleIngredients } from "./measures";
import { fullName, shopItem } from "./shopName";
import { coreTokens, matchProduct, type NameMatch } from "./match";
import { type Package, type Product, type ShoppingListItem, hasRealExpiry } from "./types";
import { fmtNum, formatQty, toBase, unitKind } from "./units";

export interface Recipe {
  id: string;
  household_id: string;
  title: string;
  source_url: string | null;
  image_url: string | null;
  servings: string | null;
  total_minutes: number | null;
  ingredients: Ingredient[];
  steps: string[];
  notes: string | null;
  /** These three arrive with the Dec 28 database step. */
  pinned?: boolean;
  rating?: number | null;
  tags?: string[];
  /** Who made it. Arrives with the Dec 31 database step. */
  credit?: string | null;
  added_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface PlannedMeal {
  id: string;
  household_id: string;
  recipe_id: string;
  /** YYYY-MM-DD */
  planned_for: string;
  /** How many times the recipe: 6 servings of a recipe for 4 is 1.5. */
  times: number;
  cooked_at: string | null;
  added_by: string | null;
  created_at: string;
}

export interface Cookbook {
  id: string;
  household_id: string;
  name: string;
  color: string;
  /** Arrives with the Dec 28 database step; a book when not chosen. */
  icon?: string | null;
  created_at: string;
}

export interface CookbookEntry {
  cookbook_id: string;
  recipe_id: string;
  household_id: string;
}

/** The photo for a cookbook's cover: a pinned recipe's first, then the best rated, then the newest. */
export function bookCover(bookId: string, entries: CookbookEntry[], recipes: Recipe[]): Recipe | null {
  const inside = new Set(entries.filter((e) => e.cookbook_id === bookId).map((e) => e.recipe_id));
  const rank = (a: Recipe, b: Recipe) => Number(!!b.pinned) - Number(!!a.pinned) || (b.rating ?? 0) - (a.rating ?? 0) || b.created_at.localeCompare(a.created_at);
  return recipes.filter((r) => inside.has(r.id) && r.image_url).sort(rank)[0] ?? null;
}

/** Assumed to be in every kitchen until someone edits the list. */
export const DEFAULT_STAPLES = ["salt", "water", "black pepper"];

export type Have = "have" | "low" | "missing" | "staple" | "optional";
export interface IngredientStatus {
  ingredient: Ingredient;
  status: Have;
  product: Product | null;
  /** The person picked this match. */
  confirmed: boolean;
  /** Plain-language reason, e.g. "8 oz on hand". */
  detail: string | null;
  /** Matched food expires within a week. */
  useSoon: boolean;
  onList: boolean;
  /** When there's some but not enough: the part still to buy, in the recipe's unit. */
  shortBy?: number;
}

export interface KitchenView {
  products: Product[];
  packages: Package[];
  list: Pick<ShoppingListItem, "product_id" | "item_name" | "checked">[];
  matches: Pick<NameMatch, "source" | "raw_key" | "product_id">[];
  staples: string[];
  now?: Date;
}

export const USE_SOON_DAYS = 7;
const COUNTED = new Set(["head", "can", "jar", "bunch"]);

function isStaple(name: string, staples: string[]) {
  const a = coreTokens(name);
  return staples.some((s) => {
    const b = coreTokens(s);
    return b.length > 0 && b.length === a.length && b.every((w) => a.includes(w));
  });
}

const sameFood = (a: string, b: string) => {
  const x = coreTokens(a);
  const y = coreTokens(b);
  return x.length > 0 && x.length === y.length && x.every((w) => y.includes(w));
};

export function ingredientStatus(ing: Ingredient, v: KitchenView): IngredientStatus {
  const now = v.now ?? new Date();
  const usable = (p: Package) => !hasRealExpiry(p.category) || (daysUntil(p.expiration_date, now) ?? 0) >= 0;
  const stocked = new Set(v.packages.filter(usable).map((p) => p.product_id));
  // Between equally good names, the one that's in stock wins.
  const find = (name: string) => matchProduct(name, v.products, v.matches, "recipe", { prefer: (p) => (stocked.has(p.id) ? 1 : 0) });
  const full = fullName(ing.name, ing.text);
  let m = find(ing.name);
  // "chicken or vegetable broth" isn't chicken.
  if (full !== ing.name && !m.confirmed) m = find(full);
  const title = shopItem(ing).title;
  const onList = v.list.some((l) => !l.checked && ((m.product && l.product_id === m.product.id) || l.item_name.toLowerCase() === title.toLowerCase() || sameFood(l.item_name, title) || sameFood(l.item_name, full)));
  const base = { ingredient: ing, product: m.product, confirmed: m.confirmed, onList };

  const all = m.product ? v.packages.filter((p) => p.product_id === m.product!.id) : [];
  const good = all.filter(usable);
  if (m.product && good.length > 0) {
    const useSoon = good.some((p) => hasRealExpiry(p.category) && (daysUntil(p.expiration_date, now) ?? 999) <= USE_SOON_DAYS);
    const need = ingredientBase(ing);
    const comparable = good.filter((p) => unitKind(p.unit) === m.product!.unit_kind);
    if (need && need.kind === m.product.unit_kind && comparable.length > 0) {
      const have = comparable.reduce((s, p) => s + toBase(p.quantity, p.unit), 0);
      const label = `${formatQty(have, m.product.unit_kind, m.product.display_unit)} on hand`;
      // A little short still cooks fine.
      if (have < need.base * 0.9) return { ...base, status: "low", detail: `Only ${label}`, useSoon, shortBy: (ing.qty! * (need.base - have)) / need.base };
      return { ...base, status: "have", detail: label, useSoon };
    }
    if (m.product.unit_kind === "count" && comparable.length > 0) {
      const n = comparable.reduce((s, p) => s + Number(p.quantity), 0);
      // Heads and cans are counted one by one, so 1 on hand doesn't cover 2. A little short is fine.
      if (ing.qty && ing.unit && COUNTED.has(ing.unit) && n < ing.qty * 0.75) return { ...base, status: "low", detail: `Only ${fmtNum(n)} on hand`, useSoon, shortBy: ing.qty - n };
      return { ...base, status: "have", detail: `${fmtNum(n)} on hand`, useSoon };
    }
    return { ...base, status: "have", detail: `${good.length} package${good.length === 1 ? "" : "s"} on hand`, useSoon };
  }
  if (isStaple(ing.name, v.staples)) return { ...base, status: "staple", detail: "Staple", useSoon: false };
  if (ing.optional) return { ...base, status: "optional", detail: "Optional", useSoon: false };
  return { ...base, status: "missing", detail: all.length > 0 ? "What you have is past its date" : null, useSoon: false };
}

export interface RecipeMatch {
  recipe: Recipe;
  items: IngredientStatus[];
  /** Missing or not enough. */
  need: IngredientStatus[];
  useSoon: Product[];
  ready: boolean;
  label: string;
}

/** The same food listed twice in a recipe counts once. */
function distinct(items: IngredientStatus[]) {
  const seen = new Set<string>();
  return items.filter((i) => {
    const k = i.product?.id ?? coreTokens(i.ingredient.name).slice().sort().join(" ");
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function checkRecipe(recipe: Recipe, v: KitchenView, times = 1): RecipeMatch {
  const items = scaleIngredients(allIngredients(recipe.ingredients), times).map((i) => ingredientStatus(i, v));
  const need = distinct(items.filter((i) => i.status === "missing" || i.status === "low"));
  const soon = new Map<string, Product>();
  items.forEach((i) => i.useSoon && i.product && soon.set(i.product.id, i.product));
  const ready = recipe.ingredients.length > 0 && need.length === 0;
  return {
    recipe,
    items,
    need,
    useSoon: Array.from(soon.values()),
    ready,
    label: recipe.ingredients.length === 0 ? "No ingredients yet" : ready ? "Ready to make" : `Missing ${need.length} item${need.length === 1 ? "" : "s"}`,
  };
}

/** The recipe's rows as saved, each with everything it holds: one ingredient, or several that are still one line. */
export function recipeRows(m: RecipeMatch): { ingredient: Ingredient; items: IngredientStatus[]; joined: boolean }[] {
  const out: { ingredient: Ingredient; items: IngredientStatus[]; joined: boolean }[] = [];
  let at = 0;
  for (const ingredient of m.recipe.ingredients) {
    const joined = looksRunTogether(ingredient.text);
    const last = out[out.length - 1];
    if (joined && last?.joined && last.ingredient.text === ingredient.text) continue; // "Salt and pepper 2 tbsp …" was read as two
    const n = joined ? splitIngredients([ingredient]).length : 1;
    out.push({ ingredient, items: m.items.slice(at, at + n), joined });
    at += n;
  }
  return out;
}

/**
 * Saved recipes, best first: fewest things to buy, then ones that use up
 * food expiring this week, then the ones using more of what you have.
 */
export function rankRecipes(recipes: Recipe[], v: KitchenView): RecipeMatch[] {
  const have = (m: RecipeMatch) => m.items.filter((i) => i.status === "have").length;
  return recipes
    .filter((r) => r.ingredients.length > 0)
    .map((r) => checkRecipe(r, v))
    .sort(
      (a, b) =>
        a.need.length - b.need.length ||
        b.useSoon.length - a.useSoon.length ||
        have(b) - have(a) ||
        a.recipe.title.localeCompare(b.recipe.title)
    );
}

export function fmtMinutes(m: number | null) {
  if (!m) return null;
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} hr ${m % 60} min` : `${h} hr`;
}
