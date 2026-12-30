/** Matching, recipe import, availability and receipt reading. Run: npm test */
import assert from "node:assert/strict";
import { test } from "node:test";
import { coreTokens, guessCategory, matchKey, matchProduct } from "../src/lib/match";
import { amountLabel, parseIngredientLine, parseIngredientList } from "../src/lib/ingredients";
import { minutesFromIso, pageImages, recipeFromHtml, recipeFromText } from "../src/lib/recipeImport";
import { bookCover, checkRecipe, rankRecipes, type KitchenView, type Recipe } from "../src/lib/recipes";
import { alreadyHave, booksFor, readRecipeFile } from "../src/lib/recipeFile";
import { findPlayButton, looksBlank, removePlayButton } from "../src/lib/playButton";
import { linkKey, needsPhoto, sameTitle, savedFrom } from "../src/lib/links";
import { parseReceipt } from "../src/lib/receipt";
import { checkUrl, isPublicAddress } from "../src/lib/server/fetchPage";
import { flattenLight, targetSize } from "../src/lib/imagePrep";
import { normalizedKey } from "../src/lib/normalize";
import type { Category, Package, Product, Unit } from "../src/lib/types";
import { unitKind } from "../src/lib/units";

const NOW = new Date("2026-12-27T18:00:00");
const prod = (name: string, category: Category, unit: Unit = "count", aliases: string[] = []): Product => ({
  id: normalizedKey(name), household_id: "h", name, normalized_key: normalizedKey(name), aliases, category,
  unit_kind: unitKind(unit), display_unit: unit, default_package_size: null, default_shelf_life_days: null, is_meat: category === "meat", created_at: "", updated_at: "",
});
const PRODUCTS = [
  prod("Boneless Chicken Breast", "meat", "oz"), prod("Chicken Thighs", "meat", "oz"), prod("Ground Beef", "meat", "lb"), prod("Raw Shrimp", "meat", "oz"),
  prod("Ribeye Steak", "meat", "oz"), prod("Garlic Powder", "seasoning"), prod("Smoked Paprika", "seasoning"), prod("Ground Cumin", "seasoning"),
  prod("Extra Virgin Olive Oil", "oil"), prod("Soy Sauce", "oil"), prod("Yellow Onion", "produce"), prod("Milk", "pantry"), prod("Butter", "pantry"),
  prod("Toilet Paper", "essentials"), prod("White Rice", "pantry"), prod("Shredded Cheddar Cheese", "pantry"), prod("Broccoli", "produce"), prod("Sugar", "pantry"),
];
const find = (n: string, source: "recipe" | "receipt" = "recipe", saved: Parameters<typeof matchProduct>[2] = []) =>
  matchProduct(n, PRODUCTS, saved, source).product?.name ?? null;

test("recipe ingredients match the right products", () => {
  const cases: [string, string | null][] = [
    ["boneless, skinless chicken breasts", "Boneless Chicken Breast"], ["chicken breast", "Boneless Chicken Breast"], ["chicken thighs", "Chicken Thighs"],
    ["lean ground beef", "Ground Beef"], ["large shrimp, peeled and deveined", "Raw Shrimp"], ["garlic powder", "Garlic Powder"], ["cumin", "Ground Cumin"], ["olive oil", "Extra Virgin Olive Oil"],
    ["low-sodium soy sauce", "Soy Sauce"], ["red onion", "Yellow Onion"], ["whole milk", "Milk"], ["unsalted butter", "Butter"], ["rice", "White Rice"], ["cheddar cheese", "Shredded Cheddar Cheese"],
    // must not match
    ["garlic", null], ["chicken broth", null], ["coconut milk", null], ["peanut butter", null], ["rice vinegar", null], ["brown sugar", null], ["beef broth", null], ["vegetable oil", null], ["cream cheese", null], ["onion powder", null], ["green onions", null], ["pork chops", null], ["fish sauce", null], ["buttermilk", null],
  ];
  for (const [n, want] of cases) assert.equal(find(n), want, n);
});

test("a saved correction always wins", () => {
  const saved = [{ source: "recipe" as const, raw_key: matchKey("red onion"), product_id: null }, { source: "receipt" as const, raw_key: matchKey("HRTG WHT 6PK"), product_id: "milk" }];
  assert.equal(find("red onion", "recipe", saved), null);
  assert.equal(find("HRTG WHT 6PK", "receipt", saved), "Milk");
});

