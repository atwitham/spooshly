/**
 * "I cooked this": what a recipe takes out of the kitchen, and which
 * packages it comes from. Also reads timers out of steps. Pure.
 */
import { daysUntil } from "./dates";
import { type Ingredient, NUM, ingredientBase, tidy, toNumber } from "./ingredients";
import { cupGrams } from "./measures";
import type { RecipeMatch } from "./recipes";
import { type Package, type Product, type Unit, type UnitKind, hasRealExpiry } from "./types";
import { fromBase, toBase, unitKind } from "./units";

export interface CookedItem {
  product: Product;
  /** What the recipe called it, for the list. */
  asked: string;
  unit: Unit;
  /** On hand, in `unit`. */
  have: number;
  /** What the recipe used, in `unit`. 0 when it can't be told, like ¼ cup from a bottle counted as 1. */
  used: number;
  known: boolean;
}

/** Units that are one whole thing on the shelf. */
const WHOLE = new Set(["can", "package", "bag", "box", "jar", "bottle", "bunch", "head"]);
const round = (n: number) => Math.round(n * 100) / 100;

const shelf = (packages: Package[], p: Product) => packages.filter((x) => x.product_id === p.id && unitKind(x.unit) === p.unit_kind && Number(x.quantity) > 0);
const displayUnit = (p: Product): Unit => (p.unit_kind === "count" ? "count" : unitKind(p.display_unit) === p.unit_kind ? p.display_unit : p.unit_kind === "weight" ? "oz" : "ml");

/** How much of the product one ingredient line uses, in grams, millilitres or pieces. */
function usedBase(i: Ingredient, kind: UnitKind): number | null {
  if (i.qty === null) return null;
  if (kind === "count") {
    // "3 eggs" and "1 can" are whole things; "3 cloves" and "¼ cup" aren't.
    if (i.unit === null) return /\bcloves?\b|\bslices?\b|\bstalks?\b|\bleaves\b|\bpieces?\b/i.test(i.name) ? null : i.qty;
    return WHOLE.has(i.unit) ? i.qty : null;
  }
  const b = ingredientBase(i);
  if (!b) return null;
  if (b.kind === kind) return b.base;
  // Cups of flour out of a bag measured by weight, and the other way round.
  const g = cupGrams(i.name);
  if (!g) return null;
  return kind === "weight" ? (b.base / 236.588) * g : (b.base / g) * 236.588;
}

export function cookedItems(m: RecipeMatch, packages: Package[]): CookedItem[] {
  const out = new Map<string, CookedItem & { base: number }>();
  for (const { ingredient, product } of m.items) {
    if (!product) continue;
    const have = shelf(packages, product).reduce((s, x) => s + toBase(x.quantity, x.unit), 0);
    if (have <= 0) continue;
    const b = usedBase(ingredient, product.unit_kind);
    const unit = displayUnit(product);
    const had = out.get(product.id);
    const base = Math.min(have, (had?.base ?? 0) + (b ?? 0));
    out.set(product.id, {
      product,
      asked: had ? had.asked : ingredient.text,
      unit,
      have: round(fromBase(have, unit)),
      // Eggs and onions leave the kitchen whole.
      used: product.unit_kind === "count" ? Math.min(have, Math.round(base)) : base >= have * 0.98 ? round(fromBase(have, unit)) : round(fromBase(base, unit)),
      known: (had?.known ?? true) && b !== null,
      base,
    });
  }
  return Array.from(out.values()).map(({ base: _, ...i }) => i);
}

/** Something used that wasn't in the recipe. */
export function extraItem(p: Product, packages: Package[]): CookedItem | null {
  const have = shelf(packages, p).reduce((s, x) => s + toBase(x.quantity, x.unit), 0);
  const unit = displayUnit(p);
  return have > 0 ? { product: p, asked: "Not in the recipe", unit, have: round(fromBase(have, unit)), used: Math.min(round(fromBase(have, unit)), cookStep(unit)), known: true } : null;
}

export const cookStep = (u: Unit) => ({ count: 1, lb: 0.25, oz: 1, kg: 0.1, g: 25, l: 0.1, ml: 25 })[u] ?? 1;

/** Which packages it comes from: soonest to expire first, then opened ones, then oldest. */
export function takeFrom(packages: Package[], p: Product, amount: number, unit: Unit, now = new Date()): { pkg: Package; amount: number }[] {
  let left = toBase(amount, unit);
  const days = (x: Package) => (hasRealExpiry(x.category) ? daysUntil(x.expiration_date, now) ?? 9999 : 9999);
  const order = (x: Package) => (days(x) < 0 ? 99999 : days(x)); // past its date goes last
  const opened = (x: Package) => (x.original_quantity != null && Number(x.quantity) < Number(x.original_quantity) ? 0 : 1);
  const list = shelf(packages, p).sort((a, b) => order(a) - order(b) || opened(a) - opened(b) || ((a.added_at ?? a.created_at) < (b.added_at ?? b.created_at) ? -1 : 1));
  const out: { pkg: Package; amount: number }[] = [];
  for (const pkg of list) {
    if (left <= 1e-6) break;
    const size = toBase(pkg.quantity, pkg.unit);
    const take = Math.min(size, left);
    left -= take;
    // Don't leave a crumb behind because of rounding.
    out.push({ pkg, amount: size - take < size * 0.01 ? Number(pkg.quantity) : Math.round(fromBase(take, pkg.unit) * 1000) / 1000 });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Timers
// ---------------------------------------------------------------------------
export interface StepTimer {
  seconds: number;
  label: string;
}

/** "Bake 1 hour 20 minutes", "simmer 10 to 12 minutes" (rings at 10, the early end). */
export function timersIn(step: string): StepTimer[] {
  const t = tidy(step).replace(/\b(?:half an|a half) hour\b/gi, "30 minutes").replace(/\ban hour and a half\b/gi, "90 minutes").replace(/\ban hour\b/gi, "1 hour");
  const H = "h(?:ou)?rs?", M = "min(?:ute)?s?", S = "sec(?:ond)?s?";
  const re = new RegExp(`(${NUM})(?:\\s*(?:-|to|or)\\s*(${NUM}))?\\s*-?\\s*(${H}|${M}|${S})\\b(?:\\s*(?:and\\s*)?(${NUM})\\s*(${M})\\b)?`, "gi");
  const out: StepTimer[] = [];
  for (let m = re.exec(t); m && out.length < 4; m = re.exec(t)) {
    const n = toNumber(m[1]);
    const n2 = m[2] ? toNumber(m[2]) : null;
    if (!n) continue;
    const unit = /^h/i.test(m[3]) ? 3600 : /^m/i.test(m[3]) ? 60 : 1;
    const seconds = Math.round(n * unit + (m[4] ? (toNumber(m[4]) ?? 0) * 60 : 0));
    if (seconds < 10 || seconds > 24 * 3600) continue;
    const word = unit === 3600 ? "hr" : unit === 60 ? "min" : "sec";
    const say = (x: number) => String(Math.round(x * 100) / 100);
    const label = `${say(n)}${n2 && n2 > n ? ` to ${say(n2)}` : ""} ${word}${m[4] ? ` ${m[4]} min` : ""}`;
    if (!out.some((x) => x.seconds === seconds)) out.push({ seconds, label });
  }
  return out;
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const h = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(mm).padStart(2, "0")}:${ss}` : `${mm}:${ss}`;
}
