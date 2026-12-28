/**
 * Reads recipe ingredient lines: "1 1/2 lbs boneless chicken breasts, cubed"
 * → 1.5 lb of "boneless chicken breasts". Pure, no network.
 */
import { SOFT, coreTokens } from "./match";
import type { UnitKind } from "./types";

export interface Ingredient {
  /** The line exactly as the recipe wrote it. */
  text: string;
  qty: number | null;
  unit: string | null;
  /** What to look for in the kitchen, e.g. "boneless chicken breasts". */
  name: string;
  optional: boolean;
  /** Section inside the recipe, e.g. "For the sauce". */
  group?: string | null;
}

const VULGAR: Record<string, string> = {
  "¼": "1/4", "½": "1/2", "¾": "3/4", "⅓": "1/3", "⅔": "2/3", "⅛": "1/8", "⅜": "3/8", "⅝": "5/8", "⅞": "7/8", "⅕": "1/5", "⅖": "2/5", "⅗": "3/5", "⅘": "4/5", "⅙": "1/6", "⅚": "5/6",
};

export const UNIT_WORDS: Record<string, string> = {};
const def = (unit: string, names: string) => names.split(" ").forEach((n) => (UNIT_WORDS[n] = unit));
def("cup", "cup cups c");
def("tbsp", "tablespoon tablespoons tbsp tbsps tbs tb tbl");
def("tsp", "teaspoon teaspoons tsp tsps");
def("oz", "ounce ounces oz ozs");
def("lb", "pound pounds lb lbs");
def("g", "gram grams g gr gms gm grammes");
def("kg", "kilogram kilograms kg kgs kilo kilos");
def("ml", "milliliter milliliters millilitre millilitres ml mls");
def("l", "liter liters litre litres l");
def("quart", "quart quarts qt qts");
def("pint", "pint pints pt pts");
def("gallon", "gallon gallons gal");
def("clove", "clove cloves");
def("can", "can cans tin tins");
def("package", "package packages pkg pkgs packet packets pack packs envelope envelopes");
def("bag", "bag bags");
def("box", "box boxes");
def("jar", "jar jars");
def("bottle", "bottle bottles");
def("bunch", "bunch bunches");
def("head", "head heads");
def("stalk", "stalk stalks rib ribs");
def("sprig", "sprig sprigs");
def("slice", "slice slices");
def("stick", "stick sticks");
def("piece", "piece pieces");
def("pinch", "pinch pinches");
def("dash", "dash dashes");
def("handful", "handful handfuls");
def("splash", "splash splashes drizzle");

const TO_BASE: Record<string, [UnitKind, number]> = {
  oz: ["weight", 28.349523125],
  lb: ["weight", 453.59237],
  g: ["weight", 1],
  kg: ["weight", 1000],
  tsp: ["volume", 4.92892],
  tbsp: ["volume", 14.7868],
  cup: ["volume", 236.588],
  "fl oz": ["volume", 29.5735],
  pint: ["volume", 473.176],
  quart: ["volume", 946.353],
  gallon: ["volume", 3785.41],
  ml: ["volume", 1],
  l: ["volume", 1000],
};

/** Base amount (grams or millilitres) when the unit is a real measure. */
export function ingredientBase(i: Pick<Ingredient, "qty" | "unit">): { kind: UnitKind; base: number } | null {
  if (i.qty === null || !i.unit) return null;
  const u = TO_BASE[i.unit];
  return u ? { kind: u[0], base: u[1] * i.qty } : null;
}

export const NUM = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d*\.\d+|\d+)`;

/** "2 - 15 oz cans" / "2 x 400g tins": a count, then the size of each. */
export const COUNT_X_SIZE = new RegExp(`^(\\d+)\\s*(?:-|x|×)\\s*(${NUM}\\s*-?\\s*(?:ounces?|oz|pounds?|lbs?|grams?|g|ml)\\.?)\\s+(?=(?:cans?|tins?|packages?|pkgs?|packets?|bags?|box(?:es)?|jars?|bottles?)\\b)`, "i");

export function toNumber(s: string): number | null {
  const t = s.trim();
  let m = t.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (m) return Number(m[3]) ? Number(m[1]) + Number(m[2]) / Number(m[3]) : null;
  m = t.match(/^(\d+)\/(\d+)$/);
  if (m) return Number(m[2]) ? Number(m[1]) / Number(m[2]) : null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function tidy(s: string) {
  let t = s.replace(/[¼½¾⅓⅔⅛⅜⅝⅞⅕⅖⅗⅘⅙⅚]/g, (c) => ` ${VULGAR[c]}`);
  t = t
    .replace(/⁄/g, "/")
    .replace(/[–—]/g, "-")
    .replace(/[’`]/g, "'")
    .replace(/^[\s\-•*▢☐□·]+/, "")
    .replace(/(^|\s)(\d+)\s*-\s*(\d+\/\d+)(?!\s*\/)/g, "$1$2 $3") // 1-1/2
    .replace(/(\d)(?=(?:lb|lbs|oz|g|kg|ml|tbsp|tsp)\b)/gi, "$1 ")
    .replace(/\s+/g, " ")
    .trim();
  return t;
}

