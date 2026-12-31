/** Recipes sent from Facebook's share button, read from made-up screenshots. Run: npm test */
import assert from "node:assert/strict";
import { test } from "node:test";
import { captionFromScreens, creatorIn, cutShort, isFacebook, onlyLink, postLinkIn, postSite, recipeFromCaptionText, recipeSiteIn, searchFor } from "../src/lib/sharedRecipe";
import { linkKey } from "../src/lib/links";

const LINK = "https://www.facebook.com/share/r/abc123/?mibextid=xyz";
const read = (...s: string[]) => recipeFromCaptionText(captionFromScreens(s));
// "Salt and pepper" is two ingredients on one line.
const ings = (r: ReturnType<typeof read>) => Array.from(new Set(r?.ingredients.map((i) => i.text)));

test("Facebook links are known by their address, look-alikes aren't", () => {
  for (const l of [LINK, "facebook.com/reel/123", "https://m.facebook.com/story.php?story_fbid=1&id=2", "https://fb.watch/abc/"]) assert.equal(isFacebook(l), true, l);
  for (const l of ["https://notfacebook.com/a", "https://facebook.com.example.com/", "https://example.com/?u=facebook.com", "", "javascript:facebook.com"]) assert.equal(isFacebook(l), false, l);
});

const REEL = `9:41 5G 87
Reels
Made Up Kitchen · Follow
Creamy Lemon Chicken Orzo 🍋
The coziest one-pan dinner you will make all
winter long.
🛒 INGREDIENTS 🛒
1.5 lbs boneless skinless chicken thighs, cut
into bite size pieces
2 tbsp olive oil
1 cup dry orzo
2 1/2 cups chicken broth
1/2 cup heavy cream
1/2 cup grated parmesan, plus a little extra
for the top
Juice of 1 lemon
Salt and pepper
👩‍🍳 DIRECTIONS 👇
1. Season the chicken and brown it in the oil
for 6 minutes.
2. Stir in the orzo and broth. Simmer covered for
10 minutes.
3. Add the cream, parmesan and lemon.
#onepan #dinner #orzo
See less
Like Comment Share
12K likes 340 comments
Original audio · Made Up Kitchen`;

test("a reel's caption: buttons and counts go, wrapped lines join, emoji headings work", () => {
  const r = read(REEL)!;
  assert.match(r.title, /^Creamy Lemon Chicken Orzo/);
  assert.deepEqual(ings(r), [
    "1.5 lbs boneless skinless chicken thighs, cut into bite size pieces", "2 tbsp olive oil", "1 cup dry orzo", "2 1/2 cups chicken broth", "1/2 cup heavy cream",
    "1/2 cup grated parmesan, plus a little extra for the top", "Juice of 1 lemon", "Salt and pepper",
  ]);
  assert.deepEqual(r.steps, ["Season the chicken and brown it in the oil for 6 minutes.", "Stir in the orzo and broth. Simmer covered for 10 minutes.", "Add the cream, parmesan and lemon."]);
});

test("two screenshots of one long caption don't repeat the lines on both", () => {
  const a = `2:15\nGrandma Test\nDecember 28 at 4:05 PM · 🌐\nMade Up Beef Chili\nIngredients:\n2 lbs ground beef\n1 onion, diced\n2 cans kidney beans\n1 can crushed tomatoes`;
  const b = `2:15\n1 onion, diced\n2 cans kidney beans\n1 can crushed tomatoes\n2 tbsp chili powder\nInstructions:\nBrown the beef with the onion.\nAdd everything else and simmer for\n45 minutes.\nLike Comment Share\nAll reactions:\nPat Example and 1.2K others\nMost relevant\nSam Sample\n2 cups of sugar in mine, delicious`;
  const r = read(a, b)!;
  assert.equal(r.title, "Made Up Beef Chili");
  assert.deepEqual(ings(r), ["2 lbs ground beef", "1 onion, diced", "2 cans kidney beans", "1 can crushed tomatoes", "2 tbsp chili powder"]);
  assert.deepEqual(r.steps, ["Brown the beef with the onion.", "Add everything else and simmer for 45 minutes."]);
});

