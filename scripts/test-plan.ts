/** Measures, servings, meal plan and recipe filters. Run with npm test. */
import { HOUSE_STAPLE, STAPLE_BOOK, isStaple, plainTags, rate, stapleEntries } from "../src/lib/staple";
import assert from "node:assert/strict";
import test from "node:test";
import { parseIngredientLine, parseIngredientList } from "../src/lib/ingredients";
import { convertText, readYield, showIngredient, stepYield, stepsNameAmounts, yieldLabel } from "../src/lib/measures";
import { cookedItems, takeFrom, timersIn } from "../src/lib/cook";
import { DEFAULT_SHOP, type HowIShop, readShop, shopLabel } from "../src/lib/howIShop";
import { costsMore, pickForMe, wantsOrganic } from "../src/lib/pickForMe";
import { mealsOn, planDays, planNeeds } from "../src/lib/plan";
import { NO_FILTER, allTags, applyFilter, commonIngredients, sortRecipes } from "../src/lib/recipeFilter";
import { recipeFromHtml } from "../src/lib/recipeImport";
import { type KitchenView, type PlannedMeal, type Recipe, checkRecipe } from "../src/lib/recipes";
import type { Package, Product } from "../src/lib/types";
import { unitPrice } from "../src/lib/unitPrice";

const each = (rows: [string, string][], f: (s: string) => string) => rows.forEach(([a, b]) => assert.equal(f(a), b, a));

test("as written means untouched", () => {
  for (const t of ["½ cup butter, softened", "1 (14.5 oz) can diced tomatoes", "Salt and pepper to taste"]) assert.equal(showIngredient(t), t);
  assert.equal(convertText("Heat oven to 350°F. Add ½ cup milk.", "original"), "Heat oven to 350°F. Add ½ cup milk.");
});

test("twice the recipe", () => {
  each(
    [
      ["2 cups all-purpose flour, sifted", "4 cups all-purpose flour, sifted"],
      ["1 large egg, beaten", "2 large eggs, beaten"],
      ["1 (14.5 oz) can diced tomatoes", "2 (14.5 oz) cans diced tomatoes"],
      ["15 oz can black beans", "2 (15 oz) cans black beans"],
      ["2 - 15 oz cans pumpkin puree", "4 (15 oz) cans pumpkin puree"],
      ["2-3 cloves garlic, minced", "4 to 6 cloves garlic, minced"],
      ["2 tbsp soy sauce", "¼ cup soy sauce"],
      ["1½ tsp salt", "1 tbsp salt"],
      ["1 cup plus 2 tbsp sugar", "2¼ cups sugar"],
      ["2 chicken breasts (about 1 lb)", "4 chicken breasts (about 2 lb)"],
      ["4 chicken thighs (6 oz each)", "8 chicken thighs (6 oz each)"],
      ["juice of 1 lemon", "juice of 2 lemons"],
      ["1 cup (240 ml) milk", "2 cups (480 ml) milk"],
      ["1 onion, cut into 1-inch pieces", "2 onions, cut into 1-inch pieces"],
      ["Salt and pepper to taste", "Salt and pepper to taste"],
    ],
    (s) => showIngredient(s, 2)
  );
});

test("half the recipe", () => {
  each(
    [
      ["1/4 cup soy sauce", "2 tbsp soy sauce"],
      ["1 tbsp olive oil", "1½ tsp olive oil"],
      ["3 large eggs", "2 large eggs"],
      ["1 egg", "1 egg"],
      ["2 tomatoes", "1 tomato"],
      ["1 1/4 cups warm water", "½ cup + 2 tbsp warm water"],
      ["1/4 teaspoon cayenne", "⅛ tsp cayenne"],
      ["a pinch of salt", "1 pinch of salt"],
      ["1 lb ground beef", "½ lb ground beef"],
    ],
    (s) => showIngredient(s, 0.5)
  );
});

