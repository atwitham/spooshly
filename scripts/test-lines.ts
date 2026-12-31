/** Ingredient lists that lost their line breaks, and lists that must stay as they are. Run: npm test */
import assert from "node:assert/strict";
import { test } from "node:test";
import { looksRunTogether, parseIngredientLine, allIngredients, parseIngredientList, showFractions, splitIngredients, splitRows, splitRunTogether } from "../src/lib/ingredients";
import { showIngredient, showStep } from "../src/lib/measures";
import { type MealOnPlan, planNeeds } from "../src/lib/plan";
import { type KitchenView, type Recipe, checkRecipe, recipeRows } from "../src/lib/recipes";
import { recipeFromText, splitSteps } from "../src/lib/recipeImport";

// As it arrived on Dec 31, 2026.
const CHICKEN = [
  "For the buttermilk chicken marinade:",
  "1 1/2 lbs chicken tenderloins 1 1/2 cup full-fat buttermilk 2 tbsp pickle juice 1–2 tbsp hot sauce 1 tbsp garlic powder 1 tsp onion powder 1 tsp smoked paprika Salt to taste 1/2 tsp cayenne pepper",
  "For the seasoned coating:",
  "2 cups all-purpose flour 1/2 cup cornstarch 1 tbsp baking powder 1 tbsp garlic powder 2 tsp onion powder 1 tbsp smoked paprika 1 tsp freshly ground black pepper Salt to taste 1 tsp cayenne pepper For the buttermilk sauce:",
  "1/2 cup mayonnaise 1/4 cup full fat buttermilk 2 tbsp sour cream 1 tsp Dijon mustard 1 tsp honey 1 tsp lemon juice 2 tsp garlic powder 1/2 tsp onion powder 1 tsp Worcestershire sauce 1 tbsp finely chopped fresh dill 1 tbsp finely chopped chives Salt and freshly cracked black pepper to taste",
];
const WANT: Record<string, string[]> = {
  "For the buttermilk chicken marinade": ["1 1/2 lbs chicken tenderloins", "1 1/2 cup full-fat buttermilk", "2 tbsp pickle juice", "1–2 tbsp hot sauce", "1 tbsp garlic powder", "1 tsp onion powder", "1 tsp smoked paprika", "Salt to taste", "1/2 tsp cayenne pepper"],
  "For the seasoned coating": ["2 cups all-purpose flour", "1/2 cup cornstarch", "1 tbsp baking powder", "1 tbsp garlic powder", "2 tsp onion powder", "1 tbsp smoked paprika", "1 tsp freshly ground black pepper", "Salt to taste", "1 tsp cayenne pepper"],
  "For the buttermilk sauce": ["1/2 cup mayonnaise", "1/4 cup full fat buttermilk", "2 tbsp sour cream", "1 tsp Dijon mustard", "1 tsp honey", "1 tsp lemon juice", "2 tsp garlic powder", "1/2 tsp onion powder", "1 tsp Worcestershire sauce", "1 tbsp finely chopped fresh dill", "1 tbsp finely chopped chives", "Salt and freshly cracked black pepper to taste"],
};
const grouped = (list: ReturnType<typeof parseIngredientList>) => {
  const out: Record<string, string[]> = {};
  for (const i of list) { const g = (out[i.group ?? ""] ??= []); if (g[g.length - 1] !== i.text) g.push(i.text); }
  return out;
};

test("Alec's buttermilk chicken: one ingredient per line, three headings", () => {
  const list = parseIngredientList(CHICKEN);
  assert.deepEqual(grouped(list), WANT);
  assert.deepEqual(list.filter((i) => i.optional).map((i) => i.text), ["Salt to taste", "Salt to taste"]);
  const hot = list.find((i) => i.name === "hot sauce")!;
  assert.deepEqual([hot.qty, hot.unit], [2, "tbsp"]);
  assert.deepEqual([list[0].qty, list[0].unit, list[0].name], [1.5, "lb", "chicken tenderloins"]);
});

test("the same recipe pasted whole, with its steps", () => {
  const r = recipeFromText(["Buttermilk Chicken Tenders", "Ingredients", ...CHICKEN, "Directions", "1. Marinate the chicken. 2. Mix the coating. 3. Fry at 350 for 6 minutes."].join("\n"))!;
  assert.deepEqual(grouped(r.ingredients), WANT);
  assert.deepEqual(r.steps, ["Marinate the chicken.", "Mix the coating.", "Fry at 350 for 6 minutes."]);
});

