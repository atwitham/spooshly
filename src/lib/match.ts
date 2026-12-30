/**
 * Matching outside names (receipt lines, recipe ingredients, Kroger items)
 * to Splooshly products. Pure functions, shared by receipt import, the
 * recipe box, "What can I make?" and Send to Kroger.
 *
 * Order of trust: a match someone confirmed or corrected (name_matches),
 * then an exact name or alias, then the rules below. Anything uncertain
 * comes back with a low score so the screen can ask.
 */
import { normalizedKey, tokens } from "./normalize";
import type { Category, Product } from "./types";

export type MatchSource = "receipt" | "recipe";
export interface NameMatch {
  id: string;
  household_id: string;
  source: MatchSource;
  raw_key: string;
  /** null = "this isn't something I keep in Splooshly" (skip it next time). */
  product_id: string | null;
}

export interface Match {
  product: Product | null;
  /** 1 = certain, 0.6 = plausible, below that we don't suggest it. */
  score: number;
  /** True when the person chose this match themselves. */
  confirmed: boolean;
}

const words = (s: string) => new Set(s.split(/\s+/).filter(Boolean));

/** Describe a food without changing which food it is. */
export const SOFT = words(
  "boneless skinless bone skin in on fresh freshly raw frozen thawed large medium small extra jumbo big organic natural ripe chopped diced " +
    "minced sliced shredded grated peeled deveined cooked uncooked kosher sea fine finely coarse coarsely roughly thinly thickly unsalted salted " +
    "low reduced fat free sodium lean virgin light dark thick thin cut trimmed halved quartered cubed crushed cracked packed softened melted " +
    "toasted dried dry drained rinsed cold warm room temperature yellow white red purple roma russet yukon plum english persian baby young " +
    "whole all purpose plain good quality fillet filet piece cube chunk clove leave leaf sprig stalk rib head kernel yolk about approximately " +
    "of a an the your favorite favourite store bought homemade optional more plus for serving garnish taste to each fluid pasture raised grass fed " +
    "wild caught center family pack value size pk ct ea lg sm med md xl jmb package pkg bag box can canned jar bottle carton container wt net crown crwn floret bunch loose bulk each"
);

/** On their own these say little: "sauce" is not "soy sauce". */
const GENERIC = words(
  "sauce oil powder seasoning mix broth stock vinegar cheese bean pepper flour sugar milk cream juice paste seed butter water salt spice syrup " +
    "extract dressing nut chip cracker bread roll soup noodle potato onion"
);