test("metric and US", () => {
  each(
    [
      ["2 cups all-purpose flour, sifted", "240 g all-purpose flour, sifted"],
      ["1 cup milk", "240 ml milk"],
      ["1 cup sugar", "200 g sugar"],
      ["1 stick butter", "115 g butter"],
      ["2 tablespoons butter", "28 g butter"],
      ["1 cup buttermilk", "240 ml buttermilk"],
      ["1 1/2 lbs chicken breasts", "680 g chicken breasts"],
      ["12 oz beer", "360 ml beer"],
      ["3 tbsp olive oil", "3 tbsp olive oil"],
      ["200g / 7oz spaghetti", "200 g spaghetti"],
      ["1 onion, cut into 1-inch pieces", "1 onion, cut into 2.5 cm pieces"],
      ["3 lb pork shoulder", "1.35 kg pork shoulder"],
    ],
    (s) => showIngredient(s, 1, "metric")
  );
  each(
    [
      ["500 g beef mince", "1⅛ lb beef mince"],
      ["250 ml water", "1 cup water"],
      ["240 g plain flour", "2 cups plain flour"],
      ["2 cups flour", "2 cups flour"],
      ["1 cup (240 ml) milk", "1 cup milk"],
    ],
    (s) => showIngredient(s, 1, "us")
  );
  assert.equal(showIngredient("2 cups flour", 1.5, "metric"), "360 g flour");
});

test("steps: ovens, pans and amounts", () => {
  each(
    [
      ["Preheat oven to 350°F.", "Preheat oven to 175°C."],
      ["Heat oven to 425°F (220°C)", "Heat oven to 220°C"],
      ["Bake at 400 degrees F in a 9x13-inch pan.", "Bake at 200°C in a 23 x 33 cm pan."],
      ["Preheat the oven to 375 degrees.", "Preheat the oven to 190°C."],
      ["Cook until it reaches 165°F.", "Cook until it reaches 74°C."],
      ["Add ½ cup flour, then 1½ pounds beef.", "Add 60 g flour, then 680 g beef."],
      ["Simmer 20 minutes, then rest 5.", "Simmer 20 minutes, then rest 5."],
    ],
    (s) => convertText(s, "metric")
  );
  assert.equal(convertText("Bake at 180°C for 20 minutes.", "us"), "Bake at 350°F for 20 minutes.");
  assert.ok(stepsNameAmounts(["Add 1 cup of the broth."]) && !stepsNameAmounts(["Simmer 20 minutes."]));
});

test("servings up and down", () => {
  const four = readYield("Serves 4");
  assert.equal(yieldLabel(four, stepYield(four, 1, 1)!), "5 servings");
  assert.equal(yieldLabel(four, stepYield(four, 1, -1)!), "3 servings");
  assert.equal(stepYield(four, 0.25, -1), null);
  assert.equal(yieldLabel(four, 0.25), "1 serving");
  const cookies = readYield("24 cookies");
  assert.equal(yieldLabel(cookies, stepYield(cookies, 1, 1)!), "30 cookies");
  const loaf = readYield("Makes 1 loaf");
  assert.equal(yieldLabel(loaf, 1), "1 batch");
  assert.equal(yieldLabel(loaf, stepYield(loaf, 1, 1)!), "1½ batches");
  assert.equal(yieldLabel(readYield(null), 0.5), "½ batch");
});

// ---------------------------------------------------------------------------
const recipe = (id: string, title: string, lines: string[], more: Partial<Recipe> = {}): Recipe => ({
  id, household_id: "h", title, source_url: null, image_url: null, servings: "4", total_minutes: null, ingredients: parseIngredientList(lines), steps: [], notes: null, added_by: null, created_at: `2026-12-0${id}`, updated_at: "", ...more,
});
const product = (id: string, name: string, category: string, unit_kind: string, display_unit: string) => ({ id, name, normalized_key: name.toLowerCase(), aliases: [], category, unit_kind, display_unit }) as unknown as Product;
const pack = (product_id: string, quantity: number, unit: string, category: string) => ({ id: product_id + quantity, product_id, name: "", quantity, unit, category, expiration_date: null }) as unknown as Package;
const NOW = new Date(2026, 11, 28, 18);
const view: KitchenView = {
  products: [product("beef", "Ground beef", "meat", "weight", "lb"), product("rice", "White rice", "pantry", "count", "count")],
  packages: [pack("beef", 2, "lb", "meat"), pack("rice", 1, "count", "pantry")],
  list: [], matches: [], staples: ["salt"], now: NOW,
};
const R = [
  recipe("1", "Tacos", ["1 lb ground beef", "8 tortillas", "salt"], { total_minutes: 25, tags: ["Dinner", "Mexican"], rating: 4 }),
  recipe("2", "“Best” burgers", ["1 1/2 lbs ground beef", "4 buns", "1 onion"], { total_minutes: 40, tags: ["Dinner", "Grill"], pinned: true }),
  recipe("3", "Apple pie", ["6 apples", "1 cup sugar", "2 onions"], { tags: ["dessert"], rating: 5 }),
];

