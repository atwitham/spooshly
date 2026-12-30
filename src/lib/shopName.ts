/**
 * What to look for in a store. A recipe says "2 tbsp finely chopped fresh
 * parsley leaves, for garnish"; a shopping list needs "Fresh Parsley", with
 * the rest in small print. Pure; the recipe's own line never changes.
 */
import { NUM, type Ingredient, UNIT_WORDS, fmtAmount, tidy, toNumber } from "./ingredients";
import { titleCase } from "./match";
import { normalizedKey } from "./normalize";
import { type Measures, convertText, cupGrams, isLiquid, listAmount } from "./measures";

export interface ShopItem {
  /** Plain product name, good for a store's search box. */
  title: string;
  /** Small print: how it's prepared, the can's size, what else would do. */
  details: string[];
}

const CHEESE = /\b(?:cheese|cheddar|mozz?arella|parmesan|parmigiano|pecorino|provolone|gruy[eè]re|swiss|gouda|colby|monterey|asiago|romano|feta)\b/i;
const HERB = /\b(?:parsley|parsely|basil|cilantro|rosemary|thyme|sage|dill|mint|chives|oregano|tarragon|bay)\b/i;
/** Prepared this way, it's a product of its own on the shelf. */
const SOLD_AS: Record<string, RegExp> = {
  shredded: new RegExp(`${CHEESE.source}|hash ?browns?|lettuce|cabbage|coconut`, "i"),
  grated: CHEESE,
  crumbled: CHEESE,
  sliced: new RegExp(`${CHEESE.source}|mushrooms?|bread|almonds|olives|bamboo|jalape|ham|turkey|pepperoni`, "i"),
  diced: /\b(?:frozen|canned|green chil\w+|fire[- ]roasted|tomatoes)\b/i,
  chopped: /\b(?:frozen|canned|pecans|walnuts|nuts)\b/i,
  crushed: /\b(?:tomatoes|pineapple|red pepper)\b/i,
  cubed: /\bfrozen\b/i,
};
const PREP = "shredded|grated|crumbled|sliced|diced|chopped|crushed|cubed|minced|mashed|melted|softened|juiced|squeezed|peeled|quartered?|halved|toasted|drained|rinsed|beaten|cooked|crispy fried";
const HOW = "finely|roughly|thinly|thickly|coarsely|freshly|lightly";
/** Says how to use it, not what to buy. */
const DROP = /^(?:raw|uncooked|washed|warm|cold|hot|ripe|dry|extra|fat|equally|distribute|spread|each|of|a|an|the|some|few|your|additional|more|or|and|for|with|optional(?:ly)?|starchy|generous|runny)$/i;
const SIZE = /^(?:large|medium|small|jumbo|extra[- ]large)$/i;

/** Said another way on American shelves. */
const SHELF: [RegExp, string][] = [
  [/\b(?:(extra[- ])?(lean) )?(beef|pork|turkey|chicken|lamb) mince\b/i, "$1$2 ground $3"],
  [/\bspring onions?\b|\bscallions?\b/i, "green onions"],
  [/\bcapsicums?\b/i, "bell pepper"],
  [/\bfresh coriander\b|\bcilantro ?\/ ?coriander\b|\bcoriander leaves\b/i, "cilantro"],
  [/\bprawns?\b/i, "shrimp"],
  [/\bcornflour(?: ?\/ ?cornstarch)?\b|\bcorn starch\b/i, "cornstarch"],
  [/\bicing sugar\b/i, "powdered sugar"],
  [/\bcaster sugar\b/i, "superfine sugar"],
  [/\baubergines?\b/i, "eggplant"],
  [/\bcourgettes?\b/i, "zucchini"],
  [/\brocket\b/i, "arugula"],
  [/\b(?:tomato )?passata(?: ?\/ ?pur[eé]e)?/i, "tomato puree"],
  [/\bbrown onions?\b/i, "yellow onion"],
  [/\bbutter milk\b/i, "buttermilk"],
  [/\bcreme fresh?e?\b|\bcrème fraîche\b/i, "creme fraiche"],
  [/^s ?& ?p$/i, "salt and pepper"],
  [/\bchilli(?=es)/i, "chili"],
  [/\bchilli\b/i, "chili"],
  [/\bchilis\b/i, "chilies"],
  [/\byoghurt\b/i, "yogurt"],
  [/\bmozarella\b/i, "mozzarella"],
  [/\bparsely\b/i, "parsley"],
  [/\bcorriander\b/i, "coriander"],
  [/\btumeric\b/i, "turmeric"],
  [/\bcojita\b/i, "cotija"],
  [/\bhalf n half\b/i, "half and half"],
  [/^oil (avocado|olive|vegetable|canola)(?: oil)?$/i, "$1 oil"],
  [/\bcheese (cheddar|mozzarella|parmesan)\b/i, "$1 cheese"],
];

