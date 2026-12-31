/**
 * The meal plan: which days to show, and one shopping check across every
 * meal on them. Pure.
 */
import { addDaysISO, todayISO } from "./dates";
import { type Ingredient, allIngredients, ingredientBase } from "./ingredients";
import { scaleIngredients } from "./measures";
import { coreTokens } from "./match";
import { type IngredientStatus, type KitchenView, type PlannedMeal, type Recipe, ingredientStatus } from "./recipes";

/** Seven days, starting today for week 0. */
export function planDays(week: number, now = new Date()): string[] {
  const start = addDaysISO(todayISO(now), week * 7);
  return Array.from({ length: 7 }, (_, i) => addDaysISO(start, i));
}

export interface MealOnPlan {
  meal: PlannedMeal;
  recipe: Recipe;
}

export function mealsOn(days: string[], meals: PlannedMeal[], recipes: Recipe[]): MealOnPlan[] {
  const byId = new Map(recipes.map((r) => [r.id, r]));
  return meals
    .filter((m) => days.includes(m.planned_for) && byId.has(m.recipe_id))
    .sort((a, b) => (a.planned_for + a.created_at < b.planned_for + b.created_at ? -1 : 1))
    .map((meal) => ({ meal, recipe: byId.get(meal.recipe_id)! }));
}

/** Adds two amounts of the same food when their units allow it. */
function add(a: Ingredient, b: Ingredient): Ingredient {
  const optional = a.optional && b.optional;
  if (b.qty === null) return { ...a, optional };
  if (a.qty === null) return { ...b, name: a.name, optional };
  if (a.unit === b.unit) return { ...a, qty: a.qty + b.qty, optional };
  const x = ingredientBase(a);
  const y = ingredientBase(b);
  if (x && y && x.kind === y.kind) return { ...a, qty: (a.qty * (x.base + y.base)) / x.base, optional };
  // 2 cloves and 1 tsp can't be added up; the name alone is still right.
  return { ...a, qty: null, unit: null, optional };
}

/** What the meals still to cook need together that the kitchen doesn't have. */
export function planNeeds(list: MealOnPlan[], v: KitchenView): IngredientStatus[] {
  const total = new Map<string, Ingredient>();
  for (const { meal, recipe } of list.filter((x) => !x.meal.cooked_at))
    for (const i of scaleIngredients(allIngredients(recipe.ingredients), meal.times)) {
      const s = ingredientStatus(i, v);
      const key = s.product?.id ?? coreTokens(i.name).slice().sort().join(" ");
      const had = total.get(key);
      total.set(key, had ? add(had, i) : i);
    }
  return Array.from(total.values())
    .map((i) => ingredientStatus(i, v))
    .filter((s) => s.status === "missing" || s.status === "low");
}