test("a bigger batch can leave you short", () => {
  assert.equal(checkRecipe(R[0], view).need.length, 1);
  assert.deepEqual(checkRecipe(R[0], view, 3).need.map((n) => [n.ingredient.name, n.status]), [["ground beef", "low"], ["tortillas", "missing"]]);
});

test("filters and sorting", () => {
  const all = R.map((r) => checkRecipe(r, view));
  const names = (f: Partial<typeof NO_FILTER>) => sortRecipes(applyFilter(all, { ...NO_FILTER, ...f }), f.sort ?? "newest").map((m) => m.recipe.id).join("");
  assert.equal(names({ sort: "az" }), "231"); // pinned first, then A to Z
  assert.equal(names({ sort: "newest" }), "231");
  assert.equal(names({ sort: "rating" }), "231");
  assert.equal(names({ sort: "quickest" }), "213");
  assert.equal(names({ ingredients: ["Ground Beef"] }), "21");
  assert.equal(names({ ingredients: ["onion"] }), "23");
  assert.equal(names({ ingredients: ["onion", "beef"] }), "2");
  assert.equal(names({ tags: ["Dessert", "Mexican"] }), "31");
  assert.equal(names({ maxMinutes: 30 }), "1");
  assert.equal(names({ q: "dinner" }), "21");
  assert.equal(names({ q: "app" }), "3");
  assert.deepEqual(allTags(R).slice(0, 1), ["Dinner"]);
  assert.deepEqual(commonIngredients(R, ["salt"]).slice(0, 2), ["Ground Beef", "Onion"]);
});

test("meal plan: days, and one shopping check for the week", () => {
  const days = planDays(0, NOW);
  assert.deepEqual([days[0], days[6], planDays(1, NOW)[0], planDays(-1, NOW)[6]], ["2026-12-28", "2027-01-03", "2027-01-04", "2026-12-27"]);
  const meal = (id: string, recipe_id: string, planned_for: string, times = 1): PlannedMeal => ({ id, household_id: "h", recipe_id, planned_for, times, cooked_at: null, added_by: null, created_at: id });
  const meals = [meal("b", "2", "2026-12-30"), meal("a", "1", "2026-12-28", 2), meal("c", "3", "2027-01-09"), meal("d", "gone", "2026-12-28")];
  const on = mealsOn(days, meals, R);
  assert.deepEqual(on.map((m) => m.recipe.title), ["Tacos", "“Best” burgers"]);
  // Each meal alone has enough beef; together they need 3.5 lb of the 2 lb there is.
  const needs = planNeeds(on, view);
  assert.deepEqual(needs.map((n) => [n.ingredient.name, n.ingredient.qty, n.status]), [["ground beef", 3.5, "low"], ["tortillas", 16, "missing"], ["buns", 4, "missing"], ["onion", 1, "missing"]]);
});

test("imported recipes bring useful tags only", () => {
  const html = `<script type="application/ld+json">${JSON.stringify({ "@type": "Recipe", name: "Soup", recipeIngredient: ["1 cup milk", "2 eggs"], recipeInstructions: "Cook.", recipeCategory: ["Main Course", "Soup"], recipeCuisine: "Italian", keywords: "best soup recipe ever, vegetarian, one pot, how to make soup" })}</script>`;
  assert.deepEqual(recipeFromHtml(html, "https://a.com/x")!.tags, ["Main course", "Soup", "Italian", "Vegetarian", "One pot"]);
  assert.equal(parseIngredientLine("2 x 400g tins chickpeas")[0].qty, 2);
});

