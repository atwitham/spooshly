/**
 * Reads the text of a grocery receipt (from an on-device photo reader or
 * pasted) into items. Pure: no network, no AI.
 */
import { expandReceiptName, matchKey, titleCase } from "./match";
import type { Unit } from "./types";

export interface ReceiptLine {
  /** The item text as printed, without price and codes. Used to remember matches. */
  raw: string;
  /** Readable guess: "Boneless Chicken Breast". */
  name: string;
  count: number;
  /** Weight or size when the receipt shows one. */
  size: number | null;
  unit: Unit | null;
}

const SKIP =
  /\b(sub ?-?total|total|tax|balance|change|cash|credit|debit|visa|mastercard|master card|amex|discover|card|payment|tender|auth|approv\w*|ref(erence)?|invoice|coupon|cpn|savings?|saved|you save|discount|promo\w*|points?|fuel|rewards?|loyalty|plus customer|customer|cashier|clerk|store|manager|register|terminal|thank|welcome|visit|www|http|\.com|phone|tel|order|pick ?up|delivery|driver|tip|fee|bag fee|deposit|refund|void|return policy|survey|feedback|items? (sold|purchased|in)|number of items|qty items|account|acct|aid|tvr|tsi|chip|verified|purchase|receipt|date|time|snap|ebt|eligible|price you pay|reg(ular)? price|sale price|sc |mfr|digital|final|estimated|address|substitut\w*|out of stock|unavailable|aisle|dept|department|view (all|details)|details|reorder|add to cart|buy again|shop all|see more|est\.)\b/i;
const HEADINGS = /^(grocery|produce|meat|dairy|frozen|bakery|deli|seafood|beverages?|household|health|general merchandise|pantry|floral|items?|your items|fulfilled|packed)( ?& ?\w+)?\s*(\(?\d+\)?)?$/i;

const PRICE = String.raw`-?\$?\s?\d{1,3}[.,]\s?\d{2}`;
// After the price: a tax letter, then whatever the photo reader made of the paper's edge.
const TAIL = String.raw`\s*-?(?!\s*(?:lbs?|oz|kg|ct|pk|gal|l|ml|g)\b)\s*(?:[A-Za-z]{1,2}|[^\w\s$%]{1,3})?(?:\s+(?:[A-Za-z]{1,2}|\d|[^\w\s$%]{1,2})){0,3}\s*$`;
const PRICE_END = new RegExp(String.raw`\s+${PRICE}${TAIL}`);
// A price the reader garbled: "742F", "o33 F", "a20F".
const BLURRY_PRICE = new RegExp(String.raw`\s+[a-zA-Z]?[\dOoSsIl]{0,2}[.,]?\d[\dOoSsIl]\s?[FT]\b${TAIL}`);
const PRICE_ONLY = new RegExp(String.raw`^\s*${PRICE}\s*-?\s*[A-Z*]{0,3}\s*$`);

const UNIT_RE = String.raw`(lbs?|pounds?|oz|ounces?|kg|g|ml|l|liters?|ct|count|pk|pack|each|ea)`;
const toUnit = (u: string): Unit | "ct" | null => {
  const s = u.toLowerCase();
  if (/^(lb|lbs|pounds?)$/.test(s)) return "lb";
  if (/^(oz|ounces?)$/.test(s)) return "oz";
  if (s === "kg" || s === "g" || s === "ml") return s;
  if (/^(l|liters?)$/.test(s)) return "l";
  if (/^(ct|count|pk|pack|ea|each)$/.test(s)) return "ct";
  return null;
};
const num = (s: string) => Number(s.replace(/\s/g, "").replace(",", "."));

/** Photo readers mix up a few characters inside numbers. */
function fixDigits(s: string) {
  return s
    .replace(/(?<=\d)\|(?=[\d.])/g, "1")
    .replace(/^(?:[^A-Za-z0-9$]+|[a-z]{1,2}(?=\s{2,}|\s+[^a-z\s])|\d(?=\s+(?:\d+[.,]\d|[A-Z]{2,})))+\s*/, "") // edge of the paper
    .replace(/(?<=\d)[oO](?=[\d.\s]|$)/g, "0")
    .replace(/(?<=[\d.])[lI](?=[\d.]|\b)/g, "1")
    .replace(/(?<=\d)\s?[.,]\s?(?=\d{2}\b)/g, ".");
}