test("a step that wraps at a number isn't taken for a new one", () => {
  const r = read("Sheet Pan Test Potatoes\nIngredients\n2 lbs potatoes\n3 tbsp butter\n1 tsp salt\nMethod\nSpread the potatoes out on the pan and bake at\n425 degrees for 35 minutes until crisp.\nServe hot.")!;
  assert.deepEqual(r.steps, ["Spread the potatoes out on the pan and bake at 425 degrees for 35 minutes until crisp.", "Serve hot."]);
});

test("a caption with no recipe, and a screenshot of something else, give nothing", () => {
  assert.equal(read("9:41\nMade Up Kitchen · Follow\nComment RECIPE and I will send it to you!\nSee less\nLike Comment Share"), null);
  assert.equal(read("9:41\nMessages\nMom\nSee you at 6\nOK love you"), null);
  assert.equal(read(""), null);
});

test("pasted captions: plain ones read as before, emoji headings now land in the right place", () => {
  const plain = recipeFromCaptionText("Test Pancakes\nServes 4\nIngredients\n2 cups flour\n2 eggs\nDirections\n1. Mix.\n2. Fry until golden.")!;
  assert.equal(plain.servings, "4");
  assert.deepEqual(plain.steps, ["Mix.", "Fry until golden."]);
  const emoji = recipeFromCaptionText("Test Dip 🔥\n✨ INGREDIENTS ✨\n8 oz cream cheese\n1 cup salsa\n1 cup cheddar\n🔥 INSTRUCTIONS 🔥\nMix and bake for 20 minutes.")!;
  assert.deepEqual(ings(emoji), ["8 oz cream cheese", "1 cup salsa", "1 cup cheddar"]);
  assert.deepEqual(emoji.steps, ["Mix and bake for 20 minutes."]);
});

test("a Facebook link is the same one with or without the app's own tail", () => {
  assert.equal(linkKey(LINK), linkKey("https://m.facebook.com/share/r/abc123"));
  assert.notEqual(linkKey(LINK), linkKey("https://www.facebook.com/share/r/other"));
});

test("a caption that only points to a recipe page gives that page's address", () => {
  assert.equal(recipeSiteIn("The best soup!\nFull recipe: www.example.com/best-soup."), "https://www.example.com/best-soup");
  assert.equal(recipeSiteIn("Get it at https://example.com/recipes/soup?utm=1 now"), "https://example.com/recipes/soup");
  for (const t of ["example.com", "facebook.com/share/r/abc", "1/2 cup sugar", "Follow on instagram.com/cook", "350°F/180°C"]) assert.equal(recipeSiteIn(t), null, t);
});

test("slips the photo reader makes are put right, real words are left alone", () => {
  const r = read("Slip Test Stew\nINGREDIENTS\n1.5 Ibs beef\n2 tbsp olive oll\nl cup broth\nI large onion\n1 Ib carrots\nDIRECTIONS\n1. Cook it all.\n2. Roll up and serve.\n#stew #dinner")!;
  assert.deepEqual(ings(r), ["1.5 lbs beef", "2 tbsp olive oil", "1 cup broth", "1 large onion", "1 lb carrots"]);
  assert.deepEqual(r.steps, ["Cook it all.", "Roll up and serve."]);
});

const PASTE = "Lemon Orzo 🍋\n🛒 INGREDIENTS\n1.5 lbs chicken thighs\n2 tbsp olive oil\n1 cup orzo\n2 1/2 cups broth\nDIRECTIONS\n1. Brown the chicken for 6 minutes.\n2. Add the orzo and broth.\n3. Simmer for 10 minutes.";
const check = (text: string, title = /^Lemon Orzo/) => {
  const r = recipeFromCaptionText(text)!;
  assert.ok(r, text);
  assert.match(r.title, title);
  assert.deepEqual(ings(r), ["1.5 lbs chicken thighs", "2 tbsp olive oil", "1 cup orzo", "2 1/2 cups broth"]);
  assert.deepEqual(r.steps, ["Brown the chicken for 6 minutes.", "Add the orzo and broth.", "Simmer for 10 minutes."]);
};

test("a link copied with the words is never the name, an ingredient or a step", () => {
  for (const l of [LINK, "https://www.instagram.com/reel/AbC/?igsh=1", "https://www.example.com/lemon-orzo", "www.example.com/lemon-orzo"]) {
    check(`${l}\n${PASTE}`);
    check(`${PASTE}\n${l}`);
    const r = recipeFromCaptionText(`Lemon Orzo\nIngredients\n1 cup orzo\n2 cups broth\n${l}`)!;
    assert.deepEqual(ings(r), ["1 cup orzo", "2 cups broth"]);
  }
  check(PASTE.replace("🍋", `🍋 ${LINK}`));
  assert.equal(postLinkIn(`${PASTE}\n${LINK}`), LINK);
  assert.equal(postLinkIn(`${PASTE}\nhttps://www.example.com/lemon-orzo`), null);
});