test("I cooked this: what leaves the kitchen", () => {
  const products = [product("beef", "Ground beef", "meat", "weight", "lb"), product("egg", "Eggs", "produce", "count", "count"), product("flour", "Flour", "pantry", "weight", "lb"), product("soy", "Soy sauce", "oil", "count", "count"), product("bean", "Black beans", "pantry", "count", "count"), product("chx", "Chicken breast", "meat", "weight", "oz"), product("garlic", "Garlic", "produce", "count", "count")];
  const packages = [pack("beef", 3, "lb", "meat"), pack("egg", 12, "count", "produce"), pack("flour", 5, "lb", "pantry"), pack("soy", 1, "count", "oil"), pack("bean", 1, "count", "pantry"), pack("chx", 24, "oz", "meat"), pack("garlic", 2, "count", "produce")];
  const v = { ...view, products, packages };
  const r = recipe("9", "Everything", ["1 1/2 lbs ground beef", "3 large eggs", "2 cups flour", "1/4 cup soy sauce", "2 (15 oz) cans black beans", "2 chicken breasts", "3 cloves garlic", "1 dragonfruit"]);
  const got = (times: number) => cookedItems(checkRecipe(r, v, times), packages).map((i) => [i.product.id, i.used, i.unit, i.known]);
  assert.deepEqual(got(1), [["beef", 1.5, "lb", true], ["egg", 3, "count", true], ["flour", 0.53, "lb", true], ["soy", 0, "count", false], ["bean", 1, "count", true], ["chx", 0, "oz", false], ["garlic", 0, "count", false]]);
  // By the servings cooked, and never more than there is.
  assert.deepEqual(got(3).slice(0, 2), [["beef", 3, "lb", true], ["egg", 9, "count", true]]);
});

test("packages: soonest date first, opened before new, no crumbs", () => {
  const beef = product("beef", "Ground beef", "meat", "weight", "lb");
  const p = (id: string, quantity: number, expiration_date: string | null, original_quantity = quantity) => ({ ...pack("beef", quantity, "lb", "meat"), id, expiration_date, original_quantity, added_at: "2026-12-01", created_at: "2026-12-01" }) as Package;
  const list = [p("late", 1, "2027-03-01"), p("soon", 1, "2026-12-30"), p("past", 1, "2026-12-01"), p("open", 0.5, "2027-03-01", 1)];
  assert.deepEqual(takeFrom(list, beef, 1.75, "lb", NOW).map((t) => [t.pkg.id, t.amount]), [["soon", 1], ["open", 0.5], ["late", 0.25]]);
  assert.deepEqual(takeFrom(list, beef, 0.996, "lb", NOW).map((t) => [t.pkg.id, t.amount]), [["soon", 1]]);
  assert.deepEqual(takeFrom([p("a", 1, null)], beef, 8, "oz", NOW).map((t) => t.amount), [0.5]);
});

test("timers in steps", () => {
  const t = (s: string) => timersIn(s).map((x) => [x.seconds, x.label]);
  assert.deepEqual(t("Bake for 20 minutes, then rest 5 min."), [[1200, "20 min"], [300, "5 min"]]);
  assert.deepEqual(t("Simmer 10 to 12 minutes."), [[600, "10 to 12 min"]]);
  assert.deepEqual(t("Roast 1 hour 30 minutes."), [[5400, "1 hr 30 min"]]);
  assert.deepEqual(t("Chill for half an hour or 1½ hours."), [[1800, "30 min"], [5400, "1.5 hr"]]);
  assert.deepEqual(t("Sear 30 seconds per side at 450°F."), [[30, "30 sec"]]);
  assert.deepEqual(t("Add 2 cups water and stir."), []);
});

test("unit prices only for plain sizes", () => {
  assert.equal(unitPrice(3.49, "1 gal"), "2.7¢ per fl oz");
  assert.equal(unitPrice(1.99, "1/2 gal"), "3.1¢ per fl oz");
  assert.equal(unitPrice(5, "2 lb"), "15.6¢ per oz");
  assert.equal(unitPrice(4, "16 oz"), "25¢ per oz");
  assert.equal(unitPrice(3, "12 ct"), "25¢ each");
  assert.equal(unitPrice(6, "33.8 fl oz"), "17.8¢ per fl oz");
  assert.equal(unitPrice(24, "2 oz"), "$12.00 per oz");
  for (const s of ["12 ct / 12 fl oz", "1 each", "1 ct", "family size", "", null]) assert.equal(unitPrice(4, s), null);
  assert.equal(unitPrice(null, "16 oz"), null);
});

