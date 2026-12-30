/**
 * Turns a recipe page (or pasted text) into a clean recipe. Most recipe
 * sites publish schema.org Recipe data for search engines; that's read
 * first. No AI and no paid service. Pure: takes HTML, returns data.
 */
import { parseIngredientList, type Ingredient } from "./ingredients";

export interface ImportedRecipe {
  title: string;
  source_url: string | null;
  image_url: string | null;
  servings: string | null;
  total_minutes: number | null;
  ingredients: Ingredient[];
  steps: string[];
  /** Kind of dish, cuisine and diet, when the page says. */
  tags: string[];
}

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", deg: "°", ndash: "–", mdash: "—", hellip: "…",
  frac12: "½", frac14: "¼", frac34: "¾", frac13: "⅓", frac23: "⅔", frac18: "⅛", times: "×",
  rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", eacute: "é", egrave: "è", ntilde: "ñ", ccedil: "ç", uuml: "ü", ouml: "ö", iacute: "í", oacute: "ó", aacute: "á", agrave: "à", frasl: "/",
};

function decodeOnce(s: string) {
  return s
    .replace(/&#x([0-9a-f]{1,6});/gi, (m, h) => safeChar(parseInt(h, 16), m))
    .replace(/&#(\d{1,7});/g, (m, d) => safeChar(Number(d), m))
    .replace(/&([a-z]+\d*);/gi, (m, n) => ENTITIES[n] ?? ENTITIES[n.toLowerCase()] ?? m);
}
function safeChar(code: number, fallback: string) {
  try {
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : fallback;
  } catch {
    return fallback;
  }
}

/** Plain text from a possibly HTML, possibly double-encoded string. */
export function cleanText(v: unknown): string {
  if (typeof v !== "string" && typeof v !== "number") return "";
  let s = decodeOnce(String(v));
  // Inline tags join their words; other tags separate them.
  s = s.replace(/<\/?(?:b|i|em|strong|a|span|u|sup|sub|small)\b[^>]*>/gi, "");
  s = s.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>|<\/(p|li|div|h\d)>/gi, "\n").replace(/<[^>]+>/g, " ");
  s = decodeOnce(s).replace(/<[^>]+>/g, " ");
  return s.replace(/[\u200b\u200c\u200d\ufeff\u00ad]/g, "").replace(/[ \t\u00a0\r]+/g, " ").replace(/ *\n\s*/g, "\n").trim();
}
const oneLine = (v: unknown) => cleanText(v).replace(/\s*\n\s*/g, " ").trim();

export function minutesFromIso(v: unknown): number | null {
  if (typeof v !== "string") return null;
  const m = v.trim().match(/^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i);
  if (!m) return null;
  const total = Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) + Number(m[4] ?? 0) / 60;
  return total >= 1 && total < 60 * 24 * 30 ? Math.round(total) : null;
}

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);

function hasType(o: Json, type: string) {
  return asArray(o["@type"]).some((t) => typeof t === "string" && t.replace(/^.*[/:]/, "").toLowerCase() === type.toLowerCase());
}

function findRecipes(v: unknown, out: Json[] = [], depth = 0): Json[] {
  if (depth > 8) return out;
  if (Array.isArray(v)) v.forEach((x) => findRecipes(x, out, depth + 1));
  else if (isObj(v)) {
    if (hasType(v, "Recipe")) out.push(v);
    else for (const x of Object.values(v)) if (x && typeof x === "object") findRecipes(x, out, depth + 1);
  }
  return out;
}

function parseLoose(raw: string): unknown {
  const s = raw.replace(/^\s*(?:<!--|\/\/\s*<!\[CDATA\[|<!\[CDATA\[)/, "").replace(/(?:-->|\/\/\s*\]\]>|\]\]>)\s*$/, "").trim();
  try {
    return JSON.parse(s);
  } catch {
    // Raw line breaks inside strings are the usual mistake.
    try {
      return JSON.parse(s.replace(/[\u0000-\u001f]+/g, " ").replace(/,\s*([}\]])/g, "$1"));
    } catch {
      return null;
    }
  }
}

