/** Recipes sent from Facebook's share button, read from made-up screenshots. Run: npm test */
import assert from "node:assert/strict";
import { test } from "node:test";
import { captionFromScreens, creatorIn, dishIn, isFacebook, parseShared, recipeFromCaptionText, recipeSiteIn, searchFor } from "../src/lib/sharedRecipe";
import { linkKey } from "../src/lib/links";

const LINK = "https://www.facebook.com/share/r/abc123/?mibextid=xyz";
const read = (...s: string[]) => recipeFromCaptionText(captionFromScreens(s));
// "Salt and pepper" is two ingredients on one line.
const ings = (r: ReturnType<typeof read>) => Array.from(new Set(r?.ingredients.map((i) => i.text)));

test("Facebook links are known by their address, look-alikes aren't", () => {
  for (const l of [LINK, "facebook.com/reel/123", "https://m.facebook.com/story.php?story_fbid=1&id=2", "https://fb.watch/abc/"]) assert.equal(isFacebook(l), true, l);
  for (const l of ["https://notfacebook.com/a", "https://facebook.com.example.com/", "https://example.com/?u=facebook.com", "", "javascript:facebook.com"]) assert.equal(isFacebook(l), false, l);
});

test("what the shortcut sends is read with the link last, plain or encoded", () => {
  const text = "Soup & bread\n50% cream #soup\nlink=not this";
  assert.deepEqual(parseShared(`#text=${encodeURIComponent(text)}&link=${LINK}&x=1`), { link: `${LINK}&x=1`, text });
  assert.deepEqual(parseShared(`#text=${encodeURIComponent(text)}&link=${encodeURIComponent(LINK)}`), { link: LINK, text });
  assert.deepEqual(parseShared(`#text=100%25&link=Look%20at%20this%20${LINK}`), { link: LINK, text: "100%" });
  assert.deepEqual(parseShared("#text=50% cream"), { link: "", text: "50% cream" });
  assert.deepEqual(parseShared(`#link=${LINK}`), { link: LINK, text: "" });
  assert.equal(parseShared(""), null);
  assert.equal(parseShared("#section"), null);
  assert.equal(parseShared("#text=&link=javascript:alert(1)"), null);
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

test("the creator is credited by the name beside Follow, and nobody is guessed", () => {
  assert.equal(creatorIn([REEL]), "Made Up Kitchen");
  assert.equal(creatorIn(["9:41\nChef Test Example • Following\nSoup"]), "Chef Test Example");
  assert.equal(creatorIn(["9:41\nReels\nFollow\nSoup\nIngredients"]), null);
  assert.equal(creatorIn(["Soup\nIngredients\n1 cup water"]), null);
});

test("a post with no recipe becomes a plain search a person opens", () => {
  const w = captionFromScreens(["9:41\nMade Up Kitchen · Follow\nCrispy Lemon Test Potatoes 🍋\nComment RECIPE and I will send it to you!\nSee less"]);
  assert.equal(recipeFromCaptionText(w), null);
  assert.equal(decodeURIComponent(searchFor(dishIn(w), "Made Up Kitchen").split("q=")[1]), "Made Up Kitchen Crispy Lemon Test Potatoes recipe");
});
