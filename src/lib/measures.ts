/**
 * Shows a recipe for a different number of servings, or in metric or US
 * measures. Works on the recipe's own wording, so "2 cups flour, sifted"
 * becomes "240 g flour, sifted". Pure; the saved recipe never changes.
 */
import { COUNT_X_SIZE, NUM, UNIT_WORDS, type Ingredient, fmtAmount, showFractions, tidy, toNumber } from "./ingredients";

export type Measures = "original" | "us" | "metric";

interface Amount {
  lo: number | null; // the low end of "2 to 3"
  hi: number;
  unit: string | null;
  /** Added up from "1 cup plus 2 tbsp", so it needs rounding. */
  summed?: boolean;
}

const US = new Set(["cup", "oz", "lb", "fl oz", "pint", "quart", "gallon", "stick"]);
const METRIC = new Set(["g", "kg", "ml", "l"]);
const WEIGHT_G: Record<string, number> = { oz: 28.35, lb: 453.6, g: 1, kg: 1000 };
/** Kitchen measures: a cup is written as 240 ml, a tablespoon as 15 ml. */
const VOLUME_ML: Record<string, number> = { tsp: 5, tbsp: 15, cup: 240, "fl oz": 30, pint: 480, quart: 960, gallon: 3840, ml: 1, l: 1000 };

/** Grams in a level cup, for things people weigh. First match wins. */
const CUP_GRAMS: [RegExp, number][] = [
  [/\b(?:almond|hazelnut) (?:flour|meal)\b/, 96],
  [/\bcoconut flour\b/, 128],
  [/\b(?:cake|pastry|whole[- ]?wheat|rye|spelt) flour\b/, 113],
  [/\b(?:tapioca|potato) (?:flour|starch)\b/, 120],
  [/\bcorn ?(?:starch|flour)\b/, 112],
  [/\bflour\b(?! tortilla)/, 120],
  [/\b(?:powdered|confectioner'?s'?|icing) sugar\b/, 113],
  [/\bbrown sugar\b/, 213],
  [/\bsugar\b(?! snap)/, 200],
  [/\bcocoa\b/, 84],
  [/\bpeanut butter|\b(?:almond|cashew|nut) butter|\btahini\b/, 256],
  [/\bbutter\b(?!milk|nut| beans?| lettuce)/, 227],
  [/\bshortening\b/, 184],
  [/\bhoney\b/, 336],
  [/\bmolasses\b/, 340],
  [/\b(?:oats|oatmeal)\b/, 89],
  [/\bcornmeal|\bpolenta\b/, 138],
  [/\bpanko\b/, 50],
  [/\b(?:bread ?crumbs)\b/, 112],
  [/\bchocolate (?:chips|chunks)\b/, 170],
  [/\b(?:walnuts|pecans|almonds|cashews|hazelnuts|pistachios|peanuts|nuts)\b/, 115],
  [/\braisins|\bdried cranberries\b/, 140],
  [/\bparmesan|\bpecorino\b/, 100],
  [/\bcream cheese|\bricotta|\bsour cream|\b(?:greek )?yogh?urt|\bmayonnaise|\bmayo\b/, 227],
  [/\bfeta\b/, 113],
  [/\b(?:cheddar|mozzarella|monterey|colby|gruy[eè]re|swiss|provolone|mexican(?: blend)? cheese|shredded cheese|grated cheese)\b/, 113],
  [/\bcooked (?:\w+ )?rice\b|\brice\b.*\bcooked\b/, 160],
  [/\brice\b(?! (?:vinegar|wine|noodles?|paper|krispies))/, 190],
  [/\bcooked quinoa\b/, 185],
  [/\bquinoa\b/, 175],
  [/\b(?:lentils|split peas)\b/, 195],
];
const LIQUID = /\b(?:water|milk|buttermilk|cream|half and half|half-and-half|broth|stock|wine|beer|juice|oil|vinegar|coffee|soda|cider)\b(?! cheese)/;

export const isLiquid = (food: string) => LIQUID.test(food.toLowerCase());

export function cupGrams(food: string): number | null {
  const f = food.toLowerCase().replace(/\([^)]*\)/g, " ");
  // Only the food itself counts, not what's said about it later.
  const head = f.split(/,|;| plus | for /)[0];
  for (const [re, g] of CUP_GRAMS) if (re.test(head)) return g;
  return null;
}

