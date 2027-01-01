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

const GLYPHS = Object.fromEntries(Object.entries(VULGAR).map(([glyph, f]) => [f, glyph]));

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

  // "(you can use baby back!) Got mine from @butcher_box"
  t = t.replace(/(?<=[)!.])\s+(?:I\s+)?(?:got|get|buy|bought|ordered?)\s+(?:mine|these|this|them|it)\s+(?:from|at)\s+@?[\w.&' ]{2,40}!?$/i, "");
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
  // A spoon of "pepper" is the black kind, as in "salt and pepper".
  if (/^(?:tsp|tbsp|pinch|dash)$/.test(unit ?? "") && /^(?:(?:freshly|fresh|ground|cracked)\s+)*pepper$/i.test(name) && !/\bpepper\b.*\b(?:chopped|diced|minced|sliced|seeded|deseeded|cored|julienned|roasted|grilled|strips|cubed|finely)\b/i.test(text)) name = "black pepper";
  if (/\bdivided\b/i.test(text) && !/\boptional\b/i.test(text)) optional = false;
  return [{ text, qty, unit, name, optional, group }];
}

// ---------------------------------------------------------------------------
// Copying a caption can lose its line breaks: "2 tbsp pickle juice 1 tsp
// onion powder Salt to taste 1/2 tsp cayenne". These put them back.
// ---------------------------------------------------------------------------
const AMT = String.raw`(?:\d+\s*[¼½¾⅓⅔⅛⅜⅝⅞]|[¼½¾⅓⅔⅛⅜⅝⅞]|\d+(?:\s+|-)\d+[/⁄]\d+|\d+[/⁄]\d+|\d*\.\d+|\d+)`;
const AMT_AT = new RegExp(`^(?:${AMT})(?:\\s*(?:-|–|—|to|or)\\s*(?:${AMT}))?(?![\\d/⁄%°.x×"”″])\\s*`, "i");
/** After one of these, a number belongs to what came before: "cut into 4 slices", "1/4 cup plus 2 tbsp". */
const HOLDS_ON = /(?:^|[\s(])(?:into|in|at|of|to|plus|or|and|about|for|by|with|per|from|make|making|yields?|form|every|over|less|other|additional|another|the|dissolving|use|each|than|remaining|only|minus|equal|substitute|preferably|but|approx\.?|approximately|around|roughly|x|size|no\.?|step|serves|makes|makes about)$|[-+/x×&,=:(#~<>]$/i;
/** "For the sauce: 1/2 cup mayonnaise" is a heading and an item. */
const HEADING_BEFORE = /^(?!optional|garnish)[^:\d(]{2,45}:$/i;
const NOT_FOOD_NEXT = /^(?:inch(?:es)?|in\.|cm|mm|min(?:ute)?s?|h(?:ou)?rs?|secs?|seconds?|days?|weeks?|degrees?|deg|percent|servings?|people|persons?|pieces?|slices?|halves|quarters|wedges|chunks|strips|cubes|parts?|each|total|more|to|or|and|x|by|of|for|times?|ingredients?|calories|cal|kcal|carbs?|protein|step|steps|per|ish)\b/i;
const SIZE_WORD = /^(?:(?:extra[- ])?large|medium|small|whole|big|heaping|scant|level|ripe|fresh|full|generous)\s+/i;
/** Things recipes list with no amount. Only looked for in lines that have run together. */
const BARE_START = /(?:(?:Kosher|Sea|Table|Flaky|Fine|Coarse)\s+[Ss]alt|Salt|Freshly\s+(?:ground|cracked)|(?:Black\s+[Pp]epper|Pepper)(?=\s+to\s+taste)|Pinch\s+of|Dash\s+of|Handful\s+of|(?:Juice|Zest)\s+(?:and\s+\w+\s+)?(?:of|from)|(?:Vegetable\s+oil|Canola\s+oil|Olive\s+oil|Peanut\s+oil|Neutral\s+oil|Avocado\s+oil|Oil)\s+for|(?:Nonstick\s+)?[Cc]ooking\s+[Ss]pray|(?:Fresh|Chopped|Sliced|Minced|Grated|Shredded|Lemon|Lime)\s+[\p{L} ]{2,30}?\s(?:for|to)\s+(?:garnish|serving|serve|topping|taste))/u;

/** Lists copied with their ticks and dots: "✅ 1 cup rice ✅ 2 cups water". */
const BULLET = /(?:^|\s)[✅✔☑☐□■●○•▪▫◦‣➡👉🔸🔹🔶🔷⭐·*]\uFE0F?\s*/gu;
/** Packages, and words that only describe: "10.5 oz can", "8 oz room temperature", "3 cups cooked". */
const PACKED = /^(?:cans?|tins?|bags?|bottles?|box(?:es)?|jars?|packages?|pkgs?|packets?|packs?|envelopes?|containers?|tubs?|cartons?|pouch(?:es)?|tubes?|sleeves?|blocks?|bricks?|logs?|trays?|bars?|rolls?|wheels?|cases?|sachets?|cups?)$/i;
const DESCRIBES = /^(?:about|approx|approximately|roughly|around|plus|minus|or|and|of|in|on|the|a|an|to|for|from|with|without|into|per|each|total|net|wt|weight|size|sizes|style|brand|variety|flavou?r|kind|type|your|favou?rite|any|like|such|as|if|you|can|extra|more|less|half|full|low|reduced|fat|sodium|sugar-free|free|part|skim|moisture|family|value|party|snack|large|medium|small|big|mini|jumbo|regular|standard|whole|raw|dry|wet|dried|fresh|frozen|refrigerated|cold|warm|hot|cool|soft|dark|semi-?sweet|bittersweet|active|firm|ripe|lean|plain|pure|organic|original|classic|instant|quick|unsalted|salted|unsweetened|sweetened|boneless|skinless|bone|bone-in|skin|skin-on|cooked|uncooked|room|temperature|temp|melted|mix|thick|thin|cut|florets?|cubes?|pieces?|chunks?|strips?|halves|quarters|optional|needed|taste|divided|leftover|store|bought|homemade|at|not|no|is|are|also|equals?)$/i;
const describes = (w: string) => w.length < 2 || DESCRIBES.test(w) || PACKED.test(w) || /[^e]ed$/i.test(w) || (/[^l]ly$/i.test(w) && !/^(?:jelly|barley)$/i.test(w));
const stem = (w: string) => w.toLowerCase().replace(/(?:oes|es|s)$/, (e) => (e === "oes" ? "o" : ""));
/** The words that name a food. */
const foodWords = (s: string) =>
  s.replace(/\([^)]*\)/g, " ").split(/[^\p{L}'’-]+/u).filter((w) => w && !describes(w) && !w.split("-").every((x) => describes(x)));

const parensOpen = (s: string) => (s.match(/\(/g)?.length ?? 0) > (s.match(/\)/g)?.length ?? 0);
/** Has a word that could be food, not only amounts, sizes and a unit. "1/8 tsp clove" does: its unit comes first. */
const hasFood = (s: string) => {
  const w = s.replace(/\([^)]*\)/g, " ").split(/[^\p{L}]+/u).filter((x) => x && !/^(?:large|medium|small|whole|heaping|scant|level|extra|about|approx|approximately|fluid|fl)$/i.test(x));
  if (w[0] && UNIT_WORDS[w[0].toLowerCase()]) w.shift();
  return w.some((x) => x.length > 2);
};

/** Units that can also be the size of one thing: "4 steaks 8 oz each". */
const SIZES = /^(?:oz|fl oz|lb|g|kg|ml|l)$/;
const upToNextAmount = (s: string) => {
  const next = Array.from(s.matchAll(new RegExp(`\\s+(?=${AMT}(?:\\s|[a-z]|$))`, "gi"))).find((m) => /[\p{L}),;]$/u.test(s.slice(0, m.index)) && !HOLDS_ON.test(s.slice(0, m.index)));
  return (next ? s.slice(0, next.index) : s).replace(/[,;]$/, "");
};

const LEAD = String.raw`(?:about |around |heaping |scant |generous )?`;
const SHARED = String.raw`${LEAD}(?:(?:${AMT})(?:\s*(?:-|–|—|to|or)\s*(?:${AMT}))?|an?|one|two|three|half an?)?\s*(?:(?:heaping|scant|level|large|small|big|generous)\s+)?(\p{L}+)\.?`;
/** "1 tbsp of each: salt, cumin", "1 tsp each salt and cumin" */
const EACH_FIRST = new RegExp(`^(${SHARED})\\s*,?\\s+(?:of\\s+)?each(?:\\s+of(?:\\s+(?:the following|these))?)?\\s*(?:[:–—-]\\s*|\\s)(?=\\S)(.+)$`, "iu");
/** "Salt and cumin, 1 tsp each" */
const EACH_LAST = new RegExp(`^([^\\d¼½¾⅓⅔⅛⅜⅝⅞]+?)\\s*(?:[,:;(–—-]\\s*|\\s)(${SHARED})\\s+(?:of\\s+)?each\\)?[.!]?$`, "iu");
/** "1 tsp salt and cumin, each" */
const EACH_END = new RegExp(`^(${SHARED})\\s+(?:of\\s+)?([^\\d¼½¾⅓⅔⅛⅜⅝⅞]+?),?\\s+each[.!]?$`, "iu");
/** Said about the whole list, or the last thing in it. */
const EACH_TAIL = /\s*(?:,\s*)?(?:\b(?:plus|or (?:more|less|to taste)|to taste|for (?:the|your|garnish(?:ing)?|serving|topping|sprinkling|brushing|frying)|as needed|(?:\p{L}+ed|ground|cut|torn|split|left) (?:in|into|to|at|on|with|together|until|overnight|lengthwise|crosswise|for)|combined|mixed|whisked|stirred|blended|divided)\b.*|\([^()]*\)[.!]?)$/iu;
/** Names with an "and" of their own. */
const AND_INSIDE = /\b(half|mac(?:aroni)?|pork|bread|sweet|cookies|salt)([ -])and([ -])(half|cheese|beans|butter|sour|cream|vinegar)\b/gi;
const COLOR = /^(?:red|green|yellow|orange|white|black|brown|purple|golden|blue|pink|light|sweet|hot|smoked|italian|english|mexican|chinese|korean|thai|french|greek)$/i;

/** One amount for several things: "1 tbsp of each: salt, garlic powder, cumin" is three ingredients. Null when it isn't that. */
function shareEach(line: string): string[] | null {
  if (!/\beach\b/i.test(line)) return null;
  line = line.replace(/^[^\p{L}\p{N}(]+/u, "").replace(/[,;]$/, "");
  const last = line.match(EACH_LAST);
  const m = line.match(EACH_FIRST) ?? (last ? [line, last[2], last[3], last[1]] : line.match(EACH_END));
  if (!m) return null;
  const [, amount, unitWord] = m;
  const unit = /^t$/i.test(unitWord) ? "tsp" : UNIT_WORDS[unitWord.toLowerCase()];
  if (!unit || (!/\d|[¼½¾⅓⅔⅛⅜⅝⅞]|\s/.test(amount) && !/^(?:pinch|dash|handful|splash)$/.test(unit))) return null;
  // "Salmon and cod fillets, 6 oz each": how big each one is.
  if (!EACH_FIRST.test(line) && SIZES.test(unit)) return null;
  let list = m[3].trim().replace(/^\(([^()]*)\)$/, "$1");
  const tail = list.match(EACH_TAIL);
  if (tail) list = list.slice(0, tail.index).trim();
  if (/\d|\b(?:such as|like|different|assorted|equal|of each|favou?rite|each)\b/i.test(list) || (/\bor\b/i.test(list) && !/(?:\band\b|&)/i.test(list))) return null;
  list = list.replace(AND_INSIDE, "$1$2\u0001$3$4");
  // Cut at commas and "and", but not inside brackets.
  const pieces: { text: string; gap: string }[] = [];
  let from = 0;
  let gap = "";
  for (const c of Array.from(list.matchAll(/\s*(?:[,;]\s*(?:(?:and|&)\s+)?|\s(?:and|&|\+)\s+)/gi))) {
    if (parensOpen(list.slice(0, c.index))) continue;
    pieces.push({ text: list.slice(from, c.index), gap });
    gap = c[0];
    from = c.index! + c[0].length;
  }
  pieces.push({ text: list.slice(from).replace(/[.!]+$/, ""), gap });
  const food = (s: string) => /\u0001/.test(s) || foodWords(s).some((w) => !COLOR.test(w));
  const items: string[] = [];
  let waiting = "";
  for (const p of pieces) {
    if (!p.text.trim()) continue;
    // "red and yellow peppers" and "finely chopped, fresh parsley" need what comes next; ", chopped" goes with what came before.
    if (food(p.text)) {
      items.push(waiting ? waiting + p.gap + p.text : p.text);
      waiting = "";
    } else waiting = waiting ? waiting + p.gap + p.text : p.text;
  }
  if (items.length < 2) return null;
  // "kidney, black and pinto beans": the first two aren't foods without the last.
  if (/\bbeans$/i.test(items[items.length - 1]) && items.slice(0, -1).some((x) => /\b(?:kidney|pinto|navy|cranberry|lima|fava|cannellini|white|black|red|pink|green)$/i.test(x))) return null;
  if (waiting) items[items.length - 1] += `, ${waiting}`;
  // "garlic and onion powder" is two powders.
  if (/\bpowder$/i.test(items[items.length - 1]) && /and|&|\+/i.test(gap)) for (let i = items.length - 2; i >= 0 && /^(?:garlic|onion|chill?i|chile)$/i.test(items[i]); i--) items[i] += " powder";
  if (tail) items[items.length - 1] += tail[0];
  const of = /^(?:pinch|dash|handful|splash)$/.test(unit) ? " of" : "";
  return items.map((x) => `${amount.trim()}${of} ${x.replace(/\u0001/g, "and").trim().replace(/^of\s+/i, "").replace(/^\p{Lu}(?=\p{Ll}+(?:\s\p{Ll}|$))/u, (c) => (last ? c.toLowerCase() : c))}`);
}

/** Does an ingredient start here: "2 tbsp soy sauce" (measured) or "2 large eggs" (counted)? */
function startsItem(rest: string): "measured" | "counted" | null {
  const a = rest.match(AMT_AT);
  if (!a) return null;
  let after = rest.slice(a[0].length).replace(/^\([^)]*\)\s*/, "");
  // "1 14 oz can tomatoes": the size of the can comes between.
  after = after.replace(new RegExp(`^${AMT}\\s*-?\\s*(?:ounces?|oz|pounds?|lbs?|grams?|g|ml)\\.?\\s+(?=(?:cans?|tins?|packages?|pkgs?|packets?|bags?|box(?:es)?|jars?|bottles?)\\b)`, "i"), "");
  // "1 9-inch pie crust"
  after = after.replace(/^\d+(?:\.\d+)?\s?-?\s?inch(?:es)?\s+(?=\p{L}{3})/iu, "");
  const size = after.match(SIZE_WORD);
  if (size) after = after.slice(size[0].length);
  const w = after.match(/^(\p{L}+)\.?(?=[\s(]|$)/u);
  if (w && (UNIT_WORDS[w[1].toLowerCase()] || /^(?:fl|t)$/i.test(w[1]))) {
    // "13.5 oz" and "15 oz each" describe the item before, and "2 tbsp for the pan" is some of it.
    const next = after.slice(w[0].length).replace(/^\s*\([^)]*\)/, "").trim().replace(/^(?:oz|ounces?)\b\.?\s*/i, (m) => (/^fl$/i.test(w[1]) ? "" : m));
    if (/^(?:of )?each\b/i.test(next)) return !SIZES.test(UNIT_WORDS[w[1].toLowerCase()] ?? "") && shareEach(upToNextAmount(rest)) ? "measured" : null;
    return /^\p{L}/u.test(next) && !/^(?:total|or|and|for|to|plus\b(?!\s*\d)|per|size|size[ds]?|package[ds]?|pkg|weight|(?:drained|softened|melted)(?!\s+(?!(?:and|or|weight|for|in|if|at|to|until|then|well)\b)[a-z]{3,})|divided|optional)\b/i.test(next) ? "measured" : null;
  }
  // "Add 1 more": only lower-case-looking food words, never "20 minutes".
  return /^\p{L}{3,}/u.test(after) && !NOT_FOOD_NEXT.test(after) ? "counted" : null;
}

/** Does this amount say again how much of the food before it there is: "1 can chicken soup 10.5 oz can", "1/2 cup butter 1 stick unsalted"? */
function saysAgain(before: string, rest: string): boolean {
  const amount = rest.match(AMT_AT);
  if (!amount) return false;
  // Up to where the next thing starts.
  const after = rest.slice(amount[0].length).replace(/^fl(?:uid)?\.?\s*(?=(?:oz|ounces?)\b)/i, "");
  // "1/4 cup plus 2 tbsp mayo" goes on past its second number.
  const next = Array.from(after.matchAll(new RegExp(`\\s+(?=${AMT}(?:\\s|[a-z]|$))`, "gi"))).find((m) => !HOLDS_ON.test(after.slice(0, m.index)));
  let said = (next ? after.slice(0, next.index) : after).replace(/\s(?:For (?:the|your)\s|\p{Lu}[^.\d]{2,45}:).*$/u, "");
  const [, unitWord, tail = ""] = said.match(/^(\p{L}+)\.?(?=[\s(,]|$)(.*)$/u) ?? [];
  const unit = unitWord ? UNIT_WORDS[unitWord.toLowerCase()] : undefined;
  if (unit) said = tail.trim();
  const bare = said.search(new RegExp(`(?<=\\S\\s)(?:${BARE_START.source})`, "u"));
  if (bare > 0) said = said.slice(0, bare);
  // "1/8 tsp cloves" is the spice.
  const own = foodWords(said).filter((w) => !(UNIT_WORDS[w.toLowerCase()] && !(/^cloves?$/i.test(w) && (unit === "tsp" || unit === "tbsp"))));
  if (!own.length) return true;
  // The same food again, in other units: "1 tbsp minced garlic 3 cloves garlic". The same units, or a different amount, is a second lot of it.
  const known = foodWords(before.split(/[,;]/)[0]).filter((w) => !UNIT_WORDS[w.toLowerCase()]).map(stem);
  if (!own.every((w) => known.includes(stem(w))) || !own.some((w) => stem(w) === known[known.length - 1])) return false;
  const [a] = parseIngredientLine(before);
  const [b] = parseIngredientLine(rest.slice(0, amount[0].length) + (unitWord && unit ? `${unitWord} ` : "") + said);
  // With no amount before it, this is the first: "Garlic Butter Shrimp 1 lb shrimp" is a dish, then its shrimp.
  if (!a || !b || a.unit === b.unit || a.qty === null) return false;
  // A stick of butter is 8 tablespoons, so "1 stick butter, melted 2 tbsp butter" is two lots.
  const base = (i: Ingredient) => ingredientBase(i.unit === "stick" && i.qty !== null ? { qty: i.qty * 8, unit: "tbsp" } : i);
  const [x, y] = [base(a), base(b)];
  return !x || !y || x.kind !== y.kind || (y.base / x.base > 0.75 && y.base / x.base < 1.34);
}

/** "Chicken breast 2 lbs Olive oil 2 tbsp": the amounts come after, so cutting before them would give each one to the wrong food. */
function amountsLast(line: string): boolean {
  if (new RegExp(`^(?:about |around |approx\\.? |~)?(?:${AMT}|(?:an?|one|two|three|four|five|six|half)\\s)`, "i").test(line)) return false;
  if (/^(?:for (?:the|your)\b|[^\d:]{2,45}:|[^\d]*\b(?:to (?:taste|serve)|as needed|for \p{L}+)[\s,])/iu.test(line)) return false;
  const first = line.match(new RegExp(`^\\D*?\\s(?:${AMT})\\s*(\\p{L}*)\\.?\\s*(.?)`, "u"));
  if (!first) return false;
  const unit = UNIT_WORDS[first[1].toLowerCase()];
  // It ends on an amount, or a new food starts straight after the first one.
  return new RegExp(`\\s(?:${AMT})\\s*(?:${Object.keys(UNIT_WORDS).join("|")})\\.?$`, "i").test(line) || /^\p{Ll}/u.test(line) || (unit ? !first[2] || /\p{Lu}/u.test(first[2]) : /^\p{Lu}/u.test(first[1]));
}

/** Foods named for a whole family, and what belongs to it. */
const KINDS: [RegExp, RegExp][] = [
  [/\bcheeses?$/i, /cheese|cheddar|mozzarella|parmesan|parmigiano|jack|colby|swiss|gouda|gruy[eè]re|provolone|feta|ricotta|asiago|fontina|brie|romano|pecorino|havarti|muenster|cotija/i],
  [/\bberries$/i, /berr(?:y|ies)\b/i],
  [/\bmushrooms$/i, /mushroom|cremini|shiitake|oyster|portobello|button|chanterelle|porcini|enoki/i],
  [/\bnuts$/i, /nuts?\b|almond|pecan|cashew|pistachio/i],
  [/\bbeans$/i, /beans?\b|black|pinto|kidney|navy|cannellini|garbanzo|chickpea/i],
  [/\bpeppers$/i, /pepper|jalape[nñ]o|poblano|serrano|^(?:red|green|yellow|orange)$/i],
  [/\bgreens$/i, /greens?\b|kale|spinach|arugula|chard|lettuce|romaine/i],
  [/\bherbs$/i, /parsley|basil|thyme|rosemary|dill|cilantro|chives?|mint|oregano|sage|tarragon/i],
  [/\bchocolate$/i, /chocolate|^(?:dark|white|semi-?sweet|bittersweet)$/i],
  [/\bmeat$/i, /beef|pork|veal|lamb|turkey|chicken|sausage/i],
];
/** "8 oz cheese, 4 oz cheddar, 4 oz mozzarella": the rest are kinds of the first, and add up to it. */
function isBreakdown(listed: string[]): boolean {
  const [first, ...rest] = listed.map((x) => parseIngredientLine(x)[0]);
  const kinds = first?.qty ? KINDS.find(([family]) => family.test(first.name))?.[1] : undefined;
  if (!kinds || !rest.every((i) => i?.qty && i.unit === first.unit && kinds.test(i.name))) return false;
  return Math.abs(rest.reduce((n, i) => n + i.qty!, 0) - first.qty!) < 0.01;
}

function cut(line: string): { parts: string[]; measured: number } {
  const whole = { parts: [line], measured: startsItem(line) === "measured" ? 1 : 0 };
  // Ticks, dots or commas between items that each have their own amount say where to cut.
  const items = (list: string[]) => list.length > 1 && list.every((x) => !parensOpen(x) && (startsItem(x) ? !saysAgain("", x) : new RegExp(`^(?:${BARE_START.source}|salt\\b)`, "u").test(x)));
  const ticked = line.split(BULLET).map((x) => x.trim()).filter(Boolean);
  if (items(ticked)) return joinCuts(ticked);
  const dashed = line.split(new RegExp(`(?:^|\\s+)[-–—]\\s+(?=${AMT}|${BARE_START.source})`, "u")).filter(Boolean);
  if ((dashed.length > 2 || /^[-–—]\s/.test(line)) && items(dashed)) return joinCuts(dashed);
  const listed = line.replace(/[,;]$/, "").split(/[,;]\s+/);
  if (listed.length > 2 && isBreakdown(listed)) return whole;
  if (listed.length > 2 && items(listed) && listed.filter((x) => startsItem(x) === "measured").length > 1) return joinCuts(listed);
  if (amountsLast(line)) return whole;
  const parts: string[] = [];
  let from = 0;
  let measured = startsItem(line) === "measured" ? 1 : 0;
  for (const m of Array.from(line.matchAll(/\s+(?=\S)/g))) {
    const at = m.index! + m[0].length;
    if (at <= from) continue;
    const before = line.slice(from, m.index!);
    if (parensOpen(before) || !hasFood(before)) continue;
    const rest = line.slice(at);
    // "about 1 1/2 pounds": a fraction right after a number is the rest of it.
    if (/(?:^|\s)\d+$/.test(before) && /^(?:\d+[/⁄]\d|[¼½¾⅓⅔⅛⅜⅝⅞])/.test(rest)) continue;
    const loose = rest.match(new RegExp(`^For (?:the|your) [\\p{L}’'& -]{2,35}?(?=\\s+(?:${AMT})\\s)`, "u"));
    const heading = loose ?? rest.match(/^(?:For (?:the |your )?[^:\d.]{2,45}|(?:\p{Lu}[\p{L}’'&-]*\s?){1,4}(?:[\p{Ll}’'&-]+\s?){0,3}):(?=\s|$)/u);
    const bare = !heading && (new RegExp(`^(?:${BARE_START.source})`, "u").test(rest) || (/^salt (?:and (?:black )?pepper )?to taste\b/.test(rest) && !/(?:garlic|celery|seasoned|pink|himalayan|rock|flaky|fine|coarse)$/i.test(before) && !(/onion$/i.test(before) && startsItem(before) === "measured")));
    // "Salt and Pepper", "Fresh or dried": a joining word means it's all one.
    const kind = heading || (bare && !/(?:\b(?:and|or|of|with|plus|kosher|sea|table|to|freshly|fresh)|[&+,/(-])$/i.test(before)) ? "word" : HOLDS_ON.test(before) && !HEADING_BEFORE.test(before) ? null : startsItem(rest);
    if (!kind || (kind !== "word" && !HEADING_BEFORE.test(before) && saysAgain(before, rest))) continue;
    if (kind === "measured") measured++;
    parts.push(before.trim());
    from = at;
  }
  parts.push(line.slice(from).trim());
  // "1 pkg hot dogs 16 oz beef": with nothing else in the line, that's most likely the size of the package.
  if (parts.length === 2 && !(/^\S+\s+(?:cans?|tins?|jars?|bottles?|packets?|envelopes?|sachets?)\b/i.test(parts[0]) && /^(?:lb|kg)$/.test(parseIngredientLine(parts[1])[0]?.unit ?? "")) && PACKED.test(parts[0].replace(AMT_AT, "").replace(/^\([^)]*\)\s*/, "").split(/[\s.]/)[0]) && !/^\d+\s*cup/i.test(parts[0]) && /^(?:oz|fl oz|lb|g|kg|ml|l)$/.test(parseIngredientLine(parts[1])[0]?.unit ?? "")) return whole;
  return { parts, measured };
}

/** Pieces already known to be separate, each checked for more inside. */
function joinCuts(pieces: string[]) {
  const cuts = pieces.map(cut);
  return { parts: cuts.flatMap((c) => c.parts), measured: pieces.length + cuts.reduce((n, c) => n + Math.max(0, c.measured - 1), 0) };
}

/** "1 tbsp of each: salt, cumin": the one amount at the front goes for all of it, so it can be scaled as it stands. */
export const oneAmountForAll = (line: string): boolean => shareEach(line) !== null && AMT_AT.test(line.trim());

/** The same, also with a heading or another ingredient in the line: "For the rub: 1 tbsp each salt and cumin". */
function shareOut(line: string): string[] | null {
  const alone = shareEach(line);
  if (alone || !/\beach\b/i.test(line)) return alone;
  const { parts } = cut(line);
  return parts.length > 1 && parts.some(shareEach) ? parts.flatMap((p) => shareEach(p) ?? [p]) : null;
}

/** Two or more amounts, or far too long: probably more than one ingredient. */
export function looksRunTogether(line: string): boolean {
  const flat = line.replace(/\s+/g, " ").trim();
  if (shareOut(flat)) return true;
  const c = cut(flat);
  // Two short ones count when both are measured: "2 tbsp butter 1 cup broth".
  return c.parts.length > 1 && c.measured >= 2 && (c.parts.length > 2 || line.length > 30 || c.parts.every((p) => startsItem(p) === "measured"));
}

/** One ingredient per line again. Without `force`, only lines that have clearly run together, or share one amount, change. */
export function splitRunTogether(lines: string[], force = false): string[] {
  const flat = lines.map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const cuts = flat.map(cut);
  // Three measured amounts in one line is never one ingredient. Once a list has such a line, its shorter ones are suspect too.
  const broken = force || cuts.some((c) => c.measured >= 3);
  const shared = flat.map(shareOut);
  if (!broken) return shared.some(Boolean) ? flat.flatMap((l, i) => shared[i] ?? [l]) : lines;
  return flat.flatMap((l, i) => shared[i] ?? (force || cuts[i].measured >= 2 || (cuts[i].measured >= 1 && cuts[i].parts.length > 1) ? cuts[i].parts : [l]));
}

const isHeading = (line: string) => (/:$/.test(line) || /^for the [a-z ]+$/i.test(line)) && !/\d/.test(line);

/** For the recipe editor: rows that hold several ingredients become one row each, and a stuck heading takes its place. */
export function splitRows<T extends { text: string; group: string | null }>(rows: T[], make: (text: string, group: string | null) => T): T[] {
  let moved: { from: string | null; to: string } | null = null;
  return rows.flatMap((r) => {
    if (moved && r.group !== moved.from) moved = null;
    const parts = looksRunTogether(r.text) ? splitRunTogether([r.text], true) : [r.text];
    if (parts.length === 1 && !moved) return [r];
    const out: T[] = [];
    for (const p of parts) {
      if (parts.length > 1 && isHeading(p)) moved = { from: r.group, to: p.replace(/:$/, "") };
      else out.push(make(p, moved ? moved.to : r.group));
    }
    return out;
  });
}

const splitUp = new WeakMap<Ingredient[], Ingredient[]>();
/** Every ingredient in a recipe, also when some are still saved as one line, so shopping never leaves any out. */
export function allIngredients(list: Ingredient[]): Ingredient[] {
  let all = splitUp.get(list);
  if (!all) splitUp.set(list, (all = list.some((i) => looksRunTogether(i.text)) ? splitIngredients(list) : list));
  return all;
}

/** The same repair for a saved recipe. Ingredients that were fine keep everything they had. */
export function splitIngredients(list: Ingredient[]): Ingredient[] {
  const rows: { text: string; group: string | null; from: Ingredient[] }[] = [];
  for (const i of list) {
    const last = rows[rows.length - 1];
    // "Salt and pepper" is one row that made two ingredients.
    if (last && last.text === i.text && last.group === (i.group ?? null) && !last.from.some((x) => x.name === i.name)) last.from.push(i);
    else rows.push({ text: i.text, group: i.group ?? null, from: [i] });
  }
  return splitRows(rows, (text, group) => ({ text, group, from: [] })).flatMap((r) => (r.from.length ? r.from : parseIngredientLine(r.text, r.group)));
}

/** Turns a block of lines into ingredients; "For the sauce:" becomes a group heading. */
export function parseIngredientList(list: string[]): Ingredient[] {
  const lines = splitRunTogether(list);
  const out: Ingredient[] = [];
  let group: string | null = null;
  for (const raw of lines) {
    const line = raw.replace(/\s+/g, " ").trim();
    if (!line) continue;
    if (isHeading(line)) {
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

/** How an amount is shown: "1 1/2 lbs" as "1½ lbs", since the two numbers sit so close they read as "11/2". For showing only; what's saved stays as written. */
export function showFractions(text: string): string {
  return text.replace(/(?<![\d/.,])(?:(\d+)([ \u00a0]+|-))?(\d{1,2})[/⁄](\d{1,2})(?![\d/⁄]|\.\d)(?=(-)?)/g, (m, whole: string | undefined, _gap, top: string, bottom: string, hyphen: string | undefined) => {
    if (Number(top) >= Number(bottom)) return m;
    const glyph = GLYPHS[`${top}/${bottom}`];
    // "2 1/2-inch pieces" can mean two half-inch pieces, so those two numbers stay apart.
    if (whole) return glyph ? `${whole}${hyphen ? " " : ""}${glyph}` : `${whole}\u2002${top}/${bottom}`;
    return glyph ?? m;
  }).replace(/(\d) +([¼½¾⅓⅔⅛⅜⅝⅞⅕⅖⅗⅘⅙⅚])(?!-)/g, "$1$2");
}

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
