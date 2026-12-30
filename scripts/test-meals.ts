/** "Choose for me" and its price estimates. Run with npm test. */
import assert from "node:assert/strict";
import test from "node:test";
import { type Mood, addedInBulk, chooseMeals, costOf, effortOf, isMeal, mealOptions, moodNote, openDays } from "../src/lib/chooseMeals";
import { parseIngredientLine } from "../src/lib/ingredients";
import { aboutDollars, basketCost } from "../src/lib/prices";
import { type KitchenView, type PlannedMeal, type Recipe, checkRecipe } from "../src/lib/recipes";
import { HOUSE_STAPLE } from "../src/lib/staple";
import type { Package, Product } from "../src/lib/types";

const now = new Date("2026-12-30T12:00:00");
let n = 0;
const recipe = (title: string, lines: string[], more: Partial<Recipe> = {}): Recipe => ({
  id: `r${++n}`, household_id: "h", title, source_url: null, image_url: null, servings: "4", total_minutes: null, ingredients: lines.flatMap((l) => parseIngredientLine(l)), steps: ["Cook it.", "Serve it."], notes: null, pinned: false, rating: null, tags: [], added_by: null, created_at: "2026-11-01T00:00:00Z", updated_at: "", ...more,
});
const product = (id: string, name: string, category: Product["category"]) => ({ id, name, category, aliases: [], unit_kind: "weight", display_unit: "lb", normalized_key: name.toLowerCase() }) as unknown as Product;
const kitchen = (...names: string[]): KitchenView => ({
  products: names.map((x, i) => product(`p${i}`, x, "meat")),
  packages: names.map((x, i) => ({ id: `k${i}`, product_id: `p${i}`, name: x, category: "meat", quantity: 5, unit: "lb", expiration_date: "2027-06-01" }) as unknown as Package),
  list: [], matches: [], staples: ["salt", "water", "black pepper"], now,
});
const empty = kitchen();
const meal = (r: Recipe, m: Partial<PlannedMeal>): PlannedMeal => ({ id: `m${++n}`, household_id: "h", recipe_id: r.id, planned_for: "2026-12-01", times: 1, cooked_at: null, added_by: null, created_at: "", ...m });
const pick = (recipes: Recipe[], mood: Mood, count: number, o: { v?: KitchenView; meals?: PlannedMeal[]; seed?: number; skip?: string[] } = {}) => {
  const { options, lately } = mealOptions(recipes, [], [], o.v ?? empty, o.meals ?? [], now);
  return chooseMeals({ options, lately, count, mood, seed: o.seed ?? 1, skip: new Set(o.skip) });
};
const titles = (p: { option: { recipe: Recipe } }[]) => p.map((x) => x.option.recipe.title);
const seeds = Array.from({ length: 25 }, (_, i) => i * 13 + 1);

test("prices: packs once, meat by the pound, unknown food said", () => {
  const cost = (v: KitchenView, ...lines: string[]) => basketCost(checkRecipe(recipe("x", lines), v).need);
  assert.equal(cost(empty, "2 tbsp mayo").dollars, cost(empty, "2 tbsp mayo", "3 tbsp mayonnaise").dollars);
  assert.equal(cost(empty, "2 lb ground beef").dollars, 13.6);
  assert.equal(cost(kitchen("Ground Beef"), "2 lb ground beef").dollars, 0);
  assert.equal(cost(empty, "1/2 tsp salt", "black pepper", "1 cup water").dollars, 0);
  assert.deepEqual(cost(empty, "1 cup zorbfruit").unpriced, ["zorbfruit"]);
  assert.ok(cost(empty, "1 rack ribs").dollars > 10);
  assert.equal(aboutDollars(6.4), "about $6");
  assert.equal(aboutDollars(0.4), "under $1");
});

