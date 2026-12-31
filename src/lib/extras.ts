/**
 * Reads and writes for the recipe box, cookbooks and remembered
 * matches (supabase/migrations/2026-12-27_recipes_receipts_kroger.sql).
 *
 * Until that script has been run, loadExtras() reports ready: false and the
 * rest of the app keeps working exactly as before.
 */
import { supabase } from "./supabaseClient";
import { fetchAll } from "./db";
import type { ImportedRecipe } from "./recipeImport";
import { type MatchSource, type NameMatch, matchKey } from "./match";
import type { Cookbook, CookbookEntry, PlannedMeal, Recipe } from "./recipes";
import type { ShoppingListItem } from "./types";

export interface Extras {
  /** False until the database step has been run. */
  ready: boolean;
  recipes: Recipe[];
  cookbooks: Cookbook[];
  entries: CookbookEntry[];
  matches: NameMatch[];
  /** Meal plan, pins, ratings and tags: false until the Dec 28 database step. */
  planReady: boolean;
  /** Recipes can keep who made them: false until the Dec 31 database step. */
  creditReady: boolean;
  meals: PlannedMeal[];
}
export const emptyExtras: Extras = { creditReady: false, planReady: false, meals: [], ready: false, recipes: [], cookbooks: [], entries: [], matches: [] };

const missingTable = (e: unknown) => {
  const x = e as { code?: string; message?: string };
  return /42P01|PGRST205|schema cache|does not exist/i.test(`${x?.code ?? ""} ${x?.message ?? ""}`);
};

async function loadMeals(householdId: string): Promise<PlannedMeal[] | null> {
  try {
    return (await fetchAll<PlannedMeal>("planned_meals", householdId)).map((m) => ({ ...m, times: Number(m.times) }));
  } catch (e) {
    if (missingTable(e)) return null;
    throw e;
  }
}

/** Every saved recipe has the field once the step has been run. With none saved yet, ask. */
async function hasCredit(recipes: Recipe[]): Promise<boolean> {
  if (recipes.length) return "credit" in recipes[0];
  return !(await supabase.from("recipes").select("credit").limit(1)).error;
}