// ---------------------------------------------------------------------------
// Rounding to amounts people can actually measure
// ---------------------------------------------------------------------------
const NICE = [0, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1];
const nearest = (n: number, step: number) => Math.round(n / step) * step;
function niceFraction(n: number) {
  const w = Math.floor(n + 1e-6);
  const f = NICE.reduce((a, b) => (Math.abs(b - (n - w)) < Math.abs(a - (n - w)) ? b : a));
  return w + f;
}
const close = (a: number, b: number, tol = 0.045) => Math.abs(a - b) <= tol * b;

const PLAIN = new Set(["tsp", "tbsp", "oz", "lb", "g", "kg", "ml", "l", "fl oz"]);
function unitText(unit: string, n: number) {
  if (PLAIN.has(unit) || n <= 1) return unit;
  return /(ch|sh|x)$/.test(unit) ? `${unit}es` : `${unit}s`;
}
const say = (n: number, unit: string) => `${fmtAmount(n)} ${unitText(unit, n)}`;

function spoons(tsp: number): string {
  if (tsp >= 2.9) {
    const t = nearest(tsp / 3, 0.5);
    if (close(t * 3, tsp, 0.09)) return say(t, "tbsp");
    const whole = Math.floor(tsp / 3 + 0.01);
    const rest = nearest(tsp - whole * 3, 0.5);
    return rest > 0 ? `${say(whole, "tbsp")} + ${say(rest, "tsp")}` : say(whole, "tbsp");
  }
  if (tsp < 0.1) return "a pinch of";
  return say(tsp < 0.19 ? 0.125 : tsp < 1 ? nearest(tsp, 0.25) || 0.25 : nearest(tsp, 0.25), "tsp");
}

function cups(c: number): string {
  if (c < 0.24) return spoons(c * 48);
  const nice = niceFraction(c);
  if (c >= 4) return say(nearest(c, 0.25), "cup");
  if (close(nice, c)) return say(nice, "cup");
  const w = Math.floor(c);
  const under = [...NICE].reverse().find((f) => w + f <= c + 1e-6) ?? 0;
  const base = w + under;
  const tbsp = nearest((c - base) * 16, 0.5);
  return tbsp > 0 ? `${say(base, "cup")} + ${say(tbsp, "tbsp")}` : say(base, "cup");
}

function pounds(oz: number): string {
  if (oz >= 16 || close(oz, 12, 0.02) || close(oz, 8, 0.02)) {
    const lb = oz / 16;
    const q = nearest(lb, 0.25);
    if (close(q, lb, 0.03)) return say(q, "lb");
    return say(Math.round(lb * 10) / 10, "lb");
  }
  return say(oz < 1 ? nearest(oz, 0.05) || 0.05 : oz < 4 ? nearest(oz, 0.25) : nearest(oz, 0.5), "oz");
}

function metric(n: number, small: "g" | "ml", big: "kg" | "l"): string {
  if (n >= 1000) return `${Math.round(n / 50) / 20} ${big}`;
  const r = n < 10 ? nearest(n, 0.5) || 0.5 : n < 50 ? Math.round(n) : n < 250 ? nearest(n, 5) : nearest(n, 10);
  return r >= 1000 ? `1 ${big}` : `${r} ${small}`;
}

/** One amount in its own family of units, rounded sensibly. */
function own(n: number, unit: string | null, food: string): string {
  switch (unit) {
    case "tsp":
      return spoons(n);
    case "tbsp":
      return n >= 4 ? (close(niceFraction(n / 16), n / 16, 0.02) ? cups(n / 16) : n >= 8 ? cups(n / 16) : say(nearest(n, 0.5), "tbsp")) : spoons(n * 3);
    case "cup":
      return cups(n);
    case "oz":
      return LIQUID.test(food) ? say(nearest(n, 0.5) || 0.5, "oz") : pounds(n);
    case "lb":
      return n < 0.24 ? pounds(n * 16) : close(niceFraction(n), n, 0.03) ? say(niceFraction(n), "lb") : pounds(n * 16);
    case "g":
    case "kg":
      return metric(n * WEIGHT_G[unit], "g", "kg");
    case "ml":
    case "l":
      return metric(n * VOLUME_ML[unit], "ml", "l");
    case "pinch":
    case "dash":
    case "splash":
    case "handful":
    case "sprig":
      return say(Math.max(1, Math.round(n)), unit);
    case null: {
      // Nobody cracks a third of an egg.
      if (/^\s*(?:(?:extra[- ])?(?:large|medium|small|jumbo)\s+|whole\s+|fresh\s+|beaten\s+|free[- ]range\s+)*eggs?\b(?! noodles?|plants?| wash| rolls?)/i.test(food) || /^\s*(?:dried |fresh )?bay lea/i.test(food)) return String(Math.max(1, Math.round(n)));
      return fmtAmount(n >= 10 ? Math.round(n) : n < 0.24 ? 0.25 : niceFraction(n));
    }
    default:
      return say(n < 0.24 ? 0.25 : n >= 10 ? Math.round(n) : niceFraction(n), unit);
  }
}