test("one line with counted items, cans, brackets, ranges and glyph fractions", () => {
  assert.deepEqual(splitRunTogether(["1 lb ground beef 1 onion, diced 3 garlic cloves, minced 1 14 oz can crushed tomatoes 2 (15 oz) cans black beans, drained 1½ cups beef broth 2 to 3 tbsp chili powder 2 large eggs Juice of 1 lime Fresh cilantro for garnish"]), [
    "1 lb ground beef", "1 onion, diced", "3 garlic cloves, minced", "1 14 oz can crushed tomatoes", "2 (15 oz) cans black beans, drained", "1½ cups beef broth", "2 to 3 tbsp chili powder", "2 large eggs", "Juice of 1 lime", "Fresh cilantro for garnish",
  ]);
  assert.deepEqual(splitRunTogether(["For the slaw: 2 cups cabbage 1 tbsp sugar 1/4 cup plus 2 tbsp mayo 1 lb chicken, cut into 2 inch pieces Sauce: 1 cup ketchup"]), [
    "For the slaw:", "2 cups cabbage", "1 tbsp sugar", "1/4 cup plus 2 tbsp mayo", "1 lb chicken, cut into 2 inch pieces", "Sauce:", "1 cup ketchup",
  ]);
});

test("ordinary lines are never touched", () => {
  const lines = [
    "1 14 oz can crushed tomatoes", "2 cans black beans 15 oz each", "1 can coconut milk 13.5 oz", "1/4 cup plus 2 tbsp sugar", "1 cup (2 sticks) unsalted butter", "1 cup butter or 3/4 cup oil or 1 cup applesauce",
    "1 lb chicken breast, cut into 1 inch pieces", "1 onion, cut into 8 wedges", "200 g / 7 oz feta", "1 cup 240 ml whole milk", "1 cup milk 240 ml", "2 - 15 oz cans chickpeas", "1 lb 80/20 ground beef", "1 package cream cheese 8 oz softened",
    "Salt and Pepper to taste", "Kosher salt and freshly ground black pepper, to taste", "2 tbsp Fresh Parsley for garnish", "1 tsp Salt", "3 tbsp butter, divided (2 tbsp for the pan, 1 tbsp for the sauce)", "1 9-inch pie crust", "1 bag frozen fries 32 oz bag",
    "1 1/2 cups plus 1 tablespoon all-purpose flour, plus 2 tablespoons for dusting", "2 large eggs plus 1 egg yolk", "1 tablespoon cornstarch mixed with 2 tablespoons water", "Juice and zest of 1 lemon", "2 lbs potatoes about 4 medium potatoes", "1 stick butter 1/2 cup",
  ];
  assert.deepEqual(splitRunTogether(lines), lines);
  for (const l of lines) assert.deepEqual(splitRunTogether([l]), [l]);
});

test("the Check page only offers to split lines that hold more than one", () => {
  assert.equal(looksRunTogether(CHICKEN[1]), true);
  assert.equal(looksRunTogether("1 tsp honey 1 tsp fresh lemon juice 2 large eggs"), true);
  assert.equal(looksRunTogether("1 lb chicken breast, cut into 1 inch pieces"), false);
  assert.equal(looksRunTogether("3 tbsp butter, divided (2 tbsp for the pan, 1 tbsp for the sauce)"), false);
});

test("steps are split only when their numbers run on", () => {
  assert.deepEqual(splitSteps("Mix it all. 2. Bake for 20 minutes. 3. Cool."), ["Mix it all.", "Bake for 20 minutes.", "Cool."]);
  for (const s of ["Bake at 350. Turn after 10 minutes.", "Add 2. Then stir.", "Use step 4. Then 7. Rest it."]) assert.deepEqual(splitSteps(s), [s]);
});

test("a recipe already saved in three blocks can be put right in the editor", () => {
  const M = "For the buttermilk chicken marinade", C = "For the seasoned coating";
  const saved = [{ text: CHICKEN[1], group: M }, { text: CHICKEN[3], group: C }, { text: CHICKEN[4], group: C }];
  const rows = splitRows(saved, (text, group) => ({ text, group }));
  assert.deepEqual(grouped(rows.flatMap((r) => parseIngredientLine(r.text, r.group))), WANT);
  assert.equal(rows.some((r) => looksRunTogether(r.text)), false);
  assert.deepEqual(splitRows(rows, (text, group) => ({ text, group })), rows);
});