test("the sixth star makes a house staple and leaves other ratings and tags alone", () => {
  const r = (rating: number | null, tags: string[] = []) => ({ rating, tags });
  assert.deepEqual(rate(r(null, ["Dinner"]), 3), r(3, ["Dinner"]));
  assert.deepEqual(rate(r(3), 3), r(null));
  assert.deepEqual(rate(r(4, ["Dinner"]), 6), r(5, ["Dinner", HOUSE_STAPLE]));
  const on = r(5, ["Dinner", HOUSE_STAPLE]);
  assert.ok(isStaple(on) && !isStaple(r(5)) && !isStaple({}));
  // Off again keeps the five stars. A lower star takes the sixth away.
  assert.deepEqual(rate(on, 6), r(5, ["Dinner"]));
  assert.deepEqual(rate(on, 5), r(5, ["Dinner"]));
  assert.deepEqual(rate(on, 2), r(2, ["Dinner"]));
  assert.deepEqual(plainTags(on.tags), ["Dinner"]);
});

const shelf = (...rows: [string, string | null, number | null][]) => rows.map(([description, size, price], i) => ({ upc: `u${i}`, description, size, price }));
const picks = (name: string, found: ReturnType<typeof shelf>, shop: Partial<HowIShop> = {}) => pickForMe(name, found, { ...DEFAULT_SHOP, ...shop })?.description ?? null;

test("pick for me: the same food only", () => {
  const milk = shelf(["Kroger® Chocolate Milk", "1 pt", 1.29], ["Silk® Almond Milk", "64 fl oz", 3.49], ["Kroger® 2% Reduced Fat Milk", "1 gal", 2.99], ["Kroger® Vitamin D Whole Milk", "1/2 gal", 1.79], ["Simple Truth Organic® Whole Milk", "1/2 gal", 3.99], ["Kroger® 1% Milk", "1 gal", null]);
  assert.equal(picks("Milk", milk), "Kroger® 2% Reduced Fat Milk");
  assert.equal(picks("Milk", milk, { by: "price" }), "Kroger® Vitamin D Whole Milk");
  assert.equal(picks("Milk", milk, { by: "value" }), "Kroger® 2% Reduced Fat Milk");
  assert.equal(picks("Whole milk", milk, { by: "value" }), "Kroger® Vitamin D Whole Milk");
  assert.equal(picks("Almond milk", milk), "Silk® Almond Milk");
  assert.equal(picks("Oat milk", milk), null);
  assert.equal(picks("Bananas", shelf(["Kroger® Banana Chips", "6 oz", 0.99], ["Fresh Banana", "1 each", 0.25], ["Organic Bananas", "1 lb", 0.79]), { by: "price" }), "Fresh Banana");
  assert.equal(picks("Garlic", shelf(["Kroger® Garlic Powder", "3 oz", 1], ["Garlic Bulb", "1 ct", 0.79], ["Fresh Garlic", "3 ct", 1.99], ["Peeled Garlic", "6 oz", 2.99]), { by: "price" }), "Garlic Bulb");
  assert.equal(picks("Chicken", shelf(["Purina® Chicken Dog Food", "4 lb", 5], ["Kroger® Chicken Breasts", "3 lb", 9]), { by: "price" }), "Kroger® Chicken Breasts");
  assert.equal(picks("Boneless Chicken Breast", shelf(["Split Chicken Breast", "3 lb", 4], ["Kroger® Boneless Skinless Chicken Breasts", "3 lb", 9]), { by: "price" }), "Kroger® Boneless Skinless Chicken Breasts");
  // "cheese" is on nearly every Cheddar, so it doesn't make it another food.
  assert.equal(picks("Cheddar", shelf(["Kroger® Sharp Cheddar Cheese", "8 oz", 2.5], ["Tillamook® Cheddar Cheese", "8 oz", 4], ["Cheddar Bratwurst", "14 oz", 2]), { by: "price" }), "Kroger® Sharp Cheddar Cheese");
  assert.equal(picks("Toilet Paper", shelf(["Charmin® Ultra Soft Bathroom Tissue", "12 ct", 14.99])), "Charmin® Ultra Soft Bathroom Tissue");
  assert.equal(picks("Milk", []), null);
});