function toMetric(n: number, unit: string, food: string, asWritten: boolean): string {
  if (unit === "stick") return /butter|margarine/i.test(food) ? metric(n * 113, "g", "kg") : own(n, unit, food);
  if (unit === "fl oz" || (unit === "oz" && LIQUID.test(food.toLowerCase()))) return metric(n * 30, "ml", "l");
  if (WEIGHT_G[unit]) return metric(n * WEIGHT_G[unit], "g", "kg");
  const ml = n * VOLUME_ML[unit];
  const g = cupGrams(food);
  if (unit === "tsp" || unit === "tbsp") {
    // Spoons are used everywhere, except butter, which gets weighed.
    return ml >= 15 && g === 227 && /butter/i.test(food) ? metric((ml / 240) * g, "g", "kg") : asWritten ? say(n, unit) : own(n, unit, food);
  }
  return g ? metric((ml / 240) * g, "g", "kg") : metric(ml, "ml", "l");
}

function toUs(n: number, unit: string, food: string): string {
  if (unit === "ml" || unit === "l") return cups((n * VOLUME_ML[unit]) / 240);
  const g = n * WEIGHT_G[unit];
  const per = cupGrams(food);
  if (per) return cups(g / per);
  return LIQUID.test(food.toLowerCase()) ? cups(g / 240) : pounds(g / 28.35);
}

function one(n: number, unit: string | null, food: string, to: Measures, asWritten = false): string {
  if (unit && to === "metric" && (US.has(unit) || unit === "tsp" || unit === "tbsp")) return toMetric(n, unit, food, asWritten);
  if (unit && to === "us" && METRIC.has(unit)) return toUs(n, unit, food);
  return asWritten ? (unit ? say(n, unit) : fmtAmount(n)) : own(n, unit, food);
}

function show(a: Amount, factor: number, food: string, to: Measures): string {
  const plain = factor === 1 && !a.summed;
  const hi = one(a.hi * factor, a.unit, food, to, plain);
  if (a.lo === null) return hi;
  const lo = one(a.lo * factor, a.unit, food, to, plain);
  if (lo === hi) return hi;
  const num = /^[\d.¼½¾⅓⅔⅛]+/;
  const unit = (s: string) => s.replace(num, "").trim().replace(/(?<=ch|sh|x)es$|s$/, "");
  // "2 cups to 3 cups" reads better as "2 to 3 cups".
  if (unit(lo) === unit(hi) && !lo.includes("+")) return `${lo.match(num)?.[0] ?? lo} to ${hi}`;
  // Two ends in different units: stay with the recipe's own.
  if (a.unit === "tbsp" || a.unit === "tsp" || a.unit === "cup") {
    const round = (n: number) => (a.unit === "cup" ? niceFraction(n) : nearest(n, a.unit === "tsp" ? 0.25 : 0.5));
    const [x, y] = [round(a.lo * factor), round(a.hi * factor)];
    if (x > 0 && y > x && !/ (?:g|kg|ml|l)$/.test(hi)) return `${fmtAmount(x)} to ${say(y, a.unit)}`;
  }
  return `${lo} to ${hi}`;
}

// ---------------------------------------------------------------------------
// Finding measures in text
// ---------------------------------------------------------------------------
const MEASURE_WORDS = Object.keys(UNIT_WORDS)
  .filter((w) => (US.has(UNIT_WORDS[w]) || METRIC.has(UNIT_WORDS[w]) || UNIT_WORDS[w] === "tsp" || UNIT_WORDS[w] === "tbsp") && !["c", "tb", "l", "stick", "sticks"].includes(w))
  .sort((a, b) => b.length - a.length)
  .join("|");