test("the page's name above a caption isn't the recipe's name, and real names stay", () => {
  for (const n of ["Made Up Kitchen", "@madeup.kitchen", "made_up_kitchen", "Cooking With Test", "Made Up Kitchen · Follow", "Made Up Kitchen\nDecember 28 at 4:05 PM · 🌐"]) check(`${n}\n${PASTE}`);
  for (const n of ["Chef Salad", "Chicken Kitchen Sink Soup", "Meatloaf", "Tomato Soup For Cooks"]) assert.equal(recipeFromCaptionText(`${n}\nIngredients\n1 cup water\n2 cups rice\nMethod\n1. Cook it all.`)!.title, n);
});

test("captions that lost every line break are laid out again", () => {
  check(PASTE.replace(/\n/g, " "));
  check(PASTE.replace(/\n/g, " ") + " #dinner #orzo");
  check(PASTE.replace("🛒 INGREDIENTS", "Ingredients:").replace("DIRECTIONS", "Method:").replace(/\n/g, " "));
  check(PASTE.replace("DIRECTIONS\n", "").replace(/\n/g, " "));
  check(PASTE.replace("🛒 INGREDIENTS\n", "").replace(/\n/g, " "));
  check(PASTE.replace(/\n/g, "\r\n"));
});

test("long ordinary lines and stories aren't pulled apart", () => {
  const story = "My grandmother made this with simple ingredients you already have, and her method never failed us in 40 years of Sunday dinners at the lake.";
  assert.equal(recipeFromCaptionText(story), null);
  const r = recipeFromCaptionText(`Test Stew\n${story}\nIngredients\n2 lbs beef\n1 cup broth\nDirections\n1. Brown the beef in a heavy pan for 10 minutes, then add the broth, cover it and let it simmer until it is tender, about 2 hours.`)!;
  assert.equal(r.title, "Test Stew");
  assert.equal(r.steps.length, 1);
  assert.deepEqual(ings(r), ["2 lbs beef", "1 cup broth"]);
});

test("only a link is taken as a link", () => {
  assert.equal(onlyLink(` ${LINK} `), LINK);
  assert.equal(onlyLink(`Look at this! ${LINK}`), LINK);
  assert.equal(onlyLink("www.example.com/soup"), "https://www.example.com/soup");
  assert.equal(onlyLink("example.com/soup"), "https://example.com/soup");
  for (const t of ["Soup", "salt.pepper", "1/2 cup sugar", "a@b.com", "", `${PASTE}\n${LINK}`, "javascript:alert(1)", "https://user:pass@example.com/a"]) assert.equal(onlyLink(t), null, t);
  assert.deepEqual([LINK, "https://www.instagram.com/p/x/", "https://youtu.be/x", "https://example.com/a", null].map(postSite), ["Facebook", "Instagram", "YouTube", null, null]);
});

test("the creator comes only from the line beside Follow", () => {
  assert.equal(creatorIn([REEL]), "Made Up Kitchen");
  assert.equal(creatorIn(["9:41\nChef Test Example • Following\nSoup"]), "Chef Test Example");
  for (const t of ["9:41\nReels\nFollow\nSoup\nIngredients", "Soup\nIngredients\n1 cup water", "Made Up Kitchen\nSoup", "Soup\nIngredients\nFor more, follow"]) assert.equal(creatorIn([t]), null, t);
});

test("a caption with no recipe becomes a plain web search, and a cut one is noticed", () => {
  assert.equal(decodeURIComponent(searchFor("Crispy Lemon Test Potatoes 🍋\nComment RECIPE", "Made Up Kitchen").split("q=")[1]), "Made Up Kitchen Crispy Lemon Test Potatoes recipe");
  assert.equal(cutShort("Orzo\n1 cup orzo\n2 tbsp… See more"), true);
  assert.equal(cutShort("Follow for more"), false);
  assert.deepEqual(ings(recipeFromCaptionText("Orzo\nIngredients\n1 cup orzo\n2 cups broth… See more")!), ["1 cup orzo", "2 cups broth"]);
});