function stepsFrom(v: unknown, depth = 0): string[] {
  if (depth > 5) return [];
  if (typeof v === "string") {
    const text = cleanText(v);
    const lines = text.split("\n").map((l) => l.replace(/^\s*(?:step\s*)?\d+\s*[.):]\s+/i, "").trim()).filter(Boolean);
    return lines;
  }
  if (Array.isArray(v)) return v.flatMap((x) => stepsFrom(x, depth + 1));
  if (isObj(v)) {
    if (v.itemListElement) return stepsFrom(v.itemListElement, depth + 1);
    const t = oneLine(v.text ?? v.description);
    if (t) return [t.replace(/^\s*(?:step\s*)?\d+\s*[.):]\s+/i, "")];
    if (isObj(v.item)) return stepsFrom(v.item, depth + 1);
    const n = oneLine(v.name);
    return n ? [n] : [];
  }
  return [];
}

function absolute(url: string, base: string | null): string | null {
  try {
    const u = base ? new URL(url, base) : new URL(url);
    if (u.protocol === "http:") u.protocol = "https:";
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

function imageFrom(v: unknown, base: string | null): string | null {
  for (const x of asArray(v)) {
    const url = typeof x === "string" ? x : isObj(x) ? (typeof x.url === "string" ? x.url : typeof x.contentUrl === "string" ? x.contentUrl : null) : null;
    if (url) {
      const abs = absolute(decodeOnce(url).trim(), base);
      if (abs) return abs;
    }
  }
  return null;
}

function servingsFrom(v: unknown): string | null {
  const all = asArray(v).map(oneLine).filter(Boolean);
  if (!all.length) return null;
  // ["4", "4 servings"] → the wordier one.
  const best = all.find((s) => /[a-z]/i.test(s)) ?? all[0];
  return best.replace(/^(?:serves|servings?|yields?|makes)\s*:?\s*/i, (m) => (/^makes/i.test(m) ? "Makes " : "")).slice(0, 60) || null;
}

/** Words worth keeping out of the long keyword lists sites publish. */
const USEFUL_TAGS =
  /^(?:breakfast|brunch|lunch|dinner|dessert|snacks?|appetizers?|side dish(?:es)?|soups?|salads?|sandwich(?:es)?|pasta|pizza|bread|baking|drinks?|sauces?|vegetarian|vegan|gluten[- ]free|dairy[- ]free|nut[- ]free|low[- ]carb|keto|paleo|whole30|high[- ]protein|slow cooker|crock ?pot|instant pot|pressure cooker|air fryer|sheet pan|one[- ]pot|one[- ]pan|grill(?:ed|ing)?|no[- ]bake|make[- ]ahead|freezer[- ]friendly|meal prep|kid[- ]friendly|weeknight|comfort food|holiday|thanksgiving|christmas|chicken|beef|pork|turkey|seafood|fish|shrimp|tofu)$/i;

export function cleanTag(s: string): string {
  const t = s.replace(/\s+/g, " ").replace(/^#/, "").trim().toLowerCase().slice(0, 28).trim();
  return t ? t[0].toUpperCase() + t.slice(1) : "";
}

function tagsFrom(r: Json): string[] {
  const words = (v: unknown) => asArray(v).flatMap((x) => oneLine(x).split(/\s*[,;|]\s*/)).filter(Boolean);
  const short = (s: string) => s.length <= 24 && s.split(" ").length <= 3 && !/recipe|^(?:main|food|other|n\/a|none|all)$/i.test(s);
  const all = [...words(r.recipeCategory).filter(short), ...words(r.recipeCuisine).filter(short), ...words(r.keywords).filter((k) => USEFUL_TAGS.test(k))];
  return Array.from(new Set(all.map(cleanTag).filter(Boolean))).slice(0, 6);
}

const metaTag = (html: string, prop: string) => {
  const re = new RegExp(`<meta\\b[^>]*(?:property|name)=["']${prop}["'][^>]*>`, "i");
  const tag = html.match(re)?.[0];
  return tag?.match(/content=(["'])([\s\S]*?)\1/i)?.[2] ?? null;
};

const byItemprop = (html: string, prop: string) => {
  const out: string[] = [];
  const re = new RegExp(`<([a-z][a-z0-9]*)\\b[^>]*\\bitemprop=["'][^"']*\\b${prop}\\b[^"']*["'][^>]*>([\\s\\S]*?)</\\1>`, "gi");
  for (let m = re.exec(html); m && out.length < 200; m = re.exec(html)) out.push(m[2]);
  return out;
};

export function recipeFromHtml(html: string, url: string | null): ImportedRecipe | null {
  const page = html.slice(0, 4_000_000);
  const found: Json[] = [];
  const re = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi;
  for (let m = re.exec(page); m; m = re.exec(page)) findRecipes(parseLoose(m[1]), found);

  // Roundup pages list several; take the most complete.
  const size = (r: Json) => asArray(r.recipeIngredient ?? r.ingredients).length + stepsFrom(r.recipeInstructions).length;
  const best = found.sort((a, b) => size(b) - size(a))[0];
  if (best && size(best) > 0) {
    const rawIngredients = asArray(best.recipeIngredient ?? best.ingredients).flatMap((x) => cleanText(x).split("\n"));
    const parts = [minutesFromIso(best.prepTime), minutesFromIso(best.cookTime)].filter((x): x is number => x !== null);
    // A few sites cram every ingredient into one string; the page itself is clearer.
    const fromPage = rawIngredients.length <= 1 ? recipeFromHeadings(page, url) : null;
    return {
      title: oneLine(best.name) || oneLine(metaTag(page, "og:title")) || "Untitled recipe",
      source_url: url,
      image_url: imageFrom(best.image, url) ?? imageFrom(metaTag(page, "og:image"), url),
      servings: servingsFrom(best.recipeYield ?? best.yield),
      total_minutes: minutesFromIso(best.totalTime) ?? (parts.length ? parts.reduce((a, b) => a + b, 0) : null),
      ingredients: fromPage?.ingredients ?? parseIngredientList(rawIngredients),
      steps: stepsFrom(best.recipeInstructions),
      tags: tagsFrom(best),
    };
  }

  // Older sites: schema.org microdata in the markup itself.
  const ing = [...byItemprop(page, "recipeIngredient"), ...byItemprop(page, "ingredients")].map(oneLine).filter(Boolean);
  if (ing.length >= 2) {
    const instr = byItemprop(page, "recipeInstructions").flatMap((s) => stepsFrom(s));
    return {
      title: oneLine(byItemprop(page, "name")[0]) || oneLine(metaTag(page, "og:title")) || "Untitled recipe",
      source_url: url,
      image_url: imageFrom(metaTag(page, "og:image"), url),
      servings: servingsFrom(byItemprop(page, "recipeYield")[0]),
      total_minutes: null,
      ingredients: parseIngredientList(ing),
      steps: instr,
      tags: [],
    };
  }
  return recipeFromHeadings(page, url);
}

/** The picture a page offers for link previews, for when the recipe itself isn't on the page. */
export const pageImage = (html: string, url: string | null): string | null => imageFrom(metaTag(html, "og:image"), url);

/**
 * Pages with no recipe data at all: look for an "Ingredients" heading and a
 * "Directions" heading and read what's under them. Only trusted when most
 * lines under Ingredients start with an amount.
 */
function recipeFromHeadings(page: string, url: string | null): ImportedRecipe | null {
  const body = page
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|nav|footer|header|form|svg|aside|template)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<h[1-6]\b[^>]*>/gi, "\n#H# ")
    .replace(/<\/h[1-6]>/gi, "\n")
    .replace(/<(?:li|p|div|tr|section|ul|ol|dt|dd)\b[^>]*>/gi, "\n");
  const ing: string[] = [];
  const steps: string[] = [];
  let mode: "" | "ing" | "steps" = "";
  for (const raw of cleanText(body).split("\n")) {
    const isHeading = raw.startsWith("#H#");
    const line = raw.replace(/^#H#\s*/, "").trim();
    if (!line) continue;
    if (ING_HEAD.test(line)) {
      if (ing.length >= 3) break; // a second recipe on the page
      mode = "ing";
      continue;
    }
    if (STEP_HEAD.test(line) && ing.length > 0) {
      mode = "steps";
      continue;
    }
    if (STOP_HEAD.test(line) || (isHeading && mode === "steps" && steps.length > 0 && !/^step\b/i.test(line))) {
      if (mode === "steps") break;
      mode = "";
      continue;
    }
    if (mode === "ing") {
      if (line.length < 200) ing.push(isHeading ? `${line.replace(/:$/, "")}:` : line);
    } else if (mode === "steps" && line.length > 12) steps.push(line.replace(/^\s*(?:step\s*)?\d+\s*[.):]\s*/i, ""));
    if (ing.length > 80 || steps.length > 60) break;
  }
  const real = ing.filter((l) => !l.endsWith(":"));
  if (real.length < 3 || real.filter((l) => STARTS_WITH_AMOUNT.test(l)).length < real.length * 0.5) return null;
  return {
    title: oneLine(metaTag(page, "og:title")) || oneLine(page.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]) || "Untitled recipe",
    source_url: url,
    image_url: imageFrom(metaTag(page, "og:image"), url),
    servings: null,
    total_minutes: null,
    ingredients: parseIngredientList(ing),
    steps,
    tags: [],
  };
}

const ING_HEAD = /^(?:the )?ingredients?(?: list)?(?: you'?ll need)?\s*:?$/i;
const STEP_HEAD = /^(?:the )?(?:instructions?|directions?|method|steps?|preparation|how to make(?: it)?|to make)\s*:?$/i;
const STOP_HEAD = /^(?:notes?|recipe notes|nutrition(?:al)?(?: info(?:rmation)?| facts)?|tips?|storage|equipment|video|comments?|reviews?|did you make this.*)\s*:?$/i;
const STARTS_WITH_AMOUNT = /^[\s\-•*▢☐□·]*(?:\d|[¼½¾⅓⅔⅛]|an? (?:pinch|dash|handful|cup|few)\b)/i;
const LOOKS_LIKE_STEP = /^\s*(?:step\s*)?\d+\s*[.):]\s+\S+(?:\s+\S+){4,}/i;

/** Pasted recipe text (a caption, a note, a page that couldn't be opened). */
export function recipeFromText(text: string): ImportedRecipe | null {
  const lines = cleanText(text.replace(/</g, "&lt;")).split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return null;
  let title = "";
  let servings: string | null = null;
  let minutes: number | null = null;
  const ing: string[] = [];
  const steps: string[] = [];
  let mode: "start" | "ing" | "steps" | "stop" = "start";
  const hasHeads = lines.some((l) => ING_HEAD.test(l)) || lines.some((l) => STEP_HEAD.test(l));

  for (const line of lines) {
    if (ING_HEAD.test(line)) { mode = "ing"; continue; }
    if (STEP_HEAD.test(line)) { mode = "steps"; continue; }
    if (STOP_HEAD.test(line)) { mode = "stop"; continue; }
    const sv = line.match(/^(?:serves|servings?|yields?|makes)\s*:?\s*(.{1,40})$/i);
    if (sv && mode !== "steps") { servings = servingsFrom(line); continue; }
    const tm = line.match(/^(?:total |cook(?:ing)? |prep )?time\s*:?\s*(?:(\d+)\s*h(?:ou)?rs?)?\s*(?:(\d+)\s*m(?:in(?:ute)?s?)?)?$/i);
    if (tm && (tm[1] || tm[2])) { minutes = (minutes ?? 0) + Number(tm[1] ?? 0) * 60 + Number(tm[2] ?? 0); continue; }
    if (mode === "stop") continue;
    if (mode === "ing") { ing.push(line); continue; }
    if (mode === "steps") { steps.push(line.replace(/^\s*(?:step\s*)?\d+\s*[.):]\s*/i, "")); continue; }
    if (!title && !STARTS_WITH_AMOUNT.test(line)) { title = line.slice(0, 120); continue; }
    if (hasHeads) continue;
    if (LOOKS_LIKE_STEP.test(line)) steps.push(line.replace(/^\s*(?:step\s*)?\d+\s*[.):]\s*/i, ""));
    else if (STARTS_WITH_AMOUNT.test(line) || /^[\-•*▢☐□]/.test(line)) ing.push(line);
    else if (ing.length > 0) steps.push(line);
  }
  const ingredients = parseIngredientList(ing);
  if (ingredients.length === 0) return null;
  return { title: title || "Untitled recipe", source_url: null, image_url: null, servings, total_minutes: minutes, ingredients, steps: steps.filter(Boolean), tags: [] };
}