const MEASURE = String.raw`(${NUM})(?:\s*(?:-|to|or)\s*(${NUM}))?\s*-?\s*(fluid ounces?|fl\.?\s?oz|${MEASURE_WORDS})\b\.?`;

const unitOf = (w: string) => (/^fl/i.test(w) ? "fl oz" : w === "T" ? "tbsp" : UNIT_WORDS[w.toLowerCase()] ?? null);
function amount(a: string, b: string | undefined, unit: string | null): Amount | null {
  const x = toNumber(a);
  const y = b ? toNumber(b) : null;
  if (x === null) return null;
  return y !== null && y > x ? { lo: x, hi: y, unit } : { lo: null, hi: x, unit };
}
const isIn = (unit: string | null, to: Measures) => !!unit && (to === "metric" ? METRIC : US).has(unit);

function lengths(t: string, to: Measures): string {
  if (to === "metric") {
    const cm = (s: string) => {
      const n = (toNumber(s) ?? 0) * 2.54;
      return n < 1 ? `${nearest(n, 0.5) || 0.5}` : `${n < 6 ? nearest(n, 0.5) : Math.round(n)}`;
    };
    return t
      .replace(new RegExp(`(${NUM})\\s*(?:-?\\s*inch(?:es)?)?\\s*(?:x|×|by)\\s*(${NUM})\\s*-?\\s*inch(?:es)?\\b`, "gi"), (_, a, b) => `${cm(a)} x ${cm(b)} cm`)
      .replace(new RegExp(`(${NUM})\\s*(?:-|to)\\s*(${NUM})\\s*-?\\s*inch(?:es)?\\b`, "gi"), (_, a, b) => `${cm(a)} to ${cm(b)} cm`)
      .replace(new RegExp(`(${NUM})\\s*-?\\s*inch(?:es)?\\b`, "gi"), (_, a) => ((toNumber(a) ?? 0) < 0.39 ? `${Math.round((toNumber(a) ?? 0) * 25.4)} mm` : `${cm(a)} cm`));
  }
  const inch = (s: string) => fmtAmount(niceFraction((toNumber(s) ?? 0) / 2.54) || 0.25);
  return t
    .replace(new RegExp(`(${NUM})\\s*(?:cm)?\\s*(?:x|×|by)\\s*(${NUM})\\s*-?\\s*cm\\b`, "gi"), (_, a, b) => `${inch(a)} x ${inch(b)} inch`)
    .replace(new RegExp(`(${NUM})\\s*-?\\s*cm\\b`, "gi"), (_, a) => `${inch(a)} inch`);
}

/** Oven settings as cookbooks print them. */
const OVEN: Record<number, number> = { 250: 120, 275: 135, 300: 150, 325: 165, 350: 175, 375: 190, 400: 200, 425: 220, 450: 230, 475: 245, 500: 260 };

function temperatures(t: string, to: Measures): string {
  const deg = String.raw`\s*(?:°|º|˚|degrees?|deg\.?)?\s*`;
  const F = String.raw`(\d{2,3})${deg}F(?:ahrenheit)?\b`;
  const C = String.raw`(\d{2,3})${deg}C(?:elsius|entigrade)?\b`;
  const fan = String.raw`(?:\s*fan)?`;
  // Both are written already: keep the one asked for.
  t = t.replace(new RegExp(`${F}\\s*(?:[(/|]|or)\\s*(?:about )?${C}${fan}\\)?`, "gi"), (_, f, c) => (to === "metric" ? `${c}°C` : `${f}°F`));
  t = t.replace(new RegExp(`${C}${fan}\\s*(?:[(/|]|or)\\s*(?:about )?${F}\\)?`, "gi"), (_, c, f) => (to === "metric" ? `${c}°C` : `${f}°F`));
  if (to === "metric") {
    const c = (f: string) => {
      const n = ((Number(f) - 32) * 5) / 9;
      if (OVEN[Number(f)]) return `${OVEN[Number(f)]}°C`;
      return `${n > 120 ? nearest(n, 5) : Math.round(n)}°C`; // exact for meat, rounded for ovens
    };
    // "350 degrees" with no letter: ovens don't reach that in Celsius.
    return t.replace(new RegExp(F, "gi"), (_, f) => c(f)).replace(/(\d{3})\s*(?:°|º|˚|degrees?)(?!\s*[CF]\b)/gi, (m, f) => (Number(f) >= 275 ? c(f) : m));
  }
  return t.replace(new RegExp(C, "gi"), (_, c) => {
    const n = (Number(c) * 9) / 5 + 32;
    return `${n > 250 ? nearest(n, 25) : Math.ceil(n)}°F`;
  });
}

