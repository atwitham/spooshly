/**
 * Roughly what missing ingredients cost, to compare meals with each other.
 * These are Splooshly's own round numbers for store-brand packs, set beside the
 * US Bureau of Labor Statistics average prices for November 2026. They are not
 * from any store, and nothing from Kroger is kept here. Pure.
 *
 * You can't buy two spoons of mayo, so food in packs costs the whole pack, once,
 * however many meals share it.
 */
import { type Ingredient, ingredientBase } from "./ingredients";
import { cupGrams } from "./measures";
import type { IngredientStatus } from "./recipes";

type Entry =
  /** Sold by weight: dollars a pound, pounds when the recipe doesn't say, and pounds in one piece. */
  | { re: RegExp; lb: number; usual: number; piece: number }
  /** Sold one at a time. */
  | { re: RegExp; each: number }
  /** A pack, with its size in grams or millilitres when a recipe could need two. */
  | { re: RegExp; pack: number; size?: number };

const lb = (re: RegExp, dollars: number, usual = 1, piece = 0.4): Entry => ({ re, lb: dollars, usual, piece });
const each = (re: RegExp, dollars: number): Entry => ({ re, each: dollars });
const pack = (re: RegExp, dollars: number, size?: number): Entry => ({ re, pack: dollars, size });

/** In every kitchen, or not food to buy. */
const FREE = /^(?:(?:tsp|tbsp|kosher|sea|finishing|each|of|and|black|white|freshly|ground|cracked|salted?|salt|peppers?|taste|s ?& ?p|&|water|hot|cold|warm|ice|starchy|pasta water|[\d/:]+)\s*)+$|\bwater\b(?!\s*chestnut)/i;