test("ingredient lines", () => {
  const p = (l: string) => parseIngredientLine(l).map((i) => [i.qty, i.unit, i.name, i.optional]);
  assert.deepEqual(p("1 1/2 pounds boneless, skinless chicken breasts, cut into cubes"), [[1.5, "lb", "boneless, skinless chicken breasts", false]]);
  assert.deepEqual(p("½ cup low-sodium soy sauce"), [[0.5, "cup", "low-sodium soy sauce", false]]);
  assert.deepEqual(p("2½ cups all-purpose flour"), [[2.5, "cup", "all-purpose flour", false]]);
  assert.deepEqual(p("1 (15 ounce) can black beans, rinsed and drained"), [[1, "can", "black beans", false]]);
  assert.deepEqual(p("2 14.5-oz cans diced tomatoes"), [[2, "can", "diced tomatoes", false]]);
  assert.deepEqual(p("3 cloves garlic, minced"), [[3, "clove", "garlic", false]]);
  assert.deepEqual(p("2-3 tablespoons olive oil or butter"), [[3, "tbsp", "olive oil", false]]);
  assert.deepEqual(p("Salt and freshly ground black pepper to taste"), [[null, null, "salt", false], [null, null, "black pepper", false]]);
  assert.deepEqual(p("Chopped parsley, for garnish (optional)"), [[null, null, "Chopped parsley", true]]);
  assert.deepEqual(p("Juice of 1 lemon"), [[null, null, "lemon", false]]);
  assert.deepEqual(p("1 large yellow onion, diced"), [[1, null, "large yellow onion", false]]);
  assert.deepEqual(p("1-1/2 tsp. kosher salt"), [[1.5, "tsp", "kosher salt", false]]);
  assert.deepEqual(p("a pinch of cayenne"), [[1, "pinch", "cayenne", false]]);
  assert.equal(amountLabel({ qty: 1.5, unit: "lb" }), "1½ lb");
  assert.equal(amountLabel({ qty: 2, unit: "can" }), "2 cans");
  const g = parseIngredientList(["For the sauce:", "1 cup milk"]);
  assert.equal(g[0].group, "For the sauce");
});

const LD = (o: unknown) => `<html><head><script type="application/ld+json">${JSON.stringify(o)}</script></head><body></body></html>`;
test("imports structured recipe data", () => {
  const r = recipeFromHtml(
    LD({ "@graph": [{ "@type": "WebPage" }, { "@type": ["Recipe"], name: "Mom&#39;s Tacos", image: [{ url: "/taco.jpg" }], recipeYield: ["4", "4 servings"], prepTime: "PT10M", cookTime: "PT1H",
      recipeIngredient: ["1 lb ground beef", "8 taco shells"], recipeInstructions: [{ "@type": "HowToSection", name: "Cook", itemListElement: [{ "@type": "HowToStep", text: "Brown the <b>beef</b>." }, { "@type": "HowToStep", text: "Fill shells &amp; serve." }] }] }] }),
    "https://example.com/tacos"
  )!;
  assert.equal(r.title, "Mom's Tacos");
  assert.equal(r.image_url, "https://example.com/taco.jpg");
  assert.equal(r.servings, "4 servings");
  assert.equal(r.total_minutes, 70);
  assert.deepEqual(r.steps, ["Brown the beef.", "Fill shells & serve."]);
  assert.equal(r.ingredients.length, 2);
  assert.equal(recipeFromHtml("<html><body>No recipe</body></html>", null), null);
  assert.equal(minutesFromIso("P0DT0H25M"), 25);
});

test("reads pasted recipe text", () => {
  const r = recipeFromText("Weeknight Chili\nServes 6\n\nIngredients\n1 lb ground beef\n2 cans kidney beans\n\nDirections\n1. Brown the beef.\n2. Add beans and simmer.\n\nNotes\nFreezes well.")!;
  assert.equal(r.title, "Weeknight Chili");
  assert.equal(r.servings, "6");
  assert.equal(r.ingredients.length, 2);
  assert.deepEqual(r.steps, ["Brown the beef.", "Add beans and simmer."]);
});

const pkg = (p: string, quantity: number, unit: Unit, expires: string | null = null): Package => {
  const product = PRODUCTS.find((x) => x.name === p)!;
  return { id: p + quantity, household_id: "h", product_id: product.id, name: p, category: product.category, quantity, unit, original_quantity: quantity, expiration_date: expires, added_at: null, storage: null, source: null, barcode: null, photo_url: null, notes: null, added_by: null, created_at: "", updated_at: "" };
};
const rec = (title: string, lines: string[]): Recipe => ({ id: title, household_id: "h", title, source_url: null, image_url: null, servings: null, total_minutes: null, ingredients: parseIngredientList(lines), steps: [], notes: null, added_by: null, created_at: "", updated_at: "" });