/** Measures, temperatures and pan sizes inside a sentence. */
export function convertText(text: string, to: Measures, factor = 1): string {
  if (to === "original" && factor === 1) return text;
  let t = tidyKeep(text);
  // "1 cup (240 ml)" and "200 g / 7 oz": both are written, keep the one asked for.
  t = t.replace(new RegExp(`${MEASURE}\\s*(?:\\(\\s*(?:about |approx\\.? |~)?${MEASURE}\\s*\\)|/\\s*${MEASURE})`, "gi"), (m, a, a2, au, b, b2, bu, c, c2, cu, at: number, all: string) => {
    const x = amount(a, a2, unitOf(au));
    const y = amount(b ?? c, b2 ?? c2, unitOf(bu ?? cu));
    if (!x || !y || to === "original") return m;
    const pick = isIn(y.unit, to) && !isIn(x.unit, to) ? y : x;
    return show(pick, factor, foodAfter(all, at + m.length), to);
  });
  t = t.replace(new RegExp(MEASURE, "gi"), (m, a, b, u, at: number, all: string) => {
    const x = amount(a, b, unitOf(u));
    if (!x) return m;
    if (factor === 1 && (to === "original" || !(to === "metric" ? US : METRIC).has(x.unit ?? ""))) return m;
    return show(x, factor, foodAfter(all, at + m.length), to);
  });
  if (to === "original") return t;
  return temperatures(lengths(t, to), to);
}
const foodAfter = (s: string, at: number) => s.slice(at).split(/[.,;:()]/)[0].trim().split(/\s+/).slice(0, 5).join(" ").replace(/^of (?:the )?/i, "");
/** Same clean-up as ingredient parsing, but keeps the sentence's own punctuation. */
const tidyKeep = (s: string) => s.replace(/(?:\d\s*)?[¼½¾⅓⅔⅛⅜⅝⅞]/g, (m) => tidy(m).trim()).replace(/(\d)⁄(\d)/g, "$1/$2");

