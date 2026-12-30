import assert from "node:assert/strict";
import { test } from "node:test";
import { parseIngredientLine } from "../src/lib/ingredients";
import { ingredientStatus } from "../src/lib/recipes";
import { convertAmount, readAmount, shopItem, shopRows, showRow, typedItem } from "../src/lib/shopName";

const row = (...lines: string[]) => shopRows(lines.flatMap((l) => parseIngredientLine(l)).map((ingredient) => ({ ingredient, product: null })));
const one = (line: string) => row(line).map((r) => `${r.title} | ${r.quantityText ?? ""}`)[0];

test("a recipe line becomes a plain product name, with the rest in small print", () => {
  const want: [string, string][] = [
    ["2 tablespoons finely chopped fresh parsley leaves", "Fresh Parsley | 2 tbsp · finely chopped"],
    ["600 g Raw Boneless Skinless Chicken Thighs, cut into cubes", "Boneless Skinless Chicken Thighs | 600 g"],
    ["1 whole head garlic, cloves broken apart", "Garlic | 1"],
    ["1 cup shredded cheddar cheese", "Shredded Cheddar Cheese | 1 cup"],
    ["1/4 cup chopped scallions", "Green Onions | ¼ cup · chopped"],
    ["500 g beef mince", "Ground Beef | 500 g · recipe says beef mince"],
    ["Zest of 1/2 lemon", "Lemon | 1 · for the zest"],
    ["Smooth ricotta 375 g", "Smooth Ricotta | 375 g"],
    ["2 large eggs", "Large Eggs | 2"],
  ];
  for (const [line, out] of want) assert.equal(one(line), out, line);
});

test("chicken or vegetable broth is broth, not chicken", () => {
  const [i] = parseIngredientLine("2 cups chicken or vegetable broth");
  assert.equal(shopItem(i).title, "Chicken Broth");
});

test("the same food goes on once, with its amounts together", () => {
  assert.deepEqual(row("1 onion", "2 onions, diced").map((r) => r.quantityText?.split(" · ")[0]), ["3"]);
  assert.equal(row("200 g butter", "1 cup butter")[0].quantityText, "200 g + 1 cup");
});

test("amounts turn into US or metric ones", () => {
  const us: [string, string][] = [["500 g", "1.1 lb"], ["1 kg", "2.2 lb"], ["100 g", "3½ oz"], ["250 ml", "8½ fl oz"], ["1 l", "34 fl oz"], ["15 ml", "1 tbsp"]];
  for (const [a, b] of us) assert.equal(convertAmount(a, "Beef", "us"), b, a);
  assert.equal(convertAmount("1 lb", "Ground Beef", "metric"), "450 g");
  assert.equal(convertAmount("1 cup", "Milk", "metric"), "235 ml");
  assert.equal(convertAmount("1 cup", "All-Purpose Flour", "metric")?.endsWith(" g"), true);
  // Already in those units, or nothing to go by.
  for (const [a, food, to] of [["2 lb", "Beef", "us"], ["500 g", "Beef", "metric"], ["3 cloves", "Garlic", "metric"], ["2 cans", "Black Beans", "metric"], ["1 tsp", "Salt", "metric"], ["1 cup", "Spinach", "metric"], ["3", "Onions", "us"], ["500 g", "Beef", "original"]] as const)
    assert.equal(convertAmount(a, food, to), null, a);
});

test("a converted amount keeps the recipe's own beside it", () => {
  const l = { item_name: "Ground Beef", quantity_text: "500 g · recipe says beef mince", source: "recipe" };
  assert.deepEqual(showRow(l, "us"), { title: "Ground Beef", amount: "1.1 lb", small: "1.1 lb (500 g) · recipe says beef mince" });
  assert.equal(showRow(l, "original").small, "500 g · recipe says beef mince");
  // Added before names were tidied.
  assert.equal(showRow({ item_name: "Finely Chopped Fresh Parsley Leaves", quantity_text: "2 tbsp", source: "recipe" }, "us").title, "Fresh Parsley");
  assert.deepEqual(showRow({ item_name: "Smooth Ricotta 375 G", quantity_text: null, source: "recipe" }, "us"), { title: "Smooth Ricotta", amount: "13 oz", small: "13 oz (375 g)" });
  // Someone's own words stay as typed.
  assert.equal(showRow({ item_name: "Large chopped things", quantity_text: null, source: "manual" }, "us").title, "Large chopped things");
});

test("typing an amount in front of a food keeps the food as the name", () => {
  const t = (s: string) => typedItem(s, parseIngredientLine(s));
  assert.deepEqual(t("2 lbs ground beef"), { name: "Ground Beef", quantityText: "2 lb", sure: true });
  assert.equal(t("2% milk"), null);
  assert.equal(t("7 up")?.sure, false);
  assert.equal(t("paper towels"), null);
});

test("amounts are read with fractions", () => {
  assert.deepEqual(readAmount("1½ lb"), { n: 1.5, unit: "lb", rest: "" });
  assert.equal(readAmount("½ cup")?.n, 0.5);
  assert.equal(readAmount("for the zest"), null);
});

test("what was just added counts as on the list", () => {
  for (const line of ["2 tablespoons finely chopped fresh parsley leaves", "500 g beef mince", "1/4 cup chopped scallions", "Zest of 1/2 lemon", "2 cups chicken or vegetable broth", "3 garlic cloves, minced"]) {
    const [ing] = parseIngredientLine(line);
    const [r] = row(line);
    const v = { products: [], packages: [], matches: [], staples: [], list: [{ product_id: null, item_name: r.title, checked: false }] };
    assert.equal(ingredientStatus(ing, v).onList, true, line);
  }
});