test("what can I make: ready, short, missing, expiring first", () => {
  const v: KitchenView = {
    products: PRODUCTS, matches: [], staples: ["salt", "water", "black pepper"], now: NOW,
    packages: [pkg("Boneless Chicken Breast", 24, "oz", "2027-05-01"), pkg("Ground Beef", 0.5, "lb", "2027-05-01"), pkg("Broccoli", 1, "count", "2026-12-30"), pkg("Soy Sauce", 1, "count"), pkg("White Rice", 1, "count"), pkg("Yellow Onion", 2, "count", "2026-12-01")],
    list: [{ product_id: null, item_name: "Limes", checked: false }],
  };
  const stir = checkRecipe(rec("Stir fry", ["1 lb chicken breast", "1 head broccoli", "1/4 cup soy sauce", "2 cups rice", "Salt and pepper"]), v);
  assert.equal(stir.label, "Ready to make");
  assert.deepEqual(stir.useSoon.map((p) => p.name), ["Broccoli"]);
  const party = checkRecipe(rec("Party", ["2 heads broccoli"]), v).items[0];
  assert.deepEqual([party.status, party.detail, party.shortBy], ["low", "Only 1 on hand", 1]);
  assert.equal(checkRecipe(rec("A bit more", ["1 1/4 heads broccoli"]), v).label, "Ready to make");
  const beef = checkRecipe(rec("Burgers", ["1 lb ground beef", "1 onion", "1 lime"]), v);
  assert.deepEqual(beef.items.map((i) => i.status), ["low", "missing", "missing"]);
  assert.equal(beef.items[1].detail, "What you have is past its date");
  assert.equal(beef.items[2].onList, true);
  assert.equal(beef.label, "Missing 3 items");
  const ranked = rankRecipes([rec("Burgers", ["1 lb ground beef", "1 onion"]), rec("Plain chicken", ["8 oz chicken breast"]), rec("Chicken broccoli", ["8 oz chicken breast", "1 head broccoli"])], v);
  assert.deepEqual(ranked.map((r) => r.recipe.title), ["Chicken broccoli", "Plain chicken", "Burgers"]);
});

test("Kroger-style receipt", () => {
  const items = parseReceipt(`KROGER
1234 MAIN ST
Your cashier was CHEC 502
1.87 lb @ 4.99 /lb
WT KRO BNLS CHKN BRST   9.33 F
KRO GRND BEEF 80/20     5.99 F
2 @ 2.49
KRO 2% MLK              4.98 F
SC KROGER SAVINGS       1.00-
SHRD CHDR CHS 8 OZ      2.50 F
YLW ONION               0.99 F
CHRMN TLT PPR 12 CT    14.99 T
BRCLI CRWNS             1.79 F
TAX                     1.20
**** BALANCE           41.57
VISA                   41.57`);
  const got = items.map((i) => [i.name, i.count, i.size, i.unit]);
  assert.equal(items.length, 7, JSON.stringify(got));
  assert.deepEqual(got[0].slice(1), [1, 1.87, "lb"]);
  assert.equal(find(items[0].raw, "receipt"), "Boneless Chicken Breast");
  assert.equal(find(items[1].raw, "receipt"), "Ground Beef");
  assert.equal(items[2].count, 2);
  assert.equal(find(items[2].raw, "receipt"), "Milk");
  assert.equal(find(items[3].raw, "receipt"), "Shredded Cheddar Cheese");
  assert.equal(find(items[4].raw, "receipt"), "Yellow Onion");
  assert.equal(find(items[5].raw, "receipt"), "Toilet Paper");
  assert.equal(find(items[6].raw, "receipt"), "Broccoli");
});

test("digital receipt with details under the item", () => {
  const items = parseReceipt("Items (3)\nKroger® Boneless Skinless Chicken Breasts\nQty: 2\n$11.98\nFresh Limes\nQty: 4\n$1.00\nSimple Truth Organic® Baby Spinach 5 oz\n$3.49\nSubtotal $16.47");
  assert.deepEqual(items.map((i) => [i.count, i.size, i.unit]), [[2, null, null], [4, null, null], [1, 5, "oz"]]);
  assert.equal(find(items[0].raw, "receipt"), "Boneless Chicken Breast");
});