export async function loadExtras(householdId: string): Promise<Extras> {
  try {
    const [recipes, cookbooks, entries, matches, meals] = await Promise.all([
      fetchAll<Recipe>("recipes", householdId),
      fetchAll<Cookbook>("cookbooks", householdId),
      fetchAll<CookbookEntry>("cookbook_recipes", householdId, "created_at", "recipe_id"),
      fetchAll<NameMatch>("name_matches", householdId, "updated_at"),
      loadMeals(householdId),
    ]);
    return {
      ready: true,
      recipes: recipes.map((r) => ({ ...r, ingredients: r.ingredients ?? [], steps: r.steps ?? [] })),
      cookbooks,
      entries,
      matches,
      planReady: meals !== null,
      creditReady: await hasCredit(recipes),
      meals: meals ?? [],
    };
  } catch (e) {
    if (missingTable(e)) return emptyExtras;
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Recipes
// ---------------------------------------------------------------------------
export type RecipeInput = Omit<ImportedRecipe, "title" | "tags"> & { tags?: string[] } & { title: string; notes: string | null };

const row = (r: RecipeInput, withTags: boolean, withCredit: boolean) => ({
  ...(withTags ? { tags: r.tags ?? [] } : {}),
  ...(withCredit ? { credit: r.credit?.trim() || null } : {}),
  title: r.title.trim() || "Untitled recipe",
  source_url: r.source_url,
  image_url: r.image_url,
  servings: r.servings?.trim() || null,
  total_minutes: r.total_minutes,
  ingredients: r.ingredients,
  steps: r.steps,
  notes: r.notes?.trim() || null,
});

export async function createRecipe(householdId: string, r: RecipeInput, cookbookIds: string[], userId: string | null, withTags: boolean, withCredit = false): Promise<string> {
  const { data, error } = await supabase.from("recipes").insert({ household_id: householdId, added_by: userId, ...row(r, withTags, withCredit) }).select("id").single();
  if (error) throw error;
  await setRecipeCookbooks(householdId, data.id, cookbookIds, []);
  return data.id as string;
}

export async function updateRecipe(id: string, r: RecipeInput, withTags: boolean, withCredit = false) {
  const { error } = await supabase.from("recipes").update(row(r, withTags, withCredit)).eq("id", id);
  if (error) throw error;
}

/** Pin, rating or tags on their own. */
export async function markRecipe(id: string, change: Partial<Pick<Recipe, "pinned" | "rating" | "tags">>) {
  const { error } = await supabase.from("recipes").update(change).eq("id", id);
  if (error) throw error;
}

/** Swaps only the photo, so nothing else on the recipe can be overwritten. */
export async function setRecipePhoto(id: string, image_url: string) {
  const { error } = await supabase.from("recipes").update({ image_url }).eq("id", id);
  if (error) throw error;
}

/** Swaps only the ingredients, for the same reason. */
export async function setRecipeIngredients(id: string, ingredients: Recipe["ingredients"]) {
  const { error } = await supabase.from("recipes").update({ ingredients }).eq("id", id);
  if (error) throw error;
}

/** Deletes a recipe; the returned function puts it back, cookbooks and planned meals included. */
export async function deleteRecipe(recipe: Recipe, cookbookIds: string[], meals: PlannedMeal[]): Promise<() => Promise<void>> {
  const { error } = await supabase.from("recipes").delete().eq("id", recipe.id);
  if (error) throw error;
  return async () => {
    const { error: e } = await supabase.from("recipes").insert(recipe);
    if (e) throw e;
    await setRecipeCookbooks(recipe.household_id, recipe.id, cookbookIds, []);
    if (meals.length) {
      const { error: e2 } = await supabase.from("planned_meals").insert(meals);
      if (e2) throw e2;
    }
  };
}

// ---------------------------------------------------------------------------
// Meal plan
// ---------------------------------------------------------------------------
export async function planMeal(householdId: string, recipeId: string, day: string, times: number, userId: string | null): Promise<string> {
  const { data, error } = await supabase
    .from("planned_meals")
    .insert({ household_id: householdId, recipe_id: recipeId, planned_for: day, times: Math.round(times * 10000) / 10000, added_by: userId })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as string;
}

export async function changeMeal(id: string, change: Partial<Pick<PlannedMeal, "planned_for" | "times" | "cooked_at">>) {
  const { error } = await supabase.from("planned_meals").update(change).eq("id", id);
  if (error) throw error;
}

/** Takes a meal straight off again, for undoing. */
export async function dropMeal(id: string) {
  const { error } = await supabase.from("planned_meals").delete().eq("id", id);
  if (error) throw error;
}

/** Takes a meal off the plan; the returned function puts it back. */
export async function removeMeal(meal: PlannedMeal): Promise<() => Promise<void>> {
  const { error } = await supabase.from("planned_meals").delete().eq("id", meal.id);
  if (error) throw error;
  return async () => {
    const { error: e } = await supabase.from("planned_meals").insert(meal);
    if (e) throw e;
  };
}

// ---------------------------------------------------------------------------
// Cookbooks
// ---------------------------------------------------------------------------
export async function createCookbook(householdId: string, name: string, color: string, icon: string | null): Promise<string> {
  const { data, error } = await supabase.from("cookbooks").insert({ household_id: householdId, name: name.trim(), color, ...(icon ? { icon } : {}) }).select("id").single();
  if (error) throw error;
  return data.id as string;
}

export async function updateCookbook(id: string, name: string, color: string, icon: string | null) {
  const { error } = await supabase.from("cookbooks").update({ name: name.trim(), color, ...(icon ? { icon } : {}) }).eq("id", id);
  if (error) throw error;
}

/** Recipes inside are kept. */
export async function deleteCookbook(book: Cookbook, recipeIds: string[]): Promise<() => Promise<void>> {
  const { error } = await supabase.from("cookbooks").delete().eq("id", book.id);
  if (error) throw error;
  return async () => {
    const { error: e } = await supabase.from("cookbooks").insert(book);
    if (e) throw e;
    await setCookbookRecipes(book.household_id, book.id, recipeIds, []);
  };
}

async function changeEntries(add: CookbookEntry[], remove: CookbookEntry[]) {
  if (add.length) {
    const { error } = await supabase.from("cookbook_recipes").upsert(add, { onConflict: "cookbook_id,recipe_id", ignoreDuplicates: true });
    if (error) throw error;
  }
  for (const r of remove) {
    const { error } = await supabase.from("cookbook_recipes").delete().eq("cookbook_id", r.cookbook_id).eq("recipe_id", r.recipe_id);
    if (error) throw error;
  }
}

export async function setRecipeCookbooks(householdId: string, recipeId: string, next: string[], prev: string[]) {
  const entry = (cookbook_id: string) => ({ cookbook_id, recipe_id: recipeId, household_id: householdId });
  await changeEntries(next.filter((x) => !prev.includes(x)).map(entry), prev.filter((x) => !next.includes(x)).map(entry));
}

export async function setCookbookRecipes(householdId: string, cookbookId: string, next: string[], prev: string[]) {
  const entry = (recipe_id: string) => ({ cookbook_id: cookbookId, recipe_id, household_id: householdId });
  await changeEntries(next.filter((x) => !prev.includes(x)).map(entry), prev.filter((x) => !next.includes(x)).map(entry));
}

// ---------------------------------------------------------------------------
// Remembered matches
// ---------------------------------------------------------------------------
export async function saveMatches(householdId: string, source: MatchSource, items: { raw: string; productId: string | null }[]) {
  const byKey = new Map(items.map((i) => [matchKey(i.raw), i.productId]));
  byKey.delete("");
  if (!byKey.size) return;
  const rows = Array.from(byKey.entries()).map(([raw_key, product_id]) => ({ household_id: householdId, source, raw_key, product_id, updated_at: new Date().toISOString() }));
  const { error } = await supabase.from("name_matches").upsert(rows, { onConflict: "household_id,source,raw_key" });
  if (error) throw error;
}

export async function forgetMatch(householdId: string, source: MatchSource, raw: string) {
  const { error } = await supabase.from("name_matches").delete().eq("household_id", householdId).eq("source", source).eq("raw_key", matchKey(raw));
  if (error) throw error;
}

/** When two products are merged, what pointed at the old one follows. */
export async function moveMatches(toProduct: string, fromProduct: string) {
  const { error } = await supabase.from("name_matches").update({ product_id: toProduct }).eq("product_id", fromProduct);
  if (error && !missingTable(error)) throw error;
}

// ---------------------------------------------------------------------------
// Shopping list
// ---------------------------------------------------------------------------
/** Takes rows off the shopping list; the returned function puts them back. */
export async function takeOffList(rows: ShoppingListItem[]): Promise<() => Promise<void>> {
  if (rows.length) {
    const { error } = await supabase.from("shopping_list").delete().in("id", rows.map((r) => r.id));
    if (error) throw error;
  }
  return async () => {
    if (rows.length) {
      const { error } = await supabase.from("shopping_list").insert(rows);
      if (error) throw error;
    }
  };
}