type Extra = { weight?: number; unit?: Unit; count?: number; /** What that line comes to, to tell which item it belongs to. */ total?: number };

/** "1.24 lb @ 4.99 /lb", "2 @ 3.50", "Qty: 3" printed on their own line. */
function detailLine(line: string): Extra | null {
  let m = line.match(new RegExp(String.raw`^\W*(\d+[.,]\d+|\d+)\s*(lbs?|kg|oz)\b\s*(?:net\s*)?(?:@|x|at)\s*\$?\s*(\d*[.,]\d{2})`, "i"));
  if (m) return { weight: num(m[1]), unit: toUnit(m[2]) as Unit, total: num(m[1]) * num(m[3]) };
  m = line.match(/^\W*(\d{1,2})\s*(?:@|x)\s*\$?\s*(\d*[.,]\d{2})/i);
  if (m) return { count: Number(m[1]), total: Number(m[1]) * num(m[2]) };
  m = line.match(/^\W*(?:qty|quantity)\s*:?\s*(\d{1,2})(?:\.0+)?\b/i);
  if (m) return { count: Number(m[1]) };
  m = line.match(new RegExp(String.raw`^\W*(?:wt|weight|approx\.?)\s*:?\s*(\d+[.,]\d+)\s*(lbs?|kg|oz)\b`, "i"));
  if (m) return { weight: num(m[1]), unit: toUnit(m[2]) as Unit };
  return null;
}