test("category guesses", () => {
  const cases: [string, Category][] = [["chicken broth", "pantry"], ["garlic powder", "seasoning"], ["pork chops", "meat"], ["limes", "produce"], ["tomato sauce", "oil"], ["paper towels", "essentials"], ["bell pepper", "produce"], ["sesame oil", "oil"], ["taco shells", "other"]];
  for (const [n, c] of cases) assert.equal(guessCategory(n), c, n);
  assert.deepEqual(coreTokens("boneless skinless chicken breasts"), ["chicken", "breast"]);
});

test("links can only reach public websites", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.1.1", "172.20.0.1", "169.254.169.254", "0.0.0.0", "100.64.1.1", "::1", "::", "::ffff:10.0.0.1", "::ffff:7f00:1", "fe80::1", "fd00::1", "64:ff9b::a00:1", "2002:a00:1::", "2001:db8::1", "2001:0:1::"])
    assert.equal(isPublicAddress(ip), false, ip);
  for (const ip of ["8.8.8.8", "151.101.1.1", "2606:4700::6810:84e5", "2a04:4e42::81"]) assert.equal(isPublicAddress(ip), true, ip);
  for (const u of ["file:///etc/passwd", "http://localhost/x", "http://127.0.0.1/", "http://[::1]/", "http://2130706433/", "http://0x7f.1/", "https://a.com:8080/", "https://user:pw@a.com/", "http://metadata.internal/", "javascript:alert(1)", "not a link"])
    assert.throws(() => checkUrl(u), Error, u);
  assert.equal(checkUrl("www.example.com/r#top").toString(), "https://www.example.com/r");
});

test("photo prep keeps text dark and shadows light", () => {
  const w = 200;
  const h = 100;
  const g = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y * w + x] = (x % 20 === 0 && y % 10 < 6 ? 40 : 230) * (x < 100 ? 0.4 : 1);
  const out = flattenLight(g, w, h);
  assert.ok(out[50 * w + 45] > 200, "paper in shadow turns light");
  assert.ok(out[50 * w + 40] < 60, "ink in shadow stays dark");
  assert.deepEqual(targetSize(3024, 4032), { w: 1500, h: 2000 });
});

test("a file of recipes is read with its sections, link, cookbook and photo", () => {
  const [r, plain] = readRecipeFile(
    JSON.stringify({
      recipes: [
        { title: " Chalupa ", cookbooks: ["Aldi Dinner"], source_url: "https://example.com/a", servings: 4, total_minutes: "22", ingredients: [{ group: "Dough", lines: ["120 g flour"] }, "salt and pepper"], steps: ["Mix", " "], notes: "Mine", photo: "data:image/jpeg;base64,AAAA" },
        { title: "Plain", source_url: "javascript:alert(1)", photo: "https://example.com/x.jpg" },
        { cookbooks: ["No title"] },
      ],
    })
  );
  assert.equal(r.title, "Chalupa");
  assert.equal(r.servings, "4");
  assert.equal(r.total_minutes, 22);
  assert.equal(r.ingredients[0].group, "Dough");
  assert.equal(r.ingredients[0].text, "120 g flour");
  assert.equal(r.ingredients.length, 3);
  assert.deepEqual(r.steps, ["Mix"]);
  assert.ok(r.photo);
  assert.equal(plain.source_url, null);
  assert.equal(plain.photo, null);
  assert.throws(() => readRecipeFile("nope"));
  assert.throws(() => readRecipeFile("{}"));
  assert.deepEqual(booksFor(r, [{ id: "1", name: "ALDI Dinner" }, { id: "2", name: "Brekky" }]), ["1"]);
  assert.ok(alreadyHave(r, [{ title: "chalupa", source_url: null }]));
  assert.ok(!alreadyHave(r, [{ title: "Chalupa Bowl", source_url: null }]));
  assert.ok(alreadyHave(r, [{ title: "Chalupa Bowl", source_url: "http://www.example.com/a/?utm_source=x" }]));
});