test("only dinners: a cookbook counts most, then the title", () => {
  const r = (t: string, tags: string[] = []) => recipe(t, ["1 egg"], { tags });
  assert.equal(isMeal(r("Cilantro Lime Crema"), []), false);
  assert.equal(isMeal(r("Italian Bread Recipe"), []), false);
  assert.equal(isMeal(r("Roasted Carrots"), ["Aldi Side Dishes"]), false);
  assert.equal(isMeal(r("Pancake Casserole"), ["Brekky"]), false);
  assert.equal(isMeal(r("Meat Lovers Pizza Bread"), ["ALDI Dinner"]), true);
  assert.equal(isMeal(r("Taco Salad", ["Side dish"]), ["Weeknight dinners"]), true);
  assert.equal(isMeal(r("Chicken Pot Pie Casserole"), []), true);
  assert.equal(isMeal(r("Pad See Ew"), []), true);
});

test("a missing time isn't fast", () => {
  const short = recipe("Eggs", ["2 eggs"], { total_minutes: 15 });
  const long = recipe("Roast", Array.from({ length: 12 }, () => "1 egg"), { steps: ["Bake 1 hour 20 minutes."] });
  const bare = recipe("Mystery", ["2 eggs"], { steps: [] });
  const slow = recipe("Crockpot Tacos", ["1 lb chicken"], { total_minutes: 250 });
  assert.equal(effortOf(short).effort, 15);
  assert.ok(effortOf(long).effort >= 80);
  assert.ok(effortOf(bare).effort > 60);
  assert.ok(effortOf(slow).slow && effortOf(slow).effort < 40);
  const got = seeds.map((seed) => pick([bare, long, short, slow], "easy", 2, { seed })).map(titles);
  assert.ok(got.every((t) => t.includes("Eggs") && t.includes("Crockpot Tacos")));
  assert.match(pick([bare], "easy", 1)[0].why, /no steps saved/);
});

test("cheap: what's in the kitchen is free, and shared food counts once", () => {
  const beef = recipe("Beef Skillet", ["1 lb ground beef", "1 onion"]);
  const shrimp = recipe("Shrimp Dinner", ["2 lb shrimp", "1 cup heavy cream", "8 oz boursin cheese"]);
  assert.ok(seeds.every((seed) => titles(pick([shrimp, beef], "cheap", 1, { v: kitchen("Ground Beef"), seed }))[0] === "Beef Skillet"));
  const a = recipe("Lamb Plate", ["1 cup sour cream", "8 tortillas", "2 cups shredded cheese", "3 tbsp mayo"]);
  const b = recipe("Bean Supper", ["1/2 cup sour cream", "6 tortillas", "1 cup shredded cheese", "1 tbsp mayo"]);
  const two = pick([a, b], "cheap", 2);
  assert.ok(costOf(two).dollars < two[0].option.cost.dollars + two[1].option.cost.dollars - 8);
  assert.match(two[0].why, /^Shares what you’d buy for the others, saving about \$/);
});

test("favorites: staples, then stars, and honest when there are few", () => {
  const plain = Array.from({ length: 6 }, (_, i) => recipe(`Dish ${"abcdef"[i]}`, ["1 egg"]));
  const staple = recipe("Chili", ["1 lb beef"], { rating: 5, tags: [HOUSE_STAPLE] });
  const four = recipe("Lemon Pasta", ["1 lb pasta"], { rating: 4 });
  const one = recipe("Bad Stew", ["1 lb beef"], { rating: 1 });
  for (const seed of seeds) {
    const p = pick([...plain, one, four, staple], "favorites", 3, { seed });
    assert.deepEqual(titles(p).slice(0, 2), ["Chili", "Lemon Pasta"]);
    assert.ok(!titles(p).includes("Bad Stew"));
    assert.equal(p[0].why, "A House Staple");
    assert.equal(p[1].why, "You gave it 4 stars");
    assert.match(moodNote("favorites", p)!, /^2 are from your ratings/);
  }
  assert.match(moodNote("favorites", pick(plain, "favorites", 2))!, /haven’t rated any/);
  assert.equal(moodNote("cheap", pick(plain, "cheap", 2)), null);
});