test("amounts are shown as one fraction, and only shown that way", () => {
  const shown: [string, string][] = [
    ["1 1/2 lbs chicken", "1½ lbs chicken"],
    ["1-1/2 tsp. kosher salt", "1½ tsp. kosher salt"],
    ["1/2 cup cornstarch", "½ cup cornstarch"],
    ["1 ½ cups milk", "1½ cups milk"],
    ["2 1/2 to 3 1/4 cups", "2½ to 3¼ cups"],
    ["1 3/16 inch", "1\u20023/16 inch"],
    ["3/16 inch", "3/16 inch"],
    ["Cut 2 1/2-inch pieces", "Cut 2 ½-inch pieces"],
    ["10 1/2 oz can", "10½ oz can"],
    ["Serve 1\n1/2 cup each", "Serve 1\n½ cup each"],
  ];
  for (const [from, to] of shown) assert.equal(showFractions(from), to, from);
  for (const t of ["80/20 ground beef", "open 24/7", "12/31/2026", "1/2/3", "350°F/180°C", "Salt and pepper", "1.5 lb beef", "half/half"]) assert.equal(showFractions(t), t, t);
  assert.equal(showIngredient("1 1/2 cup full-fat buttermilk"), "1½ cup full-fat buttermilk");
  assert.equal(showStep("Add 1 1/2 cups milk.", "original"), "Add 1½ cups milk.");
});

test("a saved recipe is split the same way, and what was fine is left alone", () => {
  const saved = [[CHICKEN[1], "For the buttermilk chicken marinade"], [CHICKEN[3], "For the seasoned coating"], [CHICKEN[4], "For the seasoned coating"]].map(([text, group]) => ({ text, qty: 1.5, unit: "lb", name: "chicken", optional: false, group }));
  const fixed = splitIngredients(saved);
  assert.deepEqual(grouped(fixed), WANT);
  assert.deepEqual([...new Set(fixed.map((i) => i.text))].slice(0, 3), ["1 1/2 lbs chicken tenderloins", "1 1/2 cup full-fat buttermilk", "2 tbsp pickle juice"]);
  assert.ok(!fixed.some((i) => looksRunTogether(i.text)));
  assert.ok(fixed.length >= 30);
  const fine = parseIngredientList(["1 lb beef", "Salt and pepper", "2 cups flour"]);
  assert.deepEqual(splitIngredients(fine), fine);
});

test("a recipe whose list ran together never reads as ready to make", () => {
  const r = { ingredients: [{ text: CHICKEN[1], qty: 1.5, unit: "lb", name: "chicken tenderloins", optional: true, group: null }] } as unknown as Recipe;
  const view = { products: [], packages: [], staples: [], matches: [], list: [] } as unknown as KitchenView;
  assert.equal(checkRecipe(r, view).ready, false);
});

/** One ingredient whose package size, or same amount said another way, comes last. */
const SAID_TWICE = [
  "1 can cream of chicken soup 10.5 oz can",
  "1 bag frozen french fries 32 oz bag",
  "2 cups shredded cheddar cheese 8 oz block",
  "1 bottle BBQ sauce 18 oz bottle",
  "1 packet ranch seasoning 1 oz packet",
  "1 cup diced tomatoes 14.5 oz undrained",
  "1 package cream cheese 8 oz room temperature",
  "1 package Oreo cookies 14.3 oz family size",
  "1 pkg instant vanilla pudding 3.4 oz dry mix",
  "1 bag egg noodles 12 oz bag, cooked",
  "1/2 cup butter 1 stick unsalted",
  "1 cup uncooked rice 3 cups cooked",
  "1 pound of bacon 12 slices cooked and crumbled",
  "1 cup all-purpose flour 125 grams sifted",
  "1 tablespoon minced garlic 3 cloves garlic",
  "1 container Cool Whip 8 oz thawed",
  "3 large carrots 2 cups sliced",
  "1 pkg hot dogs 16 oz beef franks",
  "1 bag tortilla chips 13 oz restaurant style",
  "1 can coconut milk 13.5 oz full fat",
  "2 cans tuna 5 oz each in water",
  "1 bag shredded mozzarella 8 oz low moisture",
  "2 lbs russet potatoes 4 large potatoes peeled",
  "1 cup chopped onion 1 large onion",
  "1 stick butter 1/2 cup melted and cooled",
  "1 box spaghetti 16 oz box Barilla",
  "1 jar marinara sauce 24 oz jar of your favorite",
  "1 cup heavy whipping cream 240 ml cold",
  "Chicken breast 2 lbs Olive oil 2 tbsp Garlic 4 cloves Paprika 1 tsp"
];
test("a size or a second way of saying the amount isn't another ingredient", () => {
  const broken = "1 cup sugar 2 tbsp milk 1 tsp vanilla extract 2 large eggs";
  for (const l of SAID_TWICE) {
    assert.equal(looksRunTogether(l), false, l);
    // Nor when another line in the list really did run together.
    assert.deepEqual(splitRunTogether([broken, l]).slice(4), [l]);
  }
});