/** "chicken or vegetable broth" was read as "chicken"; the word both share belongs to it. */
export function fullName(name: string, text: string): string {
  const last = name.toLowerCase().split(/\s+/).pop() ?? "";
  const shared = /^(?:chicken|beef|vegetable|turkey|veggie)$/.test(last) ? "broth|stock|bouillon" : /^(?:olive|avocado|vegetable|canola|sesame|peanut|coconut|sunflower|grapeseed)$/.test(last) ? "oil" : /^(?:kosher|sea|table)$/.test(last) ? "salt" : /\b(?:short|long|medium)[- ]grain$/i.test(name) || /^(?:jasmine|basmati)$/.test(last) ? "rice" : null;
  if (!shared) return name;
  const m = text.toLowerCase().match(new RegExp(`\\b${last}\\s+(?:or|\\/|and)\\s+(?:[a-z-]+\\s+){1,2}?(${shared})\\b`));
  return m ? `${name} ${m[1]}` : name;
}

const UNITS = Object.keys(UNIT_WORDS).filter((w) => w.length > 1).sort((a, b) => b.length - a.length).join("|");
/** Amounts and containers in front of the food: "can crushed tomatoes", "700 g boneless chicken". */
const LEAD = new RegExp(
  `^(?:[-:,.\\s]+|raw/(?=\\d)|(?:for|or)\\s+(?=\\d)|${NUM}(?!\\s*%|\\d)[,\\s]*(?:(?:-|to)\\s*)?(?:[gl]\\b\\s*)?(?=\\S)|(?:generous )?amounts? of\\s+|(?!ribs? |cube steak|heads? cheese)(?:${UNITS}|ib|tbp|shots?|strips?|cubes?|loaf|loaves|rack|block|sheets?|tubes?|containers?)\\b\\.?:?\\s+(?:of\\s+)?(?=\\S)|ribs? (?=(?:of )?celery))`,
  "i"
);

const WEIGHED = new Set(["g", "kg", "ml", "l", "oz", "lb"]);
const JUICE = /^\s*(?:optional:?\s*)?(?:the )?(?:zest|juice)\b|\b(?:juice|zest) (?:of|from) (?:\d|an?\b|one\b|half|fresh|lime|lemon|orange)/i;

const seen = new Map<string, ShopItem>();

export function shopItem(i: Pick<Ingredient, "name" | "text">): ShopItem {
  const key = `${i.name}\n${i.text}`;
  let r = seen.get(key);
  if (!r) {
    if (seen.size > 5000) seen.clear();
    seen.set(key, (r = read(i.name, i.text)));
  }
  return { title: r.title, details: r.details.slice() };
}

/** Takes the amounts and small words off the front, however they're mixed. */
function strip(t: string): string {
  for (let n = 0; n < 8; n++) {
    const m = t.match(LEAD) ?? t.match(/^(?:an?|few|some|or|for|the)\s+(?=(?:few|handful|cube|cup|\d|pack|large|small|whole|generous|diced|head)\S*\s)/i);
    if (!m || m[0].length >= t.length) break;
    t = t.slice(m[0].length);
  }
  return t;
}