/** The first line that fits counts, so particular foods come before plain ones. */
const PRICES: Entry[] = [
  // Ready-made things named after other foods
  each(/rotisserie/, 7),
  pack(/(?:cream of|condensed|onion|cheese) \w*\s?soup|consomm/, 2, 300),
  pack(/boursin|brie\b|goat cheese|gruy/, 6),
  pack(/alfredo|marinara|pasta sauce|pizza sauce|vodka sauce/, 3, 680),
  pack(/pesto/, 4),
  pack(/enchilada sauce|\bsalsa\b|rotel|nacho cheese|queso/, 3, 450),
  pack(/curry paste|masala paste|gochujang|miso|chili paste/, 5),
  pack(/taco seasoning|ranch seasoning|fajita seasoning|dill mix/, 1.25),
  pack(/bouillon|stock powder|chicken base/, 4),
  pack(/(?:broth|stock|consomm)/, 2.25, 950),
  pack(/coconut milk/, 2.5, 400),
  pack(/evaporated milk/, 1.75, 350),
  pack(/butter ?milk/, 2.5, 950),
  pack(/half (?:and|n|&) half|heavy (?:whipping )?cream|whipping cream|cr[eè]me fra?[iî]?ch|creme fres/, 3.5, 473),
  pack(/cream cheese/, 2.25, 227),
  pack(/sour cream|\byogh?urt/, 2.25, 454),
  pack(/cottage cheese|ricotta/, 3.25, 425),
  pack(/pickle/, 3.5),
  // Sauces and jars
  pack(/mayo|miracle whip/, 4),
  pack(/ketchup|mustard|hot sauce|buffalo|sriracha|barbecue|bbq|ranch|teriyaki|hoisin|sweet chili|fish sauce|oyster|worcestershire|bachan|taco bell|garlic sauce|parmesan garlic/, 3),
  pack(/soy sauce|tamari|mirin/, 3),
  pack(/chipotle|adobo/, 2.25),
  pack(/calabrian|kalamata|\bolives?\b(?! oil)|sun.?dried|capers/, 4),
  pack(/vinegar|balsamic/, 3),
  pack(/cooking spray|oil spray/, 4),
  pack(/peanut butter|tahini/, 3),
  pack(/honey|maple syrup|agave/, 4.5),
  pack(/\boil\b/, 5),
  // Meat and fish. A pound of boneless chicken averaged $4.02, ground beef $6.76, bacon $6.36.
  lb(/chicken (?:sausage)|turkey sausage/, 5.5, 0.75),
  lb(/bacon|guanciale|pancetta|prosciutto/, 6.4, 0.75),
  pack(/pepperoni|salami/, 3.75),
  lb(/sausage|chorizo|bratwurst|andouille/, 5, 1),
  lb(/meatball/, 5, 1),
  lb(/ground (?:turkey|chicken)|(?:turkey|chicken) (?:mince|burger)/, 5, 1),
  lb(/ground beef|beef mince|hamburger meat/, 6.8, 1),
  lb(/ground pork/, 4.5, 1),
  lb(/chicken (?:drum|leg)/, 1.7, 2),
  lb(/chicken thigh/, 3.5, 1.5),
  lb(/chicken/, 4, 1.5),
  lb(/turkey/, 5, 1),
  lb(/shrimp|prawn/, 9, 1),
  lb(/salmon/, 11, 1),
  lb(/tilapia|\bcod\b|\bfish\b/, 7, 1),
  lb(/\bribs?\b(?! celery)/, 4.5, 3, 3),
  lb(/pork/, 4.4, 1.5),
  lb(/ham\b/, 5, 0.75),
  lb(/stew|chuck|roast|brisket/, 9, 2),
  lb(/steak|sirloin|\bbeef\b/, 11, 1),
  // Cheese and dairy
  pack(/parmesan|pecorino|parmigiano/, 3.75, 200),
  pack(/feta|cotija|cojita|queso fresco/, 3.5, 170),
  pack(/cheese slices|american cheese|velveeta/, 3.75, 340),
  pack(/mozz?arella|cheddar|colby|monterey|pepper jack|provolone|swiss|mixed cheese|shredded cheese|grated cheese|^cheese|cheese$/, 2.75, 227),
  each(/\beggs?\b(?!plant)/, 0.25),
  pack(/butter(?! ?(?:nut|bean|lettuce|croissant))/, 4.5, 454),
  pack(/almond milk|oat milk|soy milk/, 3.5, 1890),
  pack(/\bmilk\b/, 2.5, 1890),
  pack(/\bcream\b/, 3.5, 473),
  // Bread, pasta, rice
  pack(/crescent|pizza dough|biscuit/, 3, 226),
  pack(/croissant|brioche|ciabatta|hawaiian|slider|\bbuns?\b|\brolls?\b/, 3.75),
  pack(/tortillas?|wraps?\b/, 3),
  pack(/breadcrumb|bread crumb|panko|fried onion|crouton/, 2.5),
  pack(/baguette|sourdough|\bbread\b(?! flour)/, 3.5),
  pack(/tortellini|ravioli|gnocchi|dumpling|wonton|hash brown/, 4, 560),
  pack(/ramen|udon|rice noodle|vermicelli|noodles?/, 2.5, 400),
  pack(/pasta|spaghetti|macaroni|rotini|orzo|penne|linguine|fettuccine|pappardelle|fusilli|lasagna|rigatoni/, 1.4, 454),
  pack(/\brice\b|short grain/, 2.25, 907),
  pack(/pancake mix/, 3.5),
  pack(/flour/, 2.7),
  // Cans and dry goods
  pack(/tomato paste/, 1, 170),
  pack(/(?:can|canned|crushed|diced|fire.?roasted|pur[eé]e|passata|sauce).*tomato|tomato(?:es)? (?:sauce|pur|passata)/, 1.25, 410),
  pack(/beans?\b(?! sprout)(?<!green beans?)|chickpea|lentil/, 1, 425),
  pack(/green chil/, 1.25),
  pack(/bamboo|water chestnut/, 1.75),
  pack(/pineapple/, 2),
  pack(/almond|walnut|pecan|cashew|pine nut|sunflower|peanut|cranberr|raisin/, 4),
  pack(/yeast/, 1.75),
  pack(/corn ?starch|arrowroot|baking (?:powder|soda)/, 2),
  pack(/(?:brown|palm|granulated|white|powdered)? ?sugar|stevia|sweetener/, 2.75),
  pack(/vodka|\bwine\b|\bbeer\b/, 8),
  // Produce
  pack(/garlic (?:powder|granule|salt)|onion (?:powder|granule)|ginger powder/, 1.75),
  each(/garlic/, 0.7),
  pack(/ginger/, 1),
  each(/green onions?|scallion|chives?/, 1),
  each(/lemons?|limes?/, 0.6),
  each(/cilantro|coriander(?! powder| seed)|parsley|parsely|\bdill\b|\bmint\b|basil|\bsage\b|rosemary|thyme/, 1.75),
  each(/avocado/, 1),
  each(/jalape|serrano|fresno|chil[li]+(?:es|s)?$|chil[li]+ peppers?/, 0.35),
  each(/bell peppers?|capsicum/, 1.1),
  pack(/pepper flake|chil[li]+ flake|gochugaru|paprika|cumin|turmeric|masala|fenugreek|cardamon|cayenne|herbs?\b|oregano|seasoning|spice|\brub\b|powder|\bmsg\b|pepper(?:corns?)?$/, 2),
  each(/shallots?/, 0.6),
  each(/onions?/, 0.8),
  pack(/cherry tomato|grape tomato/, 3, 500),
  each(/tomato/, 0.6),
  lb(/sweet potato/, 1.3, 1.5),
  lb(/potato/, 1, 2),
  pack(/lettuce|romaine|spinach|kale|arugula|slaw|cabbage/, 2.75),
  each(/broccoli|cauliflower/, 2.25),
  pack(/brussels? sprout|asparag|green beans?|\bpeas?\b|\bcorn\b|snap pea|vegetables?/, 2.25, 450),
  pack(/mushroom/, 2.5, 227),
  pack(/carrot|celery/, 1.75, 700),
  each(/cucumber|zucchini|squash|eggplant/, 1),
  each(/mango|apple|orange|banana|peach/, 1),
];