test("a size stays with its food inside a list that ran together", () => {
  const cases: [string, string[]][] = [
    ["1 can cream of chicken soup 10.5 oz can 2 cups cooked rice 1 lb chicken breast 1/8 tsp cloves", ["1 can cream of chicken soup 10.5 oz can", "2 cups cooked rice", "1 lb chicken breast", "1/8 tsp cloves"]],
    ["1 cup brown sugar 1 cup sugar 1 tsp garlic powder 2 cloves garlic", ["1 cup brown sugar", "1 cup sugar", "1 tsp garlic powder", "2 cloves garlic"]],
    ["1 can black beans 1 can corn 8 oz cream cheese 1 packet taco seasoning", ["1 can black beans", "1 can corn", "8 oz cream cheese", "1 packet taco seasoning"]],
    ["1 stick butter For the filling 16 oz cream cheese 1 cup sugar 2 eggs", ["1 stick butter", "For the filling", "16 oz cream cheese", "1 cup sugar", "2 eggs"]],
    ["1 lb beef 1 tsp cumin 3 garlic cloves 1 onion salt to taste", ["1 lb beef", "1 tsp cumin", "3 garlic cloves", "1 onion", "salt to taste"]],
    ["2 cups sugar 1 tsp vanilla 1 9-inch pie crust", ["2 cups sugar", "1 tsp vanilla", "1 9-inch pie crust"]],
    ["✅ 1 cup rice ✅ 2 cups water ✅ 1 tsp salt", ["1 cup rice", "2 cups water", "1 tsp salt"]],
    ["1 cup rice, 2 cups water, 1 tsp salt, 1 tbsp butter", ["1 cup rice", "2 cups water", "1 tsp salt", "1 tbsp butter"]],
    ["1 cup flour 2 eggs 1 tsp salt", ["1 cup flour", "2 eggs", "1 tsp salt"]],
  ];
  for (const [line, want] of cases) {
    assert.equal(looksRunTogether(line), true, line);
    assert.deepEqual(splitRunTogether([line], true), want);
  }
  for (const l of ["1 lb chicken, cut up, skin on", "2 cups stock, 1 more if needed, warm", "1 cup butter, 2 sticks, softened"]) assert.equal(looksRunTogether(l), false, l);
});

test("shopping from a recipe that ran together leaves nothing out", () => {
  const line = (text: string, group: string) => ({ ...parseIngredientLine(text, group)[0], text, group });
  const ingredients = [line(CHICKEN[1], "Marinade"), line(CHICKEN[3], "Coating"), line(CHICKEN[4], "Coating"), ...parseIngredientLine("2 lemons")];
  const recipe = { id: "r", title: "Chicken", ingredients, steps: [] } as unknown as Recipe;
  const fixed = { ...recipe, ingredients: splitIngredients(ingredients) } as Recipe;
  const view = { products: [], packages: [], staples: ["salt"], matches: [], list: [] } as unknown as KitchenView;
  const m = checkRecipe(recipe, view);
  assert.equal(m.need.length, checkRecipe(fixed, view).need.length);
  assert.ok(m.need.length > 15);
  const names = (r: Recipe) => planNeeds([{ meal: { times: 2, cooked_at: null }, recipe: r } as unknown as MealOnPlan], view).map((s) => `${s.ingredient.name} ${s.ingredient.qty}`);
  assert.deepEqual(names(recipe), names(fixed));
  const rows = recipeRows(m);
  assert.deepEqual(rows.map((r) => r.joined), [true, true, true, false]);
  assert.equal(rows.reduce((n, r) => n + r.items.length, 0), m.items.length);
  assert.equal(rows[3].items[0].ingredient.name, "lemons");
  assert.equal(allIngredients(fixed.ingredients), fixed.ingredients);
});
