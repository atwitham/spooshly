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