// ---------------------------------------------------------------------------
// Ingredient lines
// ---------------------------------------------------------------------------
const WORD_NUMBERS: Record<string, string> = { a: "1", an: "1", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", half: "1/2" };
const NOT_FOOD = /(?:ed|ly)$|^(?:thin|thick|fresh|large|small|medium|halves|whole|raw|cold|warm|ripe|each|total|optional|more|size|sized|skin-on|bone-in|boneless|skinless|juice|zest|only|half|diagonally|crosswise|lengthwise|into|or|and|for|in|with|without|to|plus|about|on|the)$/i;
const NO_PLURAL = /s$|^(?:garlic|ginger|celery|broccoli|cauliflower|cilantro|parsley|basil|thyme|rosemary|lettuce|spinach|kale|corn|fennel|beef|pork|lamb|salmon|cod|tuna|shrimp|fish|bacon|ham|bread|cheese|water|salt|pepper|rice|pasta|chicken|turkey|cabbage|asparagus|butter|dough|stock|broth|mix|sauce|paste|oil|squash)$/i;

/** "2 large eggs" for one becomes "1 large egg", and the other way round. */
function matchNumber(food: string, was: number, now: number): string {
  if (was > 1 === now > 1) return food;
  const cut = food.search(/[,;(]| - /);
  const head = cut < 0 ? food : food.slice(0, cut);
  const words = head.split(" ");
  const stop = words.findIndex((w, i) => i > 0 && /^(?:for|in|with|without|to|plus|about|cut|or|and|from|on|of)$/i.test(w));
  let i = (stop < 0 ? words.length : stop) - 1;
  while (i > 0 && (NOT_FOOD.test(words[i]) || !words[i])) i--;
  const w = words[i];
  if (!w || !/^[a-zé'-]{3,}$/i.test(w) || NOT_FOOD.test(w)) return food;
  if (now > 1) {
    if (NO_PLURAL.test(w) && !/^pepper$/i.test(w)) return food;
    if (/^pepper$/i.test(w) && !/bell|chil|jalap|serrano|red|green|yellow|orange|poblano|banana/i.test(head)) return food;
    words[i] = /(?:ch|sh|x|ss)$/i.test(w) ? `${w}es` : /(?:potat|tomat)o$/i.test(w) ? `${w}es` : /leaf$/i.test(w) ? w.replace(/leaf$/i, "leaves") : /loaf$/i.test(w) ? w.replace(/loaf$/i, "loaves") : /[^aeiou]y$/i.test(w) ? w.replace(/y$/i, "ies") : `${w}s`;
  } else {
    if (!/s$/i.test(w) || /(?:ss|us|is)$/i.test(w) || /^(?:oats|molasses|greens|noodles|sprouts|beans|peas|lentils|capers|chives|hummus)$/i.test(w)) return food;
    words[i] = /(?:ch|sh|x|ss)es$/i.test(w) || /oes$/i.test(w) ? w.slice(0, -2) : /leaves$/i.test(w) ? w.replace(/leaves$/i, "leaf") : /loaves$/i.test(w) ? w.replace(/loaves$/i, "loaf") : /ies$/i.test(w) ? w.replace(/ies$/i, "y") : w.slice(0, -1);
  }
  return words.join(" ") + (cut < 0 ? "" : food.slice(cut));
}

const VOL_OR_WEIGHT = (u: string | null) => (u && WEIGHT_G[u] ? "w" : u && VOLUME_ML[u] ? "v" : null);

/** An ingredient line for `factor` times the recipe, in the measures asked for. */
export const showIngredient = (text: string, factor = 1, to: Measures = "original") => showFractions(ingredientFor(text, factor, to));
/** A step in the measures asked for. */
export const showStep = (text: string, to: Measures) => showFractions(convertText(text, to));

function ingredientFor(text: string, factor: number, to: Measures): string {
  if (factor === 1 && to === "original") return text;
  let t = tidy(text);
  let before = "";
  const about = t.match(/^(?:about|approximately|approx\.?|around|scant|heaping|generous)\s+/i);
  if (about) [before, t] = [about[0], t.slice(about[0].length)];
  const juice = t.match(/^((?:the )?(?:juice|zest)(?: and (?:juice|zest))? (?:of|from) )(.+)$/i);
  if (juice) [before, t] = [before + juice[1], juice[2]];

  const word = t.match(/^(half an?|half|an?|one|two|three|four|five|six)\s+(?=[a-z(\d])/i);
  if (word) t = `${WORD_NUMBERS[word[1].toLowerCase().split(" ")[0]]} ${t.slice(word[0].length)}`;

  // "2 - 15 oz cans" is two cans, not 2 to 15 ounces.
  t = t.replace(COUNT_X_SIZE, "$1 ($2) ");

  const lead = t.match(new RegExp(`^(${NUM})(?:\\s*(?:-|to|or)\\s*(${NUM}))?(?![\\d/%])\\s*(?:x\\s+)?`, "i"));
  // "14 oz can", with no count in front, is one can.
  const bare = t.match(new RegExp(`^${NUM}\\s*-?\\s*(?:ounces?|oz|pounds?|lbs?|grams?|g|ml)\\.?\\s+(?:cans?|tins?|packages?|pkgs?|packets?|bags?|box(?:es)?|jars?|bottles?)\\b`, "i"));
  if (bare) t = `1 ${t}`;
  if (!lead && !bare) return finish(before + convertText(t, to), text);
  const first = bare ? { a: "1", b: undefined, len: 2 } : { a: lead![1], b: lead![2], len: lead![0].length };
  let rest = t.slice(first.len).replace(/^-\s*(?=[a-z])/i, "");

  // The size of each one: "(14.5 oz) can", "14-oz cans", "(8 oz) steaks".
  let size = "";
  const paren = rest.match(/^\([^)]*\)\s*/) ?? rest.match(new RegExp(`^${NUM}\\s*-?\\s*(?:ounces?|oz|pounds?|lbs?|grams?|g|ml|inch(?:es)?|cm)\\b\\.?\\s*-?\\s*(?=[a-z])`, "i"));
  if (paren) {
    size = convertText(paren[0].trim(), to);
    size = `${size.startsWith("(") ? size : `(${size})`} `;
    rest = rest.slice(paren[0].length);
  }
  let adj = "";
  const sized = rest.match(/^(?:large|small|medium|heaping|scant|level|generous|big)\s+(?=([a-z]+))/i);
  if (sized && UNIT_WORDS[sized[1].toLowerCase()]) {
    adj = sized[0];
    rest = rest.slice(adj.length);
  }

  let unit: string | null = null;
  const fl = rest.match(/^(?:fluid ounces?|fl\.? ?oz\.?)(?=\s|$)\s*/i);
  const u = rest.match(/^([A-Za-z]+)\.?(?=\s|$|\(|\/|,)\s*/);
  if (fl) [unit, rest] = ["fl oz", rest.slice(fl[0].length)];
  else if (u) {
    const w = u[1] === "T" ? "tbsp" : u[1] === "t" ? "tsp" : UNIT_WORDS[u[1].toLowerCase()];
    if (w && rest.length > u[0].length) [unit, rest] = [w, rest.slice(u[0].length)];
  }
  if (!unit) rest = rest.replace(/^of an? /i, ""); // "1/2 of an onion"
  const lines = amount(first.a, first.b, unit);
  if (!lines) return finish(before + convertText(t, to), text);

  // "1 inch fresh ginger"
  const long = !unit && rest.match(/^-?(inch(?:es)?|cm)\b/i);
  if (long) {
    const n = `${lines.lo !== null ? `${Math.round(lines.lo * factor * 100) / 100} to ` : ""}${Math.round(lines.hi * factor * 100) / 100} ${/^cm/i.test(long[1]) ? "cm" : "inch"}`;
    return finish(`${before}${to === "original" ? n : lengths(n, to)}${rest.slice(long[0].length)}`, text);
  }

  // "1 cup plus 2 tbsp flour" is one amount.
  const plus = rest.match(new RegExp(`^(?:plus|\\+|and|&)\\s+${MEASURE}\\s*`, "i"));
  if (plus && unit && lines.lo === null) {
    const more = amount(plus[1], plus[2], unitOf(plus[3]));
    if (more && VOL_OR_WEIGHT(unit) && VOL_OR_WEIGHT(unit) === VOL_OR_WEIGHT(more.unit)) {
      const table = VOL_OR_WEIGHT(unit) === "w" ? WEIGHT_G : VOLUME_ML;
      lines.hi += (more.hi * table[more.unit!]) / table[unit];
      lines.summed = true;
      rest = rest.slice(plus[0].length);
    }
  }

  // The same amount in other measures: "(240 ml)", "/ 7 oz".
  let picked = lines;
  let also = "";
  const alt = rest.match(new RegExp(`^(?:\\(\\s*(?:about |approx\\.? |~)?${MEASURE}\\s*\\)|/\\s*${MEASURE})\\s*`, "i"));
  if (alt && unit) {
    const other = amount(alt[1] ?? alt[4], alt[2] ?? alt[5], unitOf(alt[3] ?? alt[6]));
    if (other) {
      rest = rest.slice(alt[0].length);
      if (to === "original") also = `(${show(other, factor, rest, to)}) `;
      else if (isIn(other.unit, to) && !isIn(unit, to)) picked = other;
    }
  }

  // Later brackets: "(about 1 lb)" is the total and scales, "(8 oz each)" doesn't.
  rest = rest.replace(/\([^()]*\)/g, (p) => (to !== "original" || new RegExp(MEASURE, "i").test(p) ? convertText(p, to, factor === 1 || /\beach\b|\bper\b|\bapiece\b/i.test(p) ? 1 : factor) : p));
  if (to !== "original") rest = rest.replace(/^[^(]+|\)[^(]*/g, (p) => convertText(p, to));

  const food = unit ? rest : adj + rest;
  const said = show(picked, factor, food, to);
  const now = unit ? 2 : toPlain(said);
  const tail = unit ? food : matchNumber(food, lines.hi, now);
  return finish(`${before}${sizeAfter(said, size)}${also}${tail}`, text);
}

const sizeAfter = (said: string, size: string) => {
  if (!size) return `${said} `;
  // "2 (14 oz) cans": the size sits between the number and the unit.
  const m = said.match(/^([\d.¼½¾⅓⅔⅛]+(?: to [\d.¼½¾⅓⅔⅛]+)?)(\s+.*)?$/);
  return m ? `${m[1]} ${size}${(m[2] ?? "").trim()}${m[2] ? " " : ""}` : `${said} ${size}`;
};

const GLYPH: Record<string, number> = { "¼": 0.25, "½": 0.5, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 0.125 };
/** Last number in "1½" or "2 to 3½". */
function toPlain(s: string): number {
  const m = s.match(/(\d*\.?\d*)([¼½¾⅓⅔⅛])?\s*$/);
  return m ? Number(m[1] || 0) + (m[2] ? GLYPH[m[2]] : 0) : 1;
}

const finish = (s: string, fallback: string) => s.replace(/\ba pinch of of\b/, "a pinch of").replace(/\s+/g, " ").replace(/\s+([,;.)])/g, "$1").trim() || fallback;

// ---------------------------------------------------------------------------
// Servings
// ---------------------------------------------------------------------------
export interface Yield {
  /** What the recipe makes, e.g. 4, or null when it doesn't say. */
  base: number | null;
  /** "servings", "cookies" … */
  noun: string;
  /** How much one tap changes it. */
  step: number;
}

export function readYield(servings: string | null): Yield {
  const t = servings ? tidy(servings) : "";
  const m = t.match(new RegExp(`(${NUM})(?:\\s*(?:-|to)\\s*(${NUM}))?\\s*(?:(?:large|small|medium|big)\\s+)?([a-z]+)?`, "i"));
  const base = m ? toNumber(m[1]) : null;
  // "Makes 1 loaf": there's nothing to count, so offer half, double and so on.
  if (!base || base > 500 || (base <= 1 && !/serv|person|people|portion|^1$/i.test(t))) return { base: null, noun: "servings", step: 0.5 };
  const raw = m![3]?.toLowerCase();
  const noun = raw && !/^(?:servings?|people|persons?|portions?|serves|inch(?:es)?|x|to|cups?|quarts?|as|main|side|adults?|generous|or|about|depending)$/.test(raw) ? (raw.endsWith("s") ? raw : `${raw}s`) : "servings";
  return { base, noun: /^(?:cups?|quarts?)$/.test(raw ?? "") ? `${raw!.replace(/s$/, "")}s` : noun, step: base < 12 ? 1 : Math.max(1, Math.round(base / 4)) };
}

const singularNoun = (n: string) => (/oaves$/.test(n) ? n.replace(/ves$/, "f") : /ies$/.test(n) && n !== "cookies" && n !== "brownies" && n !== "smoothies" ? n.replace(/ies$/, "y") : n.replace(/s$/, ""));

/** "6 servings", "18 cookies", or "1½ times the recipe" when it doesn't say how many. */
export function yieldLabel(y: Yield, times: number): string {
  if (y.base === null) return times === 1 ? "1 batch" : `${fmtAmount(times)} batch${times > 1 ? "es" : ""}`;
  const n = Math.round(y.base * times * 100) / 100;
  return `${fmtAmount(n)} ${n === 1 ? singularNoun(y.noun) : y.noun}`;
}

/** The next amount up or down, as a multiple of the recipe. Null at the end of the range. */
export function stepYield(y: Yield, times: number, dir: 1 | -1): number | null {
  const base = y.base ?? 1;
  const now = base * times;
  // Land on whole steps even when the recipe starts between them.
  const next = dir > 0 ? (Math.floor(now / y.step + 1e-6) + 1) * y.step : (Math.ceil(now / y.step - 1e-6) - 1) * y.step;
  return next < y.step - 1e-6 || next / base > 50 ? null : next / base;
}

/** The recipe's ingredients for `factor` times the recipe, for stock checks and the list. */
export function scaleIngredients(list: Ingredient[], factor: number): Ingredient[] {
  return factor === 1 ? list : list.map((i) => (i.qty === null ? i : { ...i, qty: i.qty * factor }));
}

const SOLD_WHOLE = new Set(["can", "package", "bag", "box", "jar", "bottle", "bunch", "head", "stick"]);
/** Shopping-list wording for an amount. Nobody sells 1¼ onions, so whole things round up. */
export function listAmount(i: Pick<Ingredient, "qty" | "unit" | "name">, to: Measures = "original"): string | null {
  if (i.qty === null) return null;
  if (i.unit === null || SOLD_WHOLE.has(i.unit)) return own(Math.max(1, Math.ceil(i.qty - 0.05)), i.unit, i.name);
  return one(i.qty, i.unit, i.name, to);
}

/** Do the steps name amounts that a bigger or smaller batch would change? */
export const stepsNameAmounts = (steps: string[]) => steps.some((s) => new RegExp(MEASURE, "i").test(tidyKeep(s)));