/** One recipe line. Lines like "salt and pepper" become two ingredients. */
export function parseIngredientLine(line: string, group: string | null = null): Ingredient[] {
  const text = line.replace(/\s+/g, " ").trim();
  if (!text) return [];
  let t = tidy(text);
  let optional = /\boptional\b|\bto taste\b|\bfor (?:garnish|garnishing|serving|topping|sprinkling)\b|\bto serve\b|\bas needed\b/i.test(t);

  if (/^(?:kosher |sea |table |fine |coarse )?salt (?:and|&|\+) (?:freshly |fresh )?(?:ground |cracked )?(?:black )?pepper\b/i.test(t)) {
    return [
      { text, qty: null, unit: null, name: "salt", optional: false, group },
      { text, qty: null, unit: null, name: "black pepper", optional: false, group },
    ];
  }

  t = t.replace(COUNT_X_SIZE, "$1 ($2) ");
  let qty: number | null = null;
  let unit: string | null = null;
  t = t.replace(/^(?:about|approximately|approx\.?|around|scant|heaping|generous)\s+/i, "");
  const range = t.match(new RegExp(`^(${NUM})\\s*(?:-|to|or)\\s*(${NUM})\\b\\s*`, "i"));
  const single = t.match(new RegExp(`^(${NUM})(?![\\d/%])\\s*`));
  if (range) {
    qty = toNumber(range[2]);
    t = t.slice(range[0].length);
  } else if (single) {
    qty = toNumber(single[1]);
    t = t.slice(single[0].length);
  } else {
    const word = t.match(/^(a|an|one|two|three|four|five|six|half)\s+(?:a\s+)?/i);
    if (word) {
      qty = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, half: 0.5 }[word[1].toLowerCase()] ?? null;
      t = t.slice(word[0].length);
    }
  }
  t = t.replace(/^x\s+/i, "");

  // "1 (14.5 ounce) can tomatoes" / "2 14-oz cans": the package size, not the amount.
  t = t.replace(/^\(([^)]*)\)\s*/, "");
  if (qty !== null) t = t.replace(new RegExp(`^${NUM}\\s*-?\\s*(?:ounces?|oz|pounds?|lbs?|grams?|g|ml)\\.?\\s+(?=(?:cans?|tins?|packages?|pkgs?|packets?|bags?|box(?:es)?|jars?|bottles?)\\b)`, "i"), "");

  t = t.replace(/^(?:large|small|medium|heaping|scant|level|generous|big)\s+(?=[a-z]+\b)/i, (m) =>
    UNIT_WORDS[t.slice(m.length).split(/[\s.]/)[0]?.toLowerCase()] ? "" : m
  );
  const fl = t.match(/^(?:fluid ounces?|fl\.? ?oz\.?)\s+/i);
  if (fl) {
    unit = "fl oz";
    t = t.slice(fl[0].length);
  } else {
    const u = t.match(/^([A-Za-z]+)\.?(?=\s|$|\()/);
    // Capital T / lower t shorthand.
    const uw = u ? (u[1] === "T" ? "tbsp" : u[1] === "t" ? "tsp" : UNIT_WORDS[u[1].toLowerCase()]) : undefined;
    if (u && uw && (qty !== null || ["pinch", "dash", "handful", "splash"].includes(uw)) && t.length > u[0].length) {
      unit = uw;
      t = t.slice(u[0].length).trim();
    }
  }
  t = t
    .replace(/^(?:\+|plus)\s+\S+\s+\S+\s+/i, "")
    .replace(/\([^()]*\)/g, " ")
    .replace(/\([^()]*\)/g, " ") // nested
    .replace(/\(.*$/, " ")
    .replace(/[()[\]]/g, " ")
    .replace(new RegExp(`^/\\s*${NUM}\\s*-?\\s*(?:ounces?|oz|pounds?|lbs?|grams?|g|kg|ml|cups?|tbsp|tsp|fl oz)\\b\\.?\\s*`, "i"), "") // 200g / 7oz
    .replace(/^of\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();
  // "juice of 1 lemon", "zest of a lime"
  const juice = t.match(/^(?:the )?(?:juice|zest)(?: and (?:juice|zest))? (?:of|from) (?:(?:\d+|a|an|one|half(?: a)?)\s+)?(.+)$/i);
  if (juice) t = juice[1];

  // Keep text up to the first comma that follows a real food word:
  // "boneless, skinless chicken breasts, cubed" → "boneless, skinless chicken breasts".
  const parts = t.split(/\s*[,;]\s*|\s+-\s+/);
  let name = parts.shift() ?? "";
  const onlyDescribes = (s: string) => {
    const strong = coreTokens(s);
    return strong.length === 0 || strong.every((w) => SOFT.has(w)) || /^(?:(?:boneless|skinless|bone-in|skin-on|fresh|freshly|frozen|large|small|medium|ripe|cooked|dried|raw|lean|finely|roughly|thinly|chopped|diced|minced|sliced|shredded|grated|peeled|organic|unsalted|kosher)\s*)+$/i.test(s);
  };
  while (parts.length && onlyDescribes(name)) name = `${name}, ${parts.shift()}`;
  // "olive oil or butter" → olive oil, but "white or yellow onion" → yellow onion.
  const either = name.match(/^(.*?)\s+(?:or|\/)\s+(.+)$/i);
  if (either) name = onlyDescribes(either[1]) ? either[2] : either[1];
  name = name
    .replace(/\s+(?:to taste|as needed|for (?:garnish|garnishing|serving|topping|sprinkling|frying|greasing|dusting).*|to serve|at room temperature|if needed|divided|optional|plus more.*|cut into.*|such as.*|like .*)$/i, "")
    .replace(/^(?:optional:?\s*)?(?:garnish:?\s*)?(?=\S)/i, "")
    .replace(/[*:.]+$/, "")
    .trim();
  if (!name) name = t || text;
  if (/\bdivided\b/i.test(text) && !/\boptional\b/i.test(text)) optional = false;
  return [{ text, qty, unit, name, optional, group }];
}

/** Turns a block of lines into ingredients; "For the sauce:" becomes a group heading. */
export function parseIngredientList(lines: string[]): Ingredient[] {
  const out: Ingredient[] = [];
  let group: string | null = null;
  for (const raw of lines) {
    const line = raw.replace(/\s+/g, " ").trim();
    if (!line) continue;
    if ((/:$/.test(line) || /^for the [a-z ]+$/i.test(line)) && !/\d/.test(line)) {
      group = line.replace(/:$/, "");
      continue;
    }
    out.push(...parseIngredientLine(line, group));
  }
  return out;
}

const FRACTIONS: [number, string][] = [
  [0.125, "⅛"], [0.25, "¼"], [1 / 3, "⅓"], [0.5, "½"], [2 / 3, "⅔"], [0.75, "¾"],
];

/** 1.5 → "1½" */
export function fmtAmount(n: number) {
  const whole = Math.floor(n + 0.001);
  const rest = n - whole;
  if (rest < 0.03) return String(whole);
  const f = FRACTIONS.find(([v]) => Math.abs(v - rest) < 0.03);
  if (f) return `${whole > 0 ? whole : ""}${f[1]}`;
  return String(Math.round(n * 100) / 100);
}

/** Short amount for the shopping list: "1½ lb", "2 cans", "3". */
export function amountLabel(i: Pick<Ingredient, "qty" | "unit">): string | null {
  if (i.qty === null) return null;
  if (!i.unit) return fmtAmount(i.qty);
  const plural = i.qty > 1 && !["oz", "lb", "g", "kg", "ml", "l", "tbsp", "tsp", "fl oz"].includes(i.unit);
  return `${fmtAmount(i.qty)} ${plural ? (/(ch|sh|x)$/.test(i.unit) ? `${i.unit}es` : `${i.unit}s`) : i.unit}`;
}