const BODY = "Ingredients\n1 lb pasta\n1 cup milk\nDirections\n1. Cook.";
test("a dish that sounds like a page keeps its name, whatever line comes under it", () => {
  const dishes = ["Chef Salad", "Chef John's Chili", "Chef's Kiss Meatballs", "Overnight Breakfast Bakes", "Mini Pizza Bakes", "Egg Bakes", "Game Day Eats", "Snack Board Party Foods", "Copycat Panda Kitchen", "The Best Sheet Pan Bakes", "The Best Chicken Recipes", "Chicken From My Kitchen", "B.L.T.", "Easy To Follow Bread", "5 Ingredient Chili", "7-Layer Dip"];
  const under = ["Crisp, fresh and ready in ten", "Serves 4", "30 mins", "Easy Weeknight Dinner", "The easiest recipe to follow", "Please like and follow", "So good!"];
  for (const d of dishes) {
    for (const u of under) {
      const r = recipeFromCaptionText(`${d}\n${u}\n${BODY}`)!;
      assert.equal(r.title, d, `${d} / ${u}`);
      assert.deepEqual(ings(r), ["1 lb pasta", "1 cup milk"]);
    }
    if (/^\d/.test(d)) continue;
    assert.equal(read(`9:41\nReels\n${d}\nDon't forget to follow\n${BODY}`)!.title, d);
    assert.equal(read(`9:41\nMade Up Page · Follow\n${d}\n30 mins\n${BODY}`)!.title, d);
  }
  for (const page of ["Sam Example Cooks", "Cooking with Sam", "the.hungry.fork", "The Lazy Cook", "Made Up Kitchen", "Sam Example · Follow", "Sam Example\n3h · 🌐", "Sam Example\nFollow"]) assert.equal(recipeFromCaptionText(`${page}\nLemon Orzo Bake\n${BODY}`)!.title, "Lemon Orzo Bake", page);
});

test("being asked to follow isn't a creator's name", () => {
  for (const l of ["Don't forget to follow", "Don’t forget to Follow", "Please like and follow", "Like & Follow", "Easy to follow", "Anyone can follow", "Hit follow", "Click here to Follow", "Recipes you'll love to follow", "So good, follow", "Sunday dinners follow"]) assert.equal(creatorIn([`9:41\n${l}\nSoup\nIngredients`]), null, l);
  for (const n of ["Made Up Kitchen", "Salt and Straw", "Dr. Test Example", "Me & My Kitchen", "madeup.kitchen"]) assert.equal(creatorIn([`9:41\n${n} · Follow\nSoup`]), n);
});

const oneLine = (text: string, title: string, want: string[], steps = 2) => {
  const r = recipeFromCaptionText(text)!;
  assert.ok(r, text);
  assert.equal(r.title, title);
  assert.deepEqual(ings(r), want);
  assert.equal(r.steps.length, steps, r.steps.join(" / "));
};
const END = "Directions 1. Cook it all. 2. Serve warm with a smile.";

test("one line, no heading: a dish named after its first ingredient keeps both", () => {
  oneLine(`Garlic Butter Shrimp 1 lb shrimp 4 tbsp butter 5 cloves garlic 1 tsp salt 1 tbsp lemon juice ${END}`, "Garlic Butter Shrimp", ["1 lb shrimp", "4 tbsp butter", "5 cloves garlic", "1 tsp salt", "1 tbsp lemon juice"]);
  oneLine(`Lemon Chicken 2 lbs chicken 1 cup broth 2 tbsp butter 1 tsp salt ${END}`, "Lemon Chicken", ["2 lbs chicken", "1 cup broth", "2 tbsp butter", "1 tsp salt"]);
  oneLine(`Creamy Tomato Pasta 12 oz pasta 1 cup cream 2 tbsp butter 1 can crushed tomatoes ${END}`, "Creamy Tomato Pasta", ["12 oz pasta", "1 cup cream", "2 tbsp butter", "1 can crushed tomatoes"]);
  oneLine(`Banana Bread 3 bananas 2 cups flour 1 cup sugar 2 eggs 1 tsp baking soda ${END}`, "Banana Bread", ["3 bananas", "2 cups flour", "1 cup sugar", "2 eggs", "1 tsp baking soda"]);
  oneLine(`Grandma's 3 Bean Chili 1 lb beef 1 can black beans 1 can corn 1 onion ${END}`, "Grandma's 3 Bean Chili", ["1 lb beef", "1 can black beans", "1 can corn", "1 onion"]);
  const four = `Lemon Chicken Serves 4 2 lbs chicken 1 cup broth 2 tbsp butter 1 tsp salt ${END}`;
  oneLine(four, "Lemon Chicken", ["2 lbs chicken", "1 cup broth", "2 tbsp butter", "1 tsp salt"]);
  assert.equal(recipeFromCaptionText(four)!.servings, "4");
  oneLine("Garlic Butter Shrimp 1 lb shrimp 4 tbsp butter 5 cloves garlic 1 tsp salt 1 tbsp lemon juice Cook it all for 5 minutes. Serve warm.", "Garlic Butter Shrimp", ["1 lb shrimp", "4 tbsp butter", "5 cloves garlic", "1 tsp salt", "1 tbsp lemon juice"], 1);
});