test("pick for me: organic, and organic at a small difference", () => {
  const eggs = shelf(["Kroger® Large White Eggs", "12 ct", 2.49], ["Simple Truth Organic® Large Brown Eggs", "12 ct", 3.99], ["Vital Farms® Organic Large Eggs", "12 ct", 6.99]);
  assert.equal(picks("Eggs", eggs, { by: "price" }), "Kroger® Large White Eggs");
  assert.equal(picks("Eggs", eggs, { by: "price", organic: "always" }), "Simple Truth Organic® Large Brown Eggs");
  assert.equal(picks("Eggs", eggs, { by: "price", organic: "close", extra: 1 }), "Kroger® Large White Eggs");
  assert.equal(picks("Eggs", eggs, { by: "price", organic: "close", extra: 2 }), "Simple Truth Organic® Large Brown Eggs");
  // A half gallon at 70¢ more is really twice the milk's price.
  const milk = shelf(["Kroger® Milk", "1 gal", 2.79], ["Simple Truth Organic® Milk", "1/2 gal", 3.49]);
  assert.equal(picks("Milk", milk, { organic: "close", extra: 1 }), "Kroger® Milk");
  assert.equal(costsMore(milk[0], milk[1])?.toFixed(2), "4.19");
  // Without prices "a little more" can't be judged.
  assert.equal(picks("Milk", shelf(["Kroger® Milk", "1 gal", null], ["Organic Milk", "1 gal", null]), { organic: "close" }), "Kroger® Milk");
  assert.equal(wantsOrganic("Milk", { ...DEFAULT_SHOP, organic: "always" }, [milk[0]]), true);
  assert.equal(wantsOrganic("Milk", { ...DEFAULT_SHOP, organic: "always" }, milk), false);
  assert.equal(wantsOrganic("Paper Towels", { ...DEFAULT_SHOP, organic: "always" }, []), false);
  assert.equal(wantsOrganic("Milk", DEFAULT_SHOP, []), false);
});

test("how I shop: read safely and said plainly", () => {
  assert.deepEqual(readShop(undefined), DEFAULT_SHOP);
  assert.deepEqual(readShop({ by: "x", organic: "close", extra: 99 }), { by: "match", organic: "close", extra: 1 });
  assert.equal(shopLabel({ by: "value", organic: "close", extra: 0.5 }), "Best value, organic if it’s up to 50¢ more");
  assert.equal(shopLabel({ by: "price", organic: "always", extra: 1 }), "Lowest price, organic when there is one");
});

test("recipes by stars, picked or typed", () => {
  const r = (id: string, rating: number | null, tags: string[] = []) => ({ ...recipe(id, `Dish ${id}`, ["1 egg"]), rating, tags });
  const list = [r("s", 5, [HOUSE_STAPLE]), r("5", 5), r("4", 4), r("3", 3), r("2", 2), r("1", 1), r("0", null)].map((x) => ({ recipe: x, items: [], need: [], useSoon: [], ready: false, label: "" }));
  const ids = (f: Partial<typeof NO_FILTER>) => applyFilter(list, { ...NO_FILTER, ...f }).map((m) => m.recipe.id).join("");
  assert.equal(ids({ stars: "staple" }), "s");
  assert.equal(ids({ stars: 5 }), "s5");
  assert.equal(ids({ stars: 4 }), "s54");
  assert.equal(ids({ stars: 3 }), "s543");
  assert.equal(ids({ stars: "low" }), "21");
  assert.equal(ids({ stars: "none" }), "0");
  assert.equal(ids({ q: "5 stars" }), "s5");
  assert.equal(ids({ q: "3 star" }), "3");
  assert.equal(ids({ q: "6 stars" }), "s");
  assert.equal(ids({ q: "house staple" }), "s");
  assert.equal(ids({ q: "dish 4 stars" }), "4");
});

test("the House Staples book always holds exactly the ones with the sixth star", () => {
  const a = { ...recipe("a", "Chili", ["1 egg"]), rating: 4, tags: ["Dinner"] };
  assert.deepEqual(stapleEntries([a]), []);
  const on = { ...a, ...rate(a, 6) };
  assert.deepEqual(stapleEntries([on]).map((e) => [e.cookbook_id, e.recipe_id]), [[STAPLE_BOOK.id, "a"]]);
  assert.deepEqual(stapleEntries([{ ...on, ...rate(on, 4) }]), []);
});