test("a cookbook's cover is a pinned recipe's photo, then the best rated, then the newest", () => {
  const rec = (id: string, image_url: string | null, created_at: string, more: Partial<Recipe> = {}) => ({ id, image_url, created_at, title: id, ...more }) as Recipe;
  const entries = ["a", "b", "c", "d"].map((recipe_id) => ({ cookbook_id: "x", recipe_id, household_id: "h" }));
  const a = rec("a", "a.jpg", "2026-01-01"), b = rec("b", "b.jpg", "2026-01-02"), c = rec("c", null, "2026-01-03", { pinned: true });
  assert.equal(bookCover("x", entries, [a, b, c])?.id, "b");
  assert.equal(bookCover("x", entries, [{ ...a, rating: 5 }, b, c])?.id, "a");
  assert.equal(bookCover("x", entries, [{ ...a, rating: 5 }, { ...b, pinned: true }, c])?.id, "b");
  assert.equal(bookCover("y", entries, [a, b, c]), null);
});

const IG = (caption: string, extra = "") => `<html><head><title>Cook on Instagram: &quot;${caption}&quot;</title>
<meta property="og:title" content="Cook on Instagram: &quot;${caption}&quot;" />
<meta property="og:image" content="https://scontent.cdninstagram.com/v/a.jpg?x=1&amp;y=2" />
<meta property="og:description" content="1,204 likes, 33 comments - cook on May 1, 2026: &quot;${caption.slice(0, 40)}" /></head><body>${extra}</body></html>`;

test("an Instagram caption becomes a recipe, without the comments", () => {
  const url = "https://www.instagram.com/reel/abc";
  const comments = "<div>Ingredients</div><div>1 cup x</div><div>2 cups y</div><div>3 cups z</div><div>Method</div><div>This looks so good I am making it tonight</div>";
  const r = recipeFromHtml(IG("Crispy Chicken Tacos 🌮🔥 The best ones!\n\nFollow @cook for more\n\n🛒 INGREDIENTS (makes 4):\n- 1 lb chicken\n• 2 tbsp olive oil\nFor the sauce:\n1/2 cup sour cream\nsalt\n\n👩‍🍳 Method 👇\n1. Season the chicken and cook it through.\n2. Fill the tacos.\n\n#tacos #dinner", comments), url)!;
  assert.equal(r.title, "Crispy Chicken Tacos 🌮🔥 The best ones!");
  assert.equal(r.source_url, url);
  assert.equal(r.image_url, "https://scontent.cdninstagram.com/v/a.jpg?x=1&y=2");
  assert.deepEqual(r.ingredients.map((i) => i.text), ["1 lb chicken", "2 tbsp olive oil", "1/2 cup sour cream", "salt"]);
  assert.equal(r.ingredients[2].group, "For the sauce");
  assert.deepEqual(r.steps, ["Season the chicken and cook it through.", "Fill the tacos."]);
});

test("an Instagram caption without headings, and one without a recipe", () => {
  const url = "https://www.instagram.com/p/abc/";
  const r = recipeFromHtml(IG("Easy lasagna soup\nMy kids ask for this one.\n450 calories | 40g protein\n38g protein per bowl\n1 lb ground beef\n4 cups broth\n8 oz noodles\nBrown the beef in a large pot over medium heat, then drain off most of the fat.\nAdd the rest and simmer for 15 minutes."), url)!;
  assert.equal(r.title, "Easy lasagna soup");
  assert.equal(r.ingredients.length, 3);
  assert.equal(r.steps.length, 2);
  assert.equal(recipeFromHtml(IG("Comment TACO and I’ll send you the recipe!"), url), null);
});

test("Instagram's play button comes off, and other photos are left alone", () => {
  const w = 400, h = 400;
  const plain = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = 120 + 50 * Math.sin(x / 9) * Math.cos(y / 11);
    plain.set([v + 30, v, v * 0.6, 255], (y * w + x) * 4);
  }
  const c = 199.5, r = w * 0.1392;
  const drawn = plain.slice();
  const triangle = (x: number, y: number) => x > c - 17 && x < c + 22 && Math.abs(y - c) < (c + 22 - x) * 0.56;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (Math.hypot(x - c, y - c) > r) continue;
    for (let k = 0; k < 3; k++) drawn[i + k] = triangle(x, y) ? 255 : plain[i + k] * 0.6;
  }
  assert.ok(Math.abs(findPlayButton({ data: drawn, width: w, height: h })! - r) < 3);
  assert.ok(removePlayButton({ data: drawn, width: w, height: h }));
  let off = 0, n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = Math.hypot(x - c, y - c);
    if (d > r + 6 || Math.abs(d - r) < 5 || (Math.abs(x - c) < 30 && Math.abs(y - c) < 30)) continue;
    off = Math.max(off, Math.abs(drawn[(y * w + x) * 4 + 1] - plain[(y * w + x) * 4 + 1]));
    n++;
  }
  assert.ok(n > 3000 && off <= 2, `off by ${off}`);
  assert.equal(findPlayButton({ data: drawn, width: w, height: h }), null);
  // On a dark picture the circle's edge can't be seen.
  const dark = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) dark.set(triangle(x, y) ? [255, 255, 255, 255] : [6, 4, 4, 255], (y * w + x) * 4);
  assert.ok(removePlayButton({ data: dark, width: w, height: h }));
  assert.ok(dark[(200 * w + 200) * 4] < 40);
  assert.equal(removePlayButton({ data: plain, width: w, height: h }), false);
});