const G_LB = 453.59;
const WHOLE = new Set(["can", "package", "bag", "box", "jar", "bottle", "bunch", "head"]);

/** Grams or millilitres, close enough to count packs. */
function amount(i: Pick<Ingredient, "qty" | "unit" | "name">): number | null {
  const b = ingredientBase(i);
  if (!b) return null;
  if (b.kind !== "volume") return b.base;
  const g = cupGrams(i.name);
  return g ? (b.base / 236.6) * g : b.base;
}

export interface Basket {
  dollars: number;
  /** Foods there's no estimate for. */
  unpriced: string[];
}

/** One trip for all of these: food named twice is bought once, in the size they need together. */
export function basketCost(needs: IngredientStatus[]): Basket {
  const priced = new Map<Entry, { amount: number; count: number; vague: boolean }>();
  const unpriced = new Set<string>();
  for (const n of needs) {
    if (n.status !== "missing" && n.status !== "low") continue;
    const i = n.shortBy ? { ...n.ingredient, qty: n.shortBy } : n.ingredient;
    const name = i.name.toLowerCase().trim();
    if (!name || FREE.test(name)) continue;
    const e = PRICES.find((p) => p.re.test(name));
    if (!e) {
      unpriced.add(n.product?.name ?? i.name);
      continue;
    }
    const had = priced.get(e) ?? { amount: 0, count: 0, vague: false };
    const a = amount(i);
    if (a) had.amount += a;
    // "2 cans" or "3 onions" are whole ones. Spoons, cloves and slices come out of one.
    else if (i.qty && (!i.unit || WHOLE.has(i.unit))) had.count += Math.min(i.qty, 24);
    else had.vague = true;
    priced.set(e, had);
  }
  let dollars = 0;
  priced.forEach((h, e) => {
    if ("lb" in e) {
      const pounds = h.amount / G_LB + h.count * e.piece;
      dollars += e.lb * Math.min(Math.max(pounds || e.usual, 0.5), 6);
    } else if ("each" in e) dollars += e.each * Math.max(1, Math.ceil(h.count + (h.amount > 240 ? h.amount / 240 : 0) - 0.01));
    // A little over still comes out of one pack.
    else dollars += e.pack * Math.max(1, e.size ? Math.ceil(h.amount / e.size - 0.15) : 1, e.size ? Math.min(Math.ceil(h.count), 4) : 1);
  });
  return { dollars: Math.round(dollars * 100) / 100, unpriced: Array.from(unpriced) };
}

/** "about $6", never to the cent. */
export const aboutDollars = (n: number) => (n < 1 ? "under $1" : `about $${Math.round(n)}`);