test("one line with other headings is read right, or not at all", () => {
  const rest = "✅ 1 lb pasta ✅ 2 tbsp olive oil ✅ 1 cup milk How to make it: Boil the pasta. Stir in the rest. Enjoy with family!";
  for (const h of ["What you need:", "You'll need:", "You’ll need:", "All you need:", "Shopping list:", "Grocery list:", "Here's what's in it:", "What’s in it?", "WHAT YOU NEED:", "Ingredients:"]) oneLine(`Creamy Garlic Pasta ${h} ${rest}`, "Creamy Garlic Pasta", ["1 lb pasta", "2 tbsp olive oil", "1 cup milk"], 1);
  oneLine("Creamy Garlic Pasta Ingredients: pasta, olive oil, milk and garlic Directions: Boil the pasta. Stir in the rest. Enjoy with family!", "Creamy Garlic Pasta", ["pasta", "olive oil", "milk and garlic"], 1);
  for (const t of [`Creamy Garlic Pasta Grab these: ${rest}`, "Creamy Garlic Pasta Ingredients pasta olive oil milk garlic Directions Boil the pasta. Stir in the rest. Enjoy with family! Yum yum.", "We drove all day and here's what you need to know: the lake was calm, the kids were happy, and dinner was simple food by the fire with 2 old friends."]) assert.equal(recipeFromCaptionText(t), null, t);
  oneLine("Creamy Garlic Pasta What you need: 1 lb pasta 2 tbsp olive oil 1 cup milk 3 cloves garlic Now the fun part: Boil the pasta. Stir in the rest.", "Creamy Garlic Pasta", ["1 lb pasta", "2 tbsp olive oil", "1 cup milk", "3 cloves garlic"], 1);
  // On their own lines too.
  const r = recipeFromCaptionText("Garlic Pasta\nWhat you’ll need:\nsalmon\n1 lb pasta\n2 tbsp oil\nHere’s how:\n1. Boil it.\n2. Eat it.")!;
  assert.deepEqual(ings(r), ["salmon", "1 lb pasta", "2 tbsp oil"]);
  assert.deepEqual(r.steps, ["Boil it.", "Eat it."]);
});

test("one line: every part's heading becomes a group", () => {
  for (const h of ["Ingredients ", ""]) {
    const r = recipeFromCaptionText(`Chicken Dinner ${h}For the chicken: 1 lb chicken 1 tbsp oil 1 tsp salt For the sauce: 1 cup cream 2 tbsp butter ${END}`)!;
    assert.equal(r.title, "Chicken Dinner");
    assert.deepEqual(r.ingredients.map((i) => `${i.group}|${i.text}`), ["For the chicken|1 lb chicken", "For the chicken|1 tbsp oil", "For the chicken|1 tsp salt", "For the sauce|1 cup cream", "For the sauce|2 tbsp butter"]);
  }
});