function read(name: string, text: string): ShopItem {
  const details: string[] = [];
  const note = (s: string) => {
    const t = s.trim().toLowerCase();
    if (t && !details.includes(t)) details.push(t);
  };
  let t = tidy(fullName(name, text)).replace(/@\S+/g, " ").replace(/\u2011/g, "-");
  // "Herbs: salt", "Toppings: sour cream"
  t = t.replace(/^[^:]{1,20}:\s*(?=\S)/, "").replace(/\s+/g, " ").trim();
  // What comes after the food.
  t = t
    .replace(/\s+(?:of choice|see notes?|no need to .*|cut (?:in|into) .*|per person|from the .*|works well.*|mixed with .*|for (?:desired|lightly|cooking|frying) .*|more for .*|optional\b.*|to taste.*|got mine .*|rinsed and .*|(?:linked )?saut[eé]ed .*)$/i, "")
    .replace(new RegExp(`\\s+(?:&|and|\\+)\\s+${NUM}\\s.*$`, "i"), "")
    // "Smooth ricotta 375 g": the size is small print.
    .replace(new RegExp(`\\s+(${NUM})\\s*(${UNITS}|g|l)\\.?(?:\\s.*)?$`, "i"), (all, n: string, u: string) => {
      if (/^(?:for |or )?\d/i.test(t)) return all;
      const unit = UNIT_WORDS[u.toLowerCase()];
      if (WEIGHED.has(unit)) note(`${n} ${unit}`);
      return "";
    })
    .replace(/([a-z])\d.*$/i, "$1");
  if (/^original$/i.test(t)) t = `${(text.match(/@(?:try|the)?(\w+)/i)?.[1] ?? "").trim()} ${t}`.trim();
  t = strip(t);
  t = t.replace(/\b(boneless|bone-in|skinless) ?\/ ?(?=skinless|skin-on|boneless)/i, "$1 ").replace(/^canned\s+(?=diced|crushed)/i, "").trim();

  for (const [re, to] of SHELF)
    if (re.test(t)) {
      const was = t.match(re)![0];
      t = t.replace(re, (...a) => to.replace(/\$(\d)/g, (_, n) => a[Number(n)] ?? "")).replace(/\s+/g, " ").trim();
      if (/mince|passata|capsicum|aubergine|courgette|rocket|prawn|fresh coriander|brown onion|caster|icing/i.test(was)) note(`recipe says ${was}`);
    }

  // "chilli/jalapeño": look for the first, the other would do.
  const either = t.match(/^(.*[a-zé])\s?\/\s?([a-zéñ][\wéñ -]*)$/i);
  if (either) {
    t = either[1];
    note(`or ${either[2]}`);
  }

  // "boneless, skinless" is one thing said with a comma.
  t = t.replace(/\s*,\s*/g, " ");
  const canned = /\b(?:cans?|canned|tins?|jars?)\b/i.test(text);
  // Prepared at home: small print. Sold that way: part of the name.
  const how = new RegExp(`(?:\\b(?:${HOW})\\s+)?\\b(${PREP})\\b(?:\\s+and\\s+(?:${PREP})\\b)?`, "gi");
  t = t.replace(how, (m, w: string, at: number) => {
    const k = w.toLowerCase();
    const rest = t.slice(0, at) + t.slice(at + m.length);
    if (SOLD_AS[k]?.test(rest) && !(/tomatoes/i.test(rest) && !canned && k !== "crushed")) return at === 0 || k !== m.toLowerCase() ? w : m;
    if (canned && /^(?:diced|crushed|sliced|chopped)$/.test(k)) return w;
    if (/^squeezed|^quartere?d?$/.test(k)) return " ";
    note(m);
    return " ";
  });
  t = t.replace(new RegExp(`\\b(?:${HOW})\\s+(?:ground|cracked)\\s+(?=(?:black )?pepper)|\\b(?:ground|cracked)\\s+(?=black pepper)|\\b(?:${HOW})\\b`, "gi"), " ");

  // "Gruyere cheese shredded" is on the shelf as shredded gruyere.
  t = t.trim().replace(/^(.+?)\s+(shredded|grated|crumbled|sliced)$/i, "$2 $1");

  let words = t.split(/\s+/).filter(Boolean);
  while (words.length > 1 && (DROP.test(words[0]) || SIZE.test(words[0]) || /^whole$/i.test(words[0]))) {
    const rest = words.slice(1).join(" ");
    if (/^whole$/i.test(words[0]) && /^(?:milk|wheat|grain|chicken|turkey|peppercorn|cumin|cloves|allspice|kernel)/i.test(rest)) break;
    if (/^(?:extra|fat)$/i.test(words[0]) && /^(?:virgin|lean|sharp|firm|free)/i.test(rest)) break;
    if (/^(?:hot|dry|extra)$/i.test(words[0]) && /^(?:sauce|honey|dogs?|italian|pepper|mustard|yeast|rub|ranch|spice)/i.test(rest)) break;
    if (/^raw$/i.test(words[0]) && /honey|sugar/i.test(rest)) break;
    if (SIZE.test(words[0])) {
      if (/^eggs?$/i.test(rest)) break;
      if (!/^(?:onion|egg)/i.test(rest) || !/^medium$/i.test(words[0])) note(words[0]);
    }
    words = words.slice(1);
  }
  t = strip(words.join(" "));
  // Fresh herbs, pasta and ginger are looked for that way; fresh limes aren't.
  if (/\bfresh\b/i.test(t) && !HERB.test(t) && !/ginger|ravioli|pasta|tortellini|noodles|gnocchi|mozzarella/i.test(t)) t = t.replace(/\bfresh\s+/i, "");
  if (HERB.test(t) && !/\bbay\b/i.test(t)) t = t.replace(/\s+leaves$/i, "").replace(/^flat-leaf /i, "italian ");
  // Bought whole, used in parts.
  const part = t.match(/^(.*\b(?:lemon|lime|orange)) zest$/i);
  if (part) {
    t = part[1];
    note("for the zest");
  } else if (!/\bjuice\b/i.test(t) && JUICE.test(text)) note(/zest/i.test(text) ? (/juice/i.test(text) ? "zest and juice" : "for the zest") : "for the juice");
  if (/^egg (?:yolks?|whites?)$/i.test(t)) {
    note(/yolk/i.test(t) ? "just the yolks" : "just the whites");
    t = "eggs";
  }
  t = t.replace(/\b(garlic) cloves?$/i, "$1").replace(/\b(celery) (?:stalks?|ribs?)$/i, "$1").replace(/^cloves? (?:of )?garlic$/i, "garlic").replace(/[\s,.;:&/-]+$/, "").replace(/\s+(?:and|or|&)$/i, "").replace(/\s+/g, " ").trim();

  // The can's size and what would do instead help in the aisle.
  const size = text.match(new RegExp(`\\(\\s*(${NUM}\\s*-?\\s*(?:ounces?|oz|pounds?|lbs?|grams?|g|ml|kg|l))\\.?(?:\\s*(?:each|cans?|tubes?|jars?))?\\s*\\)\\s*(?:cans?|tins?|jars?|packages?|pkgs?|bags?|box|loaf|tubes?|bottles?|refrigerated)`, "i")) ?? text.match(new RegExp(`\\(\\s*(${NUM}\\s*-?\\s*(?:ounces?|oz|g|ml))\\.?\\s*(?:each|cans?|tubes?|jars?)\\s*\\)`, "i"));
  if (size) note(`${size[1].replace(/\s*-?\s*(?:ounces?|oz)/i, " oz").replace(/\s*grams?/i, " g")} size`);
  const brand = text.match(/\bbrand:?\s*([^),]{2,30})/i);
  if (brand) details.push(brand[1].trim());
  const swap = text.replace(/\([^)]*\)/g, " ").match(/[a-z]\s+or\s+((?:[a-z][a-z'-]*\s?){1,4})/i);
  if (swap && !/^(?:more|to|less|so|until|as|any|other|sea salt|taste|a\b|\d|fresh|canned|frozen|regular|homemade|half a\b|(?:finely |thinly )?(?:sliced|chopped|diced|shredded|minced|cubed))/i.test(swap[1]) && !/zest|juice of/i.test(text)) note(`or ${swap[1].replace(/\s+(?:to|for|if|at|in|on|with)\b.*$/i, "").trim()}`);

  const title = titleCase(t || name);
  return { title, details };
}

// ---------------------------------------------------------------------------
// The shopping list's small print
// ---------------------------------------------------------------------------
const SEP = " · ";
const GLYPH: Record<string, number> = { "¼": 0.25, "½": 0.5, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 0.125 };
/** "1½ lb" → 1.5 and "lb". Null when it isn't one plain amount. */
export function readAmount(s: string): { n: number; unit: string | null; rest: string } | null {
  const m = s.trim().match(/^(\d+(?:\.\d+)?)?\s*([¼½¾⅓⅔⅛])?\s*(fl oz|[a-z]+)?\b\.?\s*(.*)$/i);
  if (!m || (!m[1] && !m[2])) return null;
  const word = m[3]?.toLowerCase();
  const unit = word ? (word === "fl oz" ? "fl oz" : UNIT_WORDS[word] ?? null) : null;
  return { n: Number(m[1] ?? 0) + (m[2] ? GLYPH[m[2]] : 0), unit, rest: word && !unit ? `${m[3]} ${m[4]}`.trim() : m[4] };
}

/** The amount for the list, in the recipe's own units, so another choice of units can still be made later. */
export function shopAmount(i: Ingredient): string | null {
  if (i.qty === null) {
    // "Juice of 2 limes"
    const n = JUICE.test(i.text) && i.text.match(new RegExp(`(?:of|from)\\s+(${NUM}|an?|one|half)\\b`, "i"))?.[1];
    return n ? String(Math.max(1, Math.ceil(toNumber(n) ?? 1))) : null;
  }
  const n = i.qty;
  const many = (word: string) => `${fmtAmount(n)} ${word.toLowerCase().replace(/s$/, "")}${n > 1 ? "s" : ""}`;
  if (i.unit === null) {
    // "3 garlic cloves" is three cloves, not three garlics.
    const part = /garlic|celery/i.test(i.name) && i.name.match(/\b(cloves?|stalks?|ribs?)\b/i)?.[1];
    if (part) return many(part);
    // The unit was left on the name: "1 Ib tortellini", "2 shots vodka".
    const lead = i.name.match(/^(shots?|strips?|slices?)\b/i)?.[1];
    if (lead) return many(lead);
    const u = i.name.match(/^([a-z]+)\b:?/i)?.[1].toLowerCase() ?? "";
    const unit = u === "ib" ? "lb" : u === "tbp" ? "tbsp" : /^(?:tsp|tbsp|teaspoons?|tablespoons?|cups?|oz|lbs?)$/.test(u) ? UNIT_WORDS[u] : null;
    return unit ? `${fmtAmount(n)} ${unit}` : listAmount(i);
  }
  // Plain numbers: nobody shops for "1 tbsp + 1 tsp".
  if (i.unit === "tsp" && n >= 3) return `${fmtAmount(Math.round((n / 3) * 2) / 2)} tbsp`;
  if (i.unit === "tbsp" && n >= 4) return cupsText(n / 16);
  if (i.unit === "cup") return n < 0.24 ? `${fmtAmount(Math.max(0.5, Math.round(n * 32) / 2))} tbsp` : cupsText(n);
  // "14 oz can crushed tomatoes"
  const box = i.name.match(/^(can|jar|bag|package|bottle)\b/i);
  if (i.unit === "oz") {
    if (box) return `${fmtAmount(n)} oz ${box[1].toLowerCase()}`;
    return n >= 16 && !isLiquid(i.name) ? `${fmtAmount(Math.round((n / 16) * 100) / 100)} lb` : `${fmtAmount(n < 2 ? Math.round(n * 4) / 4 || 0.25 : Math.round(n * 2) / 2)} oz`;
  }
  const a = listAmount(i);
  return box && i.unit === "g" ? `${a} ${box[1].toLowerCase()}` : a;
}
function cupsText(c: number): string {
  const parts = [0, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1];
  const w = Math.floor(c + 0.01);
  const v = w + parts.reduce((a, b) => (Math.abs(b - (c - w)) < Math.abs(a - (c - w)) ? b : a));
  return `${fmtAmount(v || 0.25)} cup${v > 1 ? "s" : ""}`;
}

/** "1½ lb · chopped", kept in one field on the list. */
export const quantityText = (amount: string | null, details: string[]) => [amount, ...details].filter(Boolean).join(SEP) || null;

const round = (n: number, step: number) => Math.round(n / step) * step;
function usAmount(n: number, unit: string): string | null {
  if (unit === "g" || unit === "kg") {
    const oz = (unit === "kg" ? n * 1000 : n) / 28.3495;
    if (oz >= 15.75) return `${Math.round((oz / 16) * 10) / 10} lb`; // the way packages say it
    return `${fmtAmount(Math.max(0.25, oz < 2 ? round(oz, 0.25) : round(oz, 0.5)))} oz`;
  }
  if (unit === "ml" || unit === "l") {
    const ml = unit === "l" ? n * 1000 : n;
    if (ml < 14) return `${fmtAmount(Math.max(0.25, round(ml / 5, 0.25)))} tsp`;
    if (ml < 45) return `${fmtAmount(round(ml / 15, 0.5))} tbsp`;
    return `${fmtAmount(round(ml / 29.5735, ml < 1000 ? 0.5 : 1))} fl oz`;
  }
  return null;
}
function metricAmount(n: number, unit: string, food: string): string | null {
  const say = (v: number, small: string, big: string) => (v >= 995 ? `${Math.round(v / 50) / 20} ${big}` : `${v < 50 ? Math.round(v) : round(v, v < 250 ? 5 : 10)} ${small}`);
  if (unit === "stick") return /butter|margarine/i.test(food) ? say(n * 113, "g", "kg") : null;
  if (unit === "lb") return say(n * 453.6, "g", "kg");
  if (unit === "fl oz") return say(n * 29.57, "ml", "l");
  if (unit === "oz") return isLiquid(food) ? say(n * 29.57, "ml", "l") : say(n * 28.35, "g", "kg");
  const cups = { cup: 1, pint: 2, quart: 4, gallon: 16 }[unit];
  if (!cups) return null;
  if (isLiquid(food)) return say(n * cups * 236.6, "ml", "l");
  const g = cupGrams(food);
  // A cup of spinach has no weight anyone would look for, so it stays a cup.
  return g ? say(n * cups * g, "g", "kg") : null;
}

/** One amount in the units someone shops in, or null when it already is or can't be. */
export function convertAmount(amount: string, food: string, to: Measures): string | null {
  if (to === "original") return null;
  const a = readAmount(amount);
  if (!a?.unit || a.n <= 0) return null;
  const said = to === "us" ? usAmount(a.n, a.unit) : metricAmount(a.n, a.unit, food);
  return said ? `${said}${a.rest ? ` ${a.rest}` : ""}` : null;
}

/** A list row's name and small print. The recipe's own amount stays beside a converted one. */
export function showRow(l: { item_name: string; quantity_text: string | null; product_id?: string | null; source?: string }, to: Measures): { title: string; amount: string | null; small: string } {
  // Rows from recipes added before names were tidied.
  const tidied = l.source === "recipe" && !l.product_id ? shopItem({ name: l.item_name, text: l.item_name }) : { title: l.item_name, details: [] };
  const parts = (l.quantity_text ?? "").split(SEP).filter(Boolean);
  // The size was left on an earlier row's name.
  if (!parts.length && tidied.details[0] && WEIGHED.has(readAmount(tidied.details[0])?.unit ?? "")) parts.push(tidied.details.shift()!);
  const amounts = parts[0] && /^[\d¼½¾⅓⅔⅛]/.test(parts[0]) && !/ size$/.test(parts[0]) ? parts.shift()!.split(" + ") : [];
  const said = amounts.map((a) => {
    const c = convertAmount(a, tidied.title, to);
    return { now: c ?? a, small: c ? `${c} (${a})` : a };
  });
  return {
    title: tidied.title,
    amount: said.length ? said.map((s) => s.now).join(" + ") : null,
    small: [said.map((s) => s.small).join(" + "), ...tidied.details, ...parts.map((p) => (/\d/.test(p) ? convertText(p, to) : p))].filter(Boolean).join(SEP),
  };
}

/** Is there anything on the list that a choice of units would change? */
export const hasOther = (l: Parameters<typeof showRow>[0]) => {
  const { amount } = showRow(l, "original");
  const a = amount ? readAmount(amount) : null;
  return !!a?.unit && ["g", "kg", "ml", "l"].includes(a.unit);
};

/** Someone typed "2 lbs ground beef" into the list: the food is the name, the rest is small print. */
export function typedItem(typed: string, read: Ingredient[]): { name: string; quantityText: string | null; /** A unit was typed, so the number is an amount. */ sure: boolean } | null {
  const i = read[0];
  if (read.length !== 1 || i.qty === null || !i.name || !/^\s*[\d¼½¾⅓⅔⅛]/.test(typed) || /^\s*\d+\s*%/.test(typed)) return null;
  return { name: titleCase(strip(i.name)), quantityText: shopAmount(i), sure: i.unit !== null };
}

/** Rows for one trip to the list: the same food once, its amounts together. */
export function shopRows<T extends { ingredient: Ingredient; product: { id: string; name: string } | null; shortBy?: number }>(items: T[]): { item: T; title: string; quantityText: string | null }[] {
  const rows = new Map<string, { item: T; title: string; total: Ingredient[]; details: string[] }>();
  for (const item of items) {
    const ing = item.shortBy ? { ...item.ingredient, qty: item.shortBy } : item.ingredient;
    const s = shopItem(ing);
    const title = item.product?.name ?? s.title;
    const key = item.product?.id ?? normalizedKey(title);
    const had = rows.get(key);
    if (!had) {
      rows.set(key, { item, title, total: [ing], details: s.details });
      continue;
    }
    const like = had.total.find((o) => o.unit === ing.unit && o.qty !== null && ing.qty !== null);
    if (like) had.total[had.total.indexOf(like)] = { ...like, qty: like.qty! + ing.qty! };
    else if (ing.qty !== null) had.total.push(ing);
    s.details.forEach((d) => !had.details.includes(d) && had.details.push(d));
  }
  return Array.from(rows.values()).map((r) => ({ item: r.item, title: r.title, quantityText: quantityText(r.total.map(shopAmount).filter(Boolean).join(" + ") || null, r.details.slice(0, 3)) }));
}