export function parseReceipt(text: string): ReceiptLine[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => fixDigits(l.replace(/[“”]/g, '"').replace(/[’`]/g, "'").replace(/\s+/g, " ").trim()))
    .filter(Boolean);
  // When most lines carry a price, a line without one isn't an item.
  const hasPrice = (l: string) => PRICE_END.test(` ${l}`) || BLURRY_PRICE.test(` ${l}`);
  const priced = lines.filter((l) => hasPrice(l) && !PRICE_ONLY.test(l) && !detailLine(l)).length;
  const needsPrice = priced >= 3 && priced >= lines.length * 0.3;

  // Kroger marks weighed items "WT" and prints the weight line above them.
  const detailsAbove = lines.some((l) => /^(?:\w\s)?WT\s+[A-Z]{2}/.test(l));
  const STREET = /\b(?:rd|road|ave|avenue|blvd|street|pkwy|drive|hwy|highway|suite|ln|lane)\b\W*\w?$|^\W*(?:kroger|walmart|target|aldi|meijer|costco|publix|safeway|trader joe'?s|whole foods(?: market)?)\W*$/i;

  const out: Row[] = [];
  let pending: Extra | null = null; // Kroger prints "1.87 lb @ 4.99 /lb" above the item; others print it below.
  let last: Row | null = null;
  let ended = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\W*(sub ?-?total|balance due|total\b|\*+ ?balance)/i.test(line) && out.length > 0) ended = true;
    if (ended) break;
    const extra = detailLine(line);
    if (extra) {
      const above = last;
      const next = lines[i + 1] ?? "";
      const nextPrice = priceOf(next);
      const fits = (p: number | null) => p !== null && extra.total !== undefined && Math.abs(p - extra.total) < 0.03;
      const goesAbove = above !== null && (fits(above.price) || (!detailsAbove && !fits(nextPrice) && (extra.total === undefined || above.price === null)));
      if (goesAbove && above) applyExtra(above, extra);
      else pending = extra;
      continue;
    }
    if (PRICE_ONLY.test(line)) continue;
    if (HEADINGS.test(line)) { last = null; continue; }

    const price = priceOf(line);
    let s = ` ${line}`;
    const priceShown = hasPrice(line);
    while (PRICE_END.test(s)) s = s.replace(PRICE_END, "");
    s = s.replace(BLURRY_PRICE, "").trim();
    if (SKIP.test(s) || (out.length === 0 && STREET.test(s)) || (needsPrice && !priceShown)) { last = null; continue; }

    const item = parseItem(s);
    if (!item) { last = null; continue; }
    if (pending) {
      applyExtra(item, pending);
      pending = null;
    }
    last = { ...item, key: matchKey(item.raw), price };
    out.push(last);
  }

  // The same item rung up twice is one line with a higher count.
  const merged: Row[] = [];
  for (const r of out) {
    const same = merged.find((o) => o.key === r.key && o.size === r.size && o.unit === r.unit);
    if (same) same.count += r.count;
    else merged.push(r);
  }
  return merged.map(({ raw, name, count, size, unit }) => ({ raw, name, count, size, unit }));
}

type Row = ReceiptLine & { key: string; price: number | null };

function priceOf(line: string): number | null {
  const m = ` ${line}`.match(PRICE_END);
  const n = m?.[0].match(/\d{1,3}[.,]\s?\d{2}/)?.[0];
  return n ? num(n) : null;
}

function applyExtra(l: ReceiptLine, e: Extra) {
  if (e.weight && e.unit) {
    l.size = e.weight;
    l.unit = e.unit;
  }
  if (e.count && e.count > 1 && e.count <= 50) l.count = e.count;
}

function parseItem(input: string): ReceiptLine | null {
  let s = input
    .replace(/^\W+/, "")
    .replace(/\b\d{8,14}\b/g, " ") // UPC
    .replace(/^\d{3,7}\s+(?=[A-Za-z])/, "") // PLU or department
    .replace(/\s+\b(?:F|FS|T|TF|N|B|X|NF|TX|SC|PC|RC)\b\s*$/, "")
    .replace(/\b0[zZ]\b/g, "OZ")
    .replace(/[<>*_=~"{}[\]\\|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  let count = 1;
  let size: number | null = null;
  let unit: Unit | null = null;

  let m = s.match(/^(\d{1,2})\s*(?:x|×|@)\s+(?=[A-Za-z])/i) ?? s.match(/^(?:qty:?\s*)(\d{1,2})\s+(?=[A-Za-z])/i);
  if (m) {
    count = Number(m[1]) || 1;
    s = s.slice(m[0].length);
  }
  m = s.match(/\s(?:x|×|qty:?)\s*(\d{1,2})$/i);
  if (m) {
    count = Number(m[1]) || 1;
    s = s.slice(0, m.index).trim();
  }
  // "2.34 lb @ 4.99/lb" on the same line as the name.
  m = s.match(/(\d+[.,]\d+)\s*(lbs?|kg)\b\s*(?:@.*)?$/i);
  if (m) {
    size = num(m[1]);
    unit = toUnit(m[2]) as Unit;
    s = s.slice(0, m.index).trim();
  }
  if (size === null) {
    const re = new RegExp(String.raw`(?:^|[\s,(/])(\d+(?:[.,]\d+)?)\s*-?\s*${UNIT_RE}\b\.?\)?`, "i");
    m = s.match(re);
    if (m) {
      const u = toUnit(m[2]);
      if (u && u !== "ct") {
        size = num(m[1]);
        unit = u;
      }
      s = `${s.slice(0, m.index)} ${s.slice((m.index ?? 0) + m[0].length)}`;
    }
  }
  const raw = s.replace(/[^A-Za-z0-9&'%\/ -]/g, " ").replace(/\s+/g, " ").replace(/^[\s\-/&']+|[\s\-/&']+$/g, "")
    // "WT" marks weighed items; stray single letters and "4d" are paper edge.
    .replace(/^(?:(?:wt|[a-z]|\d[a-z]?|[a-z]\d)\s+)+(?=\S{3})/i, "")
    .replace(/(?:\s+(?:[a-z]|\d{1,3}[a-z]?))+$/i, "")
    .trim();
  const letters = raw.replace(/[^A-Za-z]/g, "").length;
  if (letters < 3 || letters < raw.replace(/\s/g, "").length * 0.55) return null;
  // Reader noise: strings with no real word in them.
  if (!raw.split(" ").some((w) => w.replace(/[^A-Za-z]/g, "").length >= 3)) return null;
  if (size !== null && !(size > 0 && size < 5000)) {
    size = null;
    unit = null;
  }
  const name = titleCase(expandReceiptName(raw)) || titleCase(raw.toLowerCase());
  return { raw, name, count: Math.min(50, Math.max(1, count)), size, unit };
}