const SYNONYMS: [RegExp, string][] = [
  [/\bscallions?\b|\bspring onions?\b/g, "green onion"],
  [/\bconfectioners'? sugar\b|\bconfectioner s sugar\b|\bicing sugar\b/g, "powdered sugar"],
  [/\bgarbanzos?( beans?)?\b/g, "chickpea"],
  [/\bminced (beef|pork|turkey|chicken)\b/g, "ground $1"],
  [/\bhamburger meat\b|\bbeef mince\b|\blean hamburger\b/g, "ground beef"],
  [/\bevoo\b/g, "olive oil"],
  [/\bcapsicums?\b/g, "bell pepper"],
  [/\bcatsup\b/g, "ketchup"],
  [/\bmayo\b/g, "mayonnaise"],
  [/\bbbq\b/g, "barbecue"],
  [/\bcilantro leaves\b|\bfresh coriander\b|\bcoriander leaves\b/g, "cilantro"],
  [/\bprawns?\b/g, "shrimp"],
  [/\bcorn ?starch\b|\bcornflour\b/g, "cornstarch"],
  [/\bchilli\b|\bchile\b/g, "chili"],
  [/\bbay lea(f|ves)\b/g, "bayleaf"],
  [/\bhalf ?(and|&) ?half\b/g, "halfandhalf"],
];

/** Receipt shorthand. Only expansions that are hard to mistake for something else. */
const ABBR: Record<string, string> = {
  bnls: "boneless", bnless: "boneless", bonls: "boneless", sknls: "skinless", sknlss: "skinless", skls: "skinless", bls: "boneless",
  chkn: "chicken", chkin: "chicken", chk: "chicken", chix: "chicken", ckn: "chicken", chckn: "chicken", chicke: "chicken",
  brst: "breast", brsts: "breast", brest: "breast", bst: "breast", thgh: "thigh", thghs: "thigh", thighs: "thigh", drmstk: "drumstick", drmstck: "drumstick", drumstk: "drumstick",
  wngs: "wing", tndr: "tender", tndrs: "tender", tndrln: "tenderloin", tenderln: "tenderloin", tndrlon: "tenderloin",
  grnd: "ground", grd: "ground", gr: "ground", gb: "ground beef", bf: "beef", trky: "turkey", turk: "turkey", prk: "pork", saus: "sausage", ssg: "sausage", sausge: "sausage", bcn: "bacon",
  stk: "steak", stks: "steak", rst: "roast", sirln: "sirloin", rbye: "ribeye", chp: "chop", chps: "chop", slmn: "salmon", shrmp: "shrimp", tlpia: "tilapia",
  lrg: "large", unsltd: "unsalted", unslt: "unsalted", sltd: "salted", reg: "regular", org: "organic", orgnc: "organic", og: "organic", frsh: "fresh", frzn: "frozen", frz: "frozen", fz: "frozen", whl: "whole", wht: "white", ylw: "yellow", yel: "yellow", grn: "green", blk: "black", brn: "brown", rd: "red", swt: "sweet",
  mlk: "milk", btr: "butter", bttr: "butter", chs: "cheese", chse: "cheese", chz: "cheese", chdr: "cheddar", chedr: "cheddar", ched: "cheddar", mozz: "mozzarella", mzz: "mozzarella", parm: "parmesan", shrd: "shredded", shrdd: "shredded", shred: "shredded", slcd: "sliced", crm: "cream", yog: "yogurt", ygrt: "yogurt", yogrt: "yogurt", grk: "greek", sr: "sour", egs: "eggs",
  brd: "bread", bns: "bean", bn: "bean", rce: "rice", pst: "pasta", psta: "pasta", spag: "spaghetti", spagh: "spaghetti", mac: "macaroni", tom: "tomato", tmto: "tomato", tomat: "tomato", toms: "tomato", pot: "potato", ptato: "potato", potat: "potato", pots: "potato", onin: "onion", onins: "onion", on: "on", grlc: "garlic", garl: "garlic", ppr: "pepper", pepr: "pepper", pprs: "pepper", peprs: "pepper", brocc: "broccoli", broc: "broccoli", brcli: "broccoli", cauli: "cauliflower", spin: "spinach", spnch: "spinach", ltuce: "lettuce", lett: "lettuce", rom: "romaine", cuke: "cucumber", cucmbr: "cucumber", cuc: "cucumber", carr: "carrot", crrt: "carrot", crts: "carrot", clry: "celery", mshrm: "mushroom", mush: "mushroom", mushrm: "mushroom", avo: "avocado", avoc: "avocado", ban: "banana", bnna: "banana", bana: "banana", appl: "apple", appls: "apple", strawb: "strawberry", strwbry: "strawberry", strwbrs: "strawberry", straw: "strawberry", blueb: "blueberry", bluebry: "blueberry", blubry: "blueberry", raspb: "raspberry", raspbry: "raspberry", grps: "grape", lem: "lemon", lims: "lime", cil: "cilantro", cilntro: "cilantro",
  olv: "olive", ol: "oil", vin: "vinegar", vngr: "vinegar", sce: "sauce", sc: "sauce", sau: "sauce", mstrd: "mustard", must: "mustard", ktchp: "ketchup", mayo: "mayonnaise", drsng: "dressing", drssng: "dressing", brth: "broth", stck: "stock", flr: "flour", sgr: "sugar", sug: "sugar", pwdr: "powder", pdr: "powder", pwd: "powder", ssn: "seasoning", ssng: "seasoning", seas: "seasoning", ssnng: "seasoning", snng: "seasoning", vegt: "vegetable", veg: "vegetable", vgtbl: "vegetable", crn: "corn", torts: "tortilla", tort: "tortilla", trtla: "tortilla", pnt: "peanut", pnut: "peanut", pb: "peanut butter", oj: "orange juice", jce: "juice", jc: "juice", cof: "coffee", coff: "coffee", wtr: "water", crl: "cereal", crcrs: "cracker", crckr: "cracker",
  tp: "toilet paper", tlt: "toilet", twl: "towel", twls: "towel", twel: "towel", dtrg: "detergent", dtgnt: "detergent", shmp: "shampoo", dsh: "dish", sp: "soap", trsh: "trash", bgs: "bag",
};

/** Store and brand words that only get in the way of a match. */
const BRANDS =
  /\b(kroger|kro|krgr|kgr|prsl|simple truth( organic)?|smpl trth|sto|private selection|prvt sel|pvt sel|p\$\$t|heritage farm|hrtg farm|hertg frm|comforts|big k|great value|gv|good ?& ?gather|market pantry|kirkland( signature)?|trader joe'?s?|365|aldi|tyson|perdue|foster farms|butterball|jennie ?o|laura'?s?|smithfield|hormel|oscar mayer|mccormick|mcc|lawry'?s?|tone'?s?|del monte|hunt'?s?|heinz|kraft|sargento|tillamook|land o'? ?lakes|philadelphia|daisy|chobani|fage|yoplait|dannon|barilla|ronzoni|bertolli|pompeian|swanson|campbell'?s?|progresso|rao'?s?|prego|ragu|bush'?s?|goya|old el paso|mission|frank'?s?|hidden valley|hellmann'?s?|duke'?s?|french'?s?|birds ?eye|green giant|ore ida|charmin|chrmn|bounty|cottonelle|scott|kleenex|dawn|tide|gain|downy|cascade|lysol|clorox|glad|hefty|ziploc|dove|tresemme|pantene)\b/gi;

export function stripBrands(s: string) {
  return s.replace(BRANDS, " ").replace(/\s+/g, " ").trim();
}

/** "KRO BNLS CHKN BRST" → "boneless chicken breast" */
export function expandReceiptName(raw: string) {
  const cleaned = stripBrands(raw.toLowerCase().replace(/[^a-z0-9&'% ]/g, " "));
  const out = cleaned
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => ABBR[w] ?? w)
    .filter((w) => !/^\d+$/.test(w) && !/^(gal|wt|ea|pt|qt|bulb)$/.test(w));
  // "gr" is ground next to meat, green next to vegetables.
  return out.join(" ").replace(/\b(toilet|bath) pepper\b/g, "$1 paper").replace(/\bpepper towel/g, "paper towel").replace(/\bground (onion|bean|pepper|grape|apple)\b/g, "green $1").trim();
}

export function applySynonyms(s: string) {
  let t = ` ${s.toLowerCase().replace(/[’`]/g, "'")} `;
  for (const [re, to] of SYNONYMS) t = t.replace(re, to);
  return t.trim();
}

/** The words that decide which food this is. Falls back to all words if every word is soft. */
const coreSeen = new Map<string, readonly string[]>();
export function coreTokens(name: string): string[] {
  // Every ingredient is compared with every product, so the same few hundred names come by thousands of times.
  let t = coreSeen.get(name);
  if (!t) {
    if (coreSeen.size > 5000) coreSeen.clear();
    coreSeen.set(name, (t = readCore(name)));
  }
  return t.slice();
}

function readCore(name: string): string[] {
  const all = tokens(applySynonyms(name)).filter((w) => !/^\d+$/.test(w));
  const core = all.filter((w) => !SOFT.has(w));
  return Array.from(new Set(core.length ? core : all));
}

export const matchKey = (raw: string) => normalizedKey(applySynonyms(raw));

const NOT_MEAT_HEAD = words("broth stock bouillon soup powder seasoning fat sauce rub gravy base cube flavor ramen noodle salad dressing egg food treat");
const MEATS = words(
  "chicken beef pork turkey bacon sausage steak shrimp salmon tilapia cod tuna ham lamb bratwurst brat sirloin ribeye brisket chuck roast tenderloin meatball fish crab scallop venison bison pepperoni salami chorizo hotdog drumstick wing thigh"
);

const sub = (a: string[], b: string[]) => a.every((w) => b.includes(w));

function scoreTokens(a: string[], b: string[], meatProduct: boolean): number {
  if (!a.length || !b.length) return 0;
  const headA = a[a.length - 1];
  const headB = b[b.length - 1];
  const aInB = sub(a, b);
  const bInA = sub(b, a);
  if (aInB && bInA) return 1;
  const aIsMeat = a.some((w) => MEATS.has(w)) && !NOT_MEAT_HEAD.has(headA);
  if (meatProduct && aIsMeat) {
    // "chicken" is satisfied by any chicken cut; "chicken breast" by a plain "Chicken".
    if (aInB || bInA) return a.length > 1 && b.length > 1 ? 0.8 : 0.65;
    return 0;
  }
  if (meatProduct !== aIsMeat && (meatProduct || aIsMeat)) return 0;
  if (headA !== headB) return 0;
  const shorter = aInB ? a : bInA ? b : null;
  if (!shorter) return 0;
  // One bare word inside a longer name is usually a different food:
  // milk / coconut milk, pepper / bell pepper, butter / peanut butter.
  if (shorter.length === 1 && GENERIC.has(shorter[0])) return 0;
  return shorter.length === 1 ? 0.6 : 0.75;
}

function editDistanceWithin1(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/** Could `short` be how a register prints `word`? "brcoli" → "broccoli", "chedda" → "cheddar". */
function abbreviates(short: string, word: string) {
  if (short === word) return true;
  if (short.length < 3 || word.length < 4 || short[0] !== word[0]) return false;
  if (word.startsWith(short)) return true;
  if (short.length >= 5 && editDistanceWithin1(short, word)) return true;
  if (short.length * 2 < word.length) return false;
  let i = 0;
  for (const c of word) if (c === short[i]) i++;
  return i === short.length;
}

/** Best product for a name, using saved matches first. */
export function matchProduct(
  raw: string,
  products: Product[],
  saved: Pick<NameMatch, "source" | "raw_key" | "product_id">[],
  source: MatchSource,
  opts: { prefer?: (p: Product) => number } = {}
): Match {
  const key = matchKey(raw);
  const known = saved.find((m) => m.source === source && m.raw_key === key);
  if (known) {
    if (known.product_id === null) return { product: null, score: 1, confirmed: true };
    const p = products.find((x) => x.id === known.product_id);
    if (p) return { product: p, score: 1, confirmed: true };
  }
  const name = source === "receipt" ? expandReceiptName(raw) : raw;
  const nkey = normalizedKey(applySynonyms(name));
  if (!nkey) return { product: null, score: 0, confirmed: false };

  const a = coreTokens(name);
  const aAll = tokens(applySynonyms(name));
  let best: { p: Product; score: number; tie: number } | null = null;
  for (const p of products) {
    let score = 0;
    for (const n of [p.name, ...p.aliases]) {
      if (normalizedKey(applySynonyms(n)) === nkey) {
        score = 1;
        break;
      }
      const b = coreTokens(n);
      let s = scoreTokens(a, b, p.category === "meat");
      // Same food, different variety ("red onion" vs "yellow onion"): close, not certain.
      if (s === 1) {
        const bAll = tokens(applySynonyms(n));
        s = aAll.every((w) => bAll.includes(w)) || bAll.every((w) => aAll.includes(w)) ? 0.95 : 0.85;
      }
      if (s === 0 && source === "receipt" && b.length > 0) {
        const hit = b.every((w) => a.some((x) => abbreviates(x, w)));
        const enough = b.length > 1 || (a.length <= 2 && !GENERIC.has(b[0]));
        // Don't let shorthand turn "chicken broth" into chicken.
        const headOk = !(p.category === "meat" && NOT_MEAT_HEAD.has(a[a.length - 1]));
        if (hit && enough && headOk && a.length <= b.length + 1) s = 0.6;
      }
      score = Math.max(score, s);
    }
    if (score < 0.6) continue;
    const tie = opts.prefer?.(p) ?? 0;
    if (!best || score > best.score || (score === best.score && tie > best.tie)) best = { p, score, tie };
  }
  return best ? { product: best.p, score: best.score, confirmed: false } : { product: null, score: 0, confirmed: false };
}

// ---------------------------------------------------------------------------
// Category guess for things that aren't in Splooshly yet
// ---------------------------------------------------------------------------
const CATEGORY_WORDS: [Category, Set<string>][] = [
  [
    "essentials",
    words(
      "toilet paper towel napkin tissue detergent soap shampoo conditioner bleach cleaner wipe trash foil wrap ziploc sponge toothpaste deodorant lotion razor battery bulb softener dishwasher floss sanitizer diaper parchment"
    ),
  ],
  [
    "oil",
    words(
      "oil vinegar ketchup mustard mayonnaise sauce dressing syrup honey salsa relish barbecue sriracha tahini jam jelly marinade hoisin worcestershire tabasco aioli pesto"
    ),
  ],
  [
    "seasoning",
    words(
      "seasoning spice salt powder cumin paprika oregano basil thyme rosemary cinnamon nutmeg turmeric cayenne clove bayleaf peppercorn extract flake dill sage parsley coriander cardamom allspice rub bouillon"
    ),
  ],
  [
    "produce",
    words(
      "apple banana orange lemon lime grape strawberry blueberry raspberry blackberry avocado tomato potato onion garlic pepper lettuce romaine spinach kale broccoli cauliflower carrot celery cucumber zucchini squash mushroom cilantro ginger cabbage asparagus pear peach mango pineapple melon watermelon cantaloupe corn radish beet jalapeno shallot arugula eggplant plum cherry kiwi leek fennel brussel sprout herb mint chive scallion"
    ),
  ],
  [
    "pantry",
    words(
      "rice pasta spaghetti penne macaroni noodle flour sugar bean chickpea lentil broth stock soup cereal oat oatmeal cracker chip bread tortilla bun bagel nut almond peanut walnut pecan cashew cornstarch yeast soda chocolate cocoa coffee tea quinoa breadcrumb panko raisin cookie candy popcorn granola tuna paste puree milk cream butter cheese yogurt egg cheddar mozzarella parmesan juice water halfandhalf"
    ),
  ],
];

export function guessCategory(name: string): Category {
  const t = coreTokens(name);
  const all = tokens(applySynonyms(name));
  const head = t[t.length - 1] ?? "";
  if (t.some((w) => MEATS.has(w)) && !NOT_MEAT_HEAD.has(head)) return "meat";
  if (/\bfrozen\b/i.test(name)) return "meat"; // "Meat & Frozen"
  // The last word usually names the thing ("garlic powder", "tomato sauce").
  for (const [c, set] of CATEGORY_WORDS) if (set.has(head)) return c;
  for (const [c, set] of CATEGORY_WORDS) if (all.some((w) => set.has(w))) return c;
  return "other";
}

export function titleCase(s: string) {
  return s
    .trim()
    .replace(/\s+/g, " ")
    .split(" ")
    .map((w, i) => (i > 0 && /^(and|or|of|in|on|with|the|a)$/i.test(w) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}