test("something new: untried first, one big import isn't recent, and it varies", () => {
  const box = Array.from({ length: 30 }, (_, i) => recipe(`Box ${i} ${String.fromCharCode(97 + (i % 26))}${i}`, ["1 egg"], { created_at: new Date(now.getTime() - 3600_000 + i * 60_000).toISOString() }));
  const single = recipe("Linked Today", ["1 egg"], { created_at: "2026-12-29T09:00:00" });
  const rated = recipe("Old Friend", ["1 egg"], { rating: 5 });
  const bulk = addedInBulk([...box, single, rated]);
  assert.equal(bulk.size, 30);
  const seen = new Set<string>();
  let fresh = 0;
  for (const seed of seeds) {
    const p = pick([...box, single, rated], "new", 4, { seed });
    assert.ok(!titles(p).includes("Old Friend"));
    if (titles(p).includes("Linked Today")) fresh++;
    titles(p).forEach((t) => seen.add(t));
  }
  assert.ok(fresh >= 20, `${fresh}`);
  assert.ok(seen.size > 20, `${seen.size}`);
  assert.equal(pick([single], "new", 1)[0].why, "Added lately, and not cooked yet");
});

test("a mix says what each one is for, with no favorites slot when nothing is liked", () => {
  const all = ["Pork Chops", "Veggie Curry", "Beef Tacos", "Fish Burger", "Egg Pizza", "Ham Bowl"].map((t) => recipe(t, ["1 egg"]));
  assert.deepEqual(pick(all, "mix", 4).map((p) => p.mood), ["cheap", "easy", "new", "cheap"]);
  const liked = recipe("Duck Noodles", ["1 duck"], { rating: 5 });
  assert.deepEqual(pick([...all, liked], "mix", 4).map((p) => p.mood), ["favorites", "cheap", "easy", "new"]);
});

test("no repeats, no twins, nothing cooked lately, and kept ones stay", () => {
  const a = recipe("One Pan Cheesy Parmesan Garlic Chicken & Rice", ["1 lb chicken"]);
  const b = recipe("Cheesy Parmesan Garlic Chicken and Rice", ["1 lb chicken"]);
  const c = recipe("Beef Chili", ["1 lb beef"]);
  const d = recipe("Shrimp Tacos", ["1 lb shrimp"]);
  for (const seed of seeds) {
    const t = titles(pick([a, b, c, d], "new", 3, { seed }));
    assert.equal(new Set(t).size, 3);
    assert.ok(!(t.includes(a.title) && t.includes(b.title)));
    assert.ok(!titles(pick([a, c, d], "new", 2, { seed, meals: [meal(c, { cooked_at: "2026-12-27T20:00:00" })] })).includes("Beef Chili"));
    assert.ok(!titles(pick([a, c, d], "new", 2, { seed, meals: [meal(c, { planned_for: "2027-01-02" })] })).includes("Beef Chili"));
  }
  // Nothing else left, so it comes back.
  assert.deepEqual(titles(pick([c], "new", 1, { meals: [meal(c, { cooked_at: "2026-12-29T20:00:00" })] })), ["Beef Chili"]);
  const { options, lately } = mealOptions([a, c, d], [], [], empty, [], now);
  const first = chooseMeals({ options, lately, count: 2, mood: "new", seed: 3 });
  const next = chooseMeals({ options, lately, count: 2, mood: "new", seed: 4, keep: [first[0], null], skip: new Set([first[1].option.recipe.id]) });
  assert.equal(next[0].option, first[0].option);
  assert.notEqual(next[1].option, first[1].option);
});

test("open days skip ones with a meal, and a late evening starts tomorrow", () => {
  const r = recipe("x", ["1 egg"]);
  assert.deepEqual(openDays(3, [meal(r, { planned_for: "2026-12-31" })], now), ["2026-12-30", "2027-01-01", "2027-01-02"]);
  assert.deepEqual(openDays(1, [], new Date("2026-12-30T21:00:00")), ["2026-12-31"]);
});