test("every heading works with every list mark, on its own lines, in a screenshot and on one line", () => {
  const heads = ["Ingredients", "INGREDIENTS", "The ingredients", "Ingredients list", "Ingredients needed", "What you need", "What you’ll need", "WHAT YOU NEED", "You'll need", "All you need", "Shopping list", "Grocery list", "Here's what's in it", "🛒 Ingredients 🛒"];
  const marks = ["", "✅ ", "✅", "☑️ ", "✔️ ", "🔸 ", "▪️ ", "▪ ", "• ", "•", "- ", "– ", "* ", "· ", "● ", "▢ ", "☐ ", "👉 ", "➡️ ", "→ ", "🧄 ", "1. ", "1) ", "1️⃣ "];
  const steps: [string, string][] = [["How to make it", "Boil the pasta. Stir in the rest."], ["Directions", "1. Boil the pasta. 2. Stir in the rest."], ["Here’s how", "1. Boil the pasta. 2. Stir in the rest."]];
  const foods = ["1 lb pasta", "2 tbsp olive oil", "1/2 cup milk", "½ tsp salt", "3 cloves garlic"];
  const same = (r: ReturnType<typeof read>, from: string) => {
    assert.ok(r, from);
    assert.equal(r.title, "Creamy Garlic Pasta", from);
    assert.deepEqual(r.ingredients.map((i) => [i.text, i.qty, i.unit, i.group ?? null]), [[foods[0], 1, "lb", null], [foods[1], 2, "tbsp", null], [foods[2], 0.5, "cup", null], [foods[3], 0.5, "tsp", null], [foods[4], 3, "clove", null]], from);
    assert.match(r.steps[0], /^Boil the pasta/, from);
  };
  for (const h of heads) for (const colon of ["", ":"]) for (const m of marks) for (const [s, how] of steps) {
    const parts = ["Creamy Garlic Pasta", h + colon, ...foods.map((f, i) => m.replace("1", String(i + 1)) + f), s + colon];
    const lines = [...parts, ...how.split(/(?<=[a-z]\.) /)].join("\n");
    same(recipeFromCaptionText(lines), lines);
    same(read(`9:41\nMade Up Page · Follow\n${lines}\nSee less\nLike Comment Share`), lines);
    const flat = [...parts, how].join(" ");
    same(recipeFromCaptionText(flat), flat);
  }
});

test("a dish named with a number word keeps its first ingredient on one line", () => {
  const rest = ["4 cups water", "1 jar sauce", "1 tsp salt"];
  for (const [name, first] of [["One Pot Pasta", "12 oz pasta"], ["One Pan Chicken", "2 lbs chicken"], ["Three Cheese Ziti", "1 lb ziti"], ["Two Ingredient Bagels", "1 cup flour"], ["One Pot Beef Chili", "1 lb ground beef"], ["Six Layer Dip", "1 can beans"], ["one pot pasta", "12 oz pasta"], ["A Few Good Meatballs", "1 lb meat"]]) {
    for (const h of [" ", " Ingredients: ", " Ingredients list: ", " What you need: "]) oneLine(`${name}${h}${[first, ...rest].join(" ")} ${END}`, name, [first, ...rest]);
    assert.equal(recipeFromCaptionText(`${name} Ingredients list: ${[first, ...rest].join(" ")} ${END}`)!.ingredients[0].group ?? null, null);
  }
});

test("marks show where a list starts when it has no heading, and slips aren't list numbers", () => {
  for (const m of ["- ", "✅ ", "• "]) oneLine(`Rice Pudding ${["1 cup rice", "2 cups milk", "1/2 cup sugar", "1 tsp cinnamon"].map((x) => m + x).join(" ")} ${END}`, "Rice Pudding", ["1 cup rice", "2 cups milk", "1/2 cup sugar", "1 tsp cinnamon"]);
  assert.equal(recipeFromCaptionText("The best night ever - 2 kids, 1 dog and a pizza - 3 hours of games - so much fun for everyone at home, we should do it again soon"), null);
  assert.deepEqual(ings(recipeFromCaptionText("Dip\nIngredients\n1. 5 lbs beef\n2 cans beans\n- 1-2 cups corn\nDirections\nMix.")), ["1. 5 lbs beef", "2 cans beans", "1-2 cups corn"]);
  const r = recipeFromCaptionText("Dip\nServes 6\nWhat you need:\n✅ 1.5 lbs beef\n✅ Salt\nFor the top:\n🧀 1 cup cheese\nHow to make it:\n👉 Mix.\n👉 Bake.")!;
  assert.equal(r.servings, "6");
  assert.deepEqual(r.ingredients.map((i) => `${i.group ?? ""}|${i.text}`), ["|1.5 lbs beef", "|Salt", "For the top|1 cup cheese"]);
  assert.deepEqual(r.steps, ["Mix.", "Bake."]);
});