test("the same recipe link is noticed however it was copied", () => {
  const same = (a: string, b: string) => assert.equal(linkKey(a), linkKey(b), `${a} and ${b}`);
  const differ = (a: string, b: string) => assert.notEqual(linkKey(a), linkKey(b), `${a} and ${b}`);
  same("https://www.instagram.com/reel/DX9ST_cz-EL", "https://instagram.com/reels/DX9ST_cz-EL/?igsh=abc==");
  same("https://www.instagram.com/some.cook/reel/DX9ST_cz-EL/", "instagram.com/p/DX9ST_cz-EL");
  differ("https://www.instagram.com/reel/DX9ST_cz-EL", "https://www.instagram.com/reel/DX9ST_cz-El");
  same("https://www.example.com/best-tacos/", "http://example.com/best-tacos?utm_source=pin&fbclid=1#recipe");
  same("https://example.com/best-tacos/print/", "https://m.example.com/best-tacos/amp");
  differ("https://example.com/?p=12", "https://example.com/?p=13");
  same("https://youtu.be/abc123?si=x", "https://www.youtube.com/watch?v=abc123&t=30");
  assert.equal(linkKey("https://www.instagram.com/"), null);
  assert.equal(linkKey(""), null);
  assert.equal(linkKey("not a link"), null);
  assert.equal(savedFrom("https://example.com/a", [{ source_url: null }, { source_url: "https://www.example.com/a/" }])?.source_url, "https://www.example.com/a/");
  assert.equal(savedFrom("", [{ source_url: null }]), null);
  assert.ok(sameTitle("Taco Bowls!", "taco  bowls 🌮"));
  assert.ok(!sameTitle("🌮", "🍕"));
});

test("a page's pictures are tried best first, without logos and tiny ones", () => {
  const html = `<html><head><meta property="og:image" content="https://a.com/share.jpg"><meta name="twitter:image" content="https://a.com/share.jpg">
<script type="application/ld+json">{"@type":"Recipe","name":"Tacos","image":[{"url":"https://a.com/one.jpg"},"https://a.com/two.jpg"],"recipeIngredient":["1 egg"]}</script></head><body>
<img src="/logo.png" width="800"><article><img src="data:image/gif;base64,xx" data-src="/pot.jpg" alt="Tacos in a pot"><img src="/tiny.jpg" width="80" height="80">
<img src="/s.jpg" srcset="/s.jpg 300w, /big.jpg 1200w, /huge.jpg 4000w" width="600"><img src="/author.jpg" alt="Me"></article></body></html>`;
  assert.deepEqual(pageImages(html, "https://a.com/tacos", "https://a.com/two.jpg"), ["https://a.com/two.jpg", "https://a.com/one.jpg", "https://a.com/share.jpg", "https://a.com/pot.jpg", "https://a.com/big.jpg"]);
  assert.deepEqual(pageImages(IG("hi", '<img src="https://x.com/someone.jpg" width="600">'), "https://www.instagram.com/p/abc/"), ["https://scontent.cdninstagram.com/v/a.jpg?x=1&y=2"]);
  assert.deepEqual(pageImages("<html></html>", "https://a.com/x"), []);
});

test("recipes that still need a photo, and pictures that are just a color", () => {
  assert.ok(needsPhoto({ image_url: null }));
  assert.ok(needsPhoto({ image_url: "https://a.com/x.jpg" }));
  assert.ok(!needsPhoto({ image_url: "https://p.supabase.co/storage/v1/object/public/item-photos/h/recipe-1.jpg" }));
  const flat = new Uint8ClampedArray(300 * 200 * 4).fill(240);
  assert.ok(looksBlank({ data: flat, width: 300, height: 200 }));
  for (let i = 0; i < flat.length / 2; i++) flat[i] = 90;
  assert.ok(!looksBlank({ data: flat, width: 300, height: 200 }));
});
