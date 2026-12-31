/**
 * Recipes from a post's caption: words someone copied, or the words in a
 * screenshot of it. Pure: nothing here opens a page or sends anything.
 */
import { splitRunTogether } from "./ingredients";
import { type ImportedRecipe, recipeFromText, tidyCaption } from "./recipeImport";

/** Facebook hands other apps the link to a post, never its words. */
export function isFacebook(link: string | null | undefined): boolean {
  const t = (link ?? "").trim();
  if (!t) return false;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`);
    return /^https?:$/.test(u.protocol) && /(^|\.)(?:facebook\.com|fb\.com|fb\.watch|fb\.me)$/i.test(u.hostname);
  } catch {
    return false;
  }
}

const POSTS: [RegExp, string][] = [
  [/(^|\.)(?:facebook\.com|fb\.com|fb\.watch|fb\.me)$/i, "Facebook"],
  [/(^|\.)instagram\.com$/i, "Instagram"],
  [/(^|\.)tiktok\.com$/i, "TikTok"],
  [/(^|\.)(?:youtube\.com|youtu\.be)$/i, "YouTube"],
  [/(^|\.)(?:pinterest\.\w+|pin\.it)$/i, "Pinterest"],
  [/(^|\.)threads\.(?:net|com)$/i, "Threads"],
];

/** "Facebook" for a link to a post there; null for an ordinary website. */
export function postSite(link: string | null | undefined): string | null {
  const l = asLink(link ?? "");
  return l ? POSTS.find(([re]) => re.test(new URL(l).hostname))?.[1] ?? null : null;
}

/** A whole web address, or null when it isn't one. */
export function asLink(text: string): string | null {
  const t = text.trim();
  if (!t || /\s/.test(t)) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`);
    // "salt.pepper" isn't a website; one without https:// needs a path or www.
    if (!/^https?:$/.test(u.protocol) || !/\.[a-z]{2,}$/i.test(u.hostname) || u.username) return null;
    return /^https?:/i.test(t) || /^www\./i.test(t) || u.pathname.length > 1 ? u.toString() : null;
  } catch {
    return null;
  }
}

const URLS = /https?:\/\/[^\s"'<>]+/gi;

/** The link, when a link is all that was copied. Some apps add a few words: "Look at this: https://…". */
export function onlyLink(text: string): string | null {
  const whole = asLink(text);
  if (whole) return whole;
  const found = text.match(URLS) ?? [];
  const rest = text.replace(URLS, " ").trim();
  return found.length === 1 && rest.length <= 80 && !/\d/.test(rest) && !rest.includes("\n") ? asLink(found[0].replace(/[.,;!?)]+$/, "")) : null;
}

/** A link to the post itself, copied along with its words. */
export function postLinkIn(text: string): string | null {
  return (text.match(URLS) ?? []).map((l) => asLink(l.replace(/[.,;!?)]+$/, ""))).find((l) => postSite(l)) ?? null;
}

const words = (l: string) => l.replace(/[^\p{L}\p{N}&'’ ]+/gu, " ").replace(/\s+/g, " ").trim();
const BULLET = /^\s*(?:[•\-–*▢☐□·▪‣◦]|\p{Extended_Pictographic})/u;
const AMOUNT = /^[^\p{L}\p{N}¼½¾⅓⅔⅛]*(?:\d|[¼½¾⅓⅔⅛]|an? (?:pinch|dash|handful|cup|few)\b)/iu;
const NUMBERED = /^\s*(?:step\s*)?\d{1,2}\s*(?:[.):]|️?⃣)\s*\S/iu;
const ING = /^(?:the )?ingredients?\b/i;
const STEPS = /^(?:the )?(?:instructions?|directions?|method|steps?|preparation|how to make(?: it)?|to make|cooking instructions?|let'?s cook)$/i;

/** Facebook's own buttons, counts and clock, which a screenshot picks up around the caption. */
const CHROME = new RegExp(
  [
    String.raw`^\d{1,2}:\d{2}(?:\s?[ap]m)?(?:\s.{0,12})?$`, // clock, with signal and battery
    String.raw`^(?:5g|lte|4g|wi-?fi|sos)?\s*\d{0,3}\s?%?$`,
    String.raw`^[\d.,]+\s?[km]?$`,
    String.raw`^(?:see (?:more|less|translation|original)|reels?|for you|explore|video|follow(?:ing)?|like|comment|share|send|save|public|sponsored|suggested for you|watch more reels|use template|remix|menu|home|friends|marketplace|notifications|profile|back|search)$`,
    String.raw`^(?:like\s+comment|home\s+(?:reels|friends|video))\b.*$`,
    String.raw`^[\d.,]+\s?[km]?\s+(?:likes?|comments?|shares?|views?|plays?|reactions?|followers?)\b.*$`,
    String.raw`^original audio\b.*$`,
    String.raw`^.{0,60}\boriginal audio$`,
  ].join("|"),
  "i"
);
/** Everything from here down is other people. */
const COMMENTS = /^(?:most relevant|all comments|newest|all reactions?|(?:write|add) (?:a |your )?(?:public )?comment|comment as|view (?:more|all|previous) comments?|.{1,40} and [\d.,]+\s?[km]? others)\b/i;
/** The line with the page's name, or the one under it saying when it was posted. */
const BYLINE = /(?:^|\s|[·•.])follow(?:ing)?\s*$|^(?:\d{1,2}\s?(?:m|h|d|w|y|hrs?|mins?|days?)|just now|yesterday(?: at .*)?|(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\.? \d{1,2}(?:, \d{4})?(?: at \d.*)?)\s*(?:[·•.].{0,4})?$/i;

/** Slips photo readers make in every recipe: "Ibs" for lbs, "oll" for oil, "l cup" for 1 cup. */
const fixSlips = (l: string) =>
  l
    .replace(/\b[I|](bs?)\b/g, "l$1")
    .replace(/\boll\b/g, "oil")
    .replace(/\bOll\b/g, "Oil")
    .replace(/^([^\p{L}\p{N}]*)[lI|](?= (?:cups?|tbsp|tsp|tablespoons?|teaspoons?|lbs?|pounds?|oz|ounces?|cans?|sticks?|cloves?|large|medium|small)\b)/u, "$11");

/** The caption's own lines out of one screenshot. */
function captionLines(raw: string): string[] {
  let lines = raw.replace(/\r/g, "").split("\n").map((l) => l.replace(/[ \t\u00a0]+/g, " ").trim()).filter(Boolean);
  const comments = lines.findIndex((l) => COMMENTS.test(words(l)));
  if (comments > 0) lines = lines.slice(0, comments);
  // The name of the page sits above the caption, never below the first ingredient.
  let byline = -1;
  for (let i = 0; i < Math.min(lines.length, 14); i++) {
    if (ING.test(words(lines[i])) && i > 0) break;
    if (BYLINE.test(lines[i])) byline = i;
  }
  return lines
    .slice(byline + 1)
    .map((l) => l.replace(/\s*(?:…|\.\.\.)?\s*\bsee (?:less|more)$/i, "").trim())
    .map(fixSlips)
    .filter((l) => l && !/^(?:#[\p{L}\p{N}_]+\s*)+$/u.test(l) && !CHROME.test(l) && !CHROME.test(words(l) || "0"));
}

const same = (a: string, b: string) => {
  const k = (s: string) => words(s).toLowerCase().replace(/\s/g, "");
  return k(a).length > 3 && k(a) === k(b);
};

/** Puts lines that only broke because the screen is narrow back together. */
function unwrap(lines: string[]): string[] {
  const width = Math.max(0, ...lines.map((l) => l.length));
  const numbered = lines.filter((l) => NUMBERED.test(l)).length >= 2;
  const out: string[] = [];
  let part: "" | "ing" | "steps" = "";
  let before = ""; // the last line as it stood on the screen
  for (const l of lines) {
    const w = words(l);
    const head = (ING.test(w) && w.length < 45) || STEPS.test(w);
    const wrapped = !!before && width > 24 && before.length + 1 + l.split(" ")[0].length > width * 0.88;
    const starts = head || BULLET.test(l) || NUMBERED.test(l) || (part !== "steps" && AMOUNT.test(l));
    const ended = /[.!?:]$/.test(before);
    const joins =
      out.length > 0 && !starts && before !== "" &&
      (part === "steps" ? (numbered ? wrapped || !ended : wrapped && !ended) : wrapped && !ended && /^[\p{Ll}(&+]/u.test(l));
    if (joins) out[out.length - 1] += ` ${l}`;
    else out.push(l);
    if (head) part = STEPS.test(w) ? "steps" : "ing";
    before = head ? "" : l;
  }
  return out;
}

/** The words from one or more screenshots of the same caption, top to bottom, as the caption was written. */
export function captionFromScreens(screens: string[]): string {
  let all: string[] = [];
  for (const s of screens) {
    let next = captionLines(s);
    // Scrolling leaves a few lines on both screenshots. The very last one may be cut in half.
    for (const back of [1, 2, 3]) {
      const last = all[all.length - back];
      const at = last ? next.findIndex((l) => same(l, last)) : -1;
      if (at >= 0) {
        all = all.slice(0, all.length - back + 1);
        next = next.slice(at + 1);
        break;
      }
    }
    all.push(...next);
  }
  return unwrap(all).join("\n");
}

/** Who posted it, from the line with their name and the Follow button. Only that line will do: no name is better than a wrong one. */
export function creatorIn(screens: string[]): string | null {
  for (const s of screens) {
    const lines = s.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 14);
    for (const l of lines) {
      if (ING.test(words(l))) break;
      const at = l.match(/^(.*?)\s*[·•.\-]?\s*\bfollow(?:ing)?$/i);
      if (!at) continue;
      const name = at[1].replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.!)]+$/gu, "").trim();
      if (/\p{L}{2}/u.test(name) && name.length <= 60 && !CHROME.test(name)) return name;
    }
  }
  return null;
}

/** A plain web search for the creator's own page, which the person opens. */
export function searchFor(caption: string, creator: string | null): string {
  const dish = words(caption.split("\n").find((l) => words(l).length > 3) ?? "").split(" ").slice(0, 8).join(" ");
  return `https://www.google.com/search?q=${encodeURIComponent([creator, dish, "recipe"].filter(Boolean).join(" "))}`;
}

/** The app cut the caption off before it was copied. */
export const cutShort = (text: string) => /(?:…|\.\.\.)\s*(?:see )?more\s*$/i.test(text.trim());

const HANDLE = /^@[\w.]{2,}$|^(?=.*[._\d])(?=.*[a-z])[a-z][\w.]{3,}$/;
/** "Made Up Kitchen", "Cooking With Test": how people name a page, not a dish. */
const PAGE_NAME = /(?:\b(?:kitchens?|cooks|cooking|eats|foodies?|bakes|bakery|recipes|foods|chef)$|^(?:chef|cooking with|the [\p{L}]+ (?:cook|chef|baker)$))/iu;

/** Links on their own line, and the page's name above the caption, would be taken for the recipe's name. */
function withoutExtras(text: string): string[] {
  const lines = text
    .replace(/(?:…|\.\.\.)\s*(?:see )?more\s*$/i, "")
    .split("\n")
    .map((l) => (postLinkIn(l) ? l.replace(URLS, " ") : l).trim())
    .filter((l) => l && !asLink(l));
  if (lines.length > 1 && BYLINE.test(lines[1]) && !AMOUNT.test(lines[0])) return lines.slice(2);
  if (BYLINE.test(lines[0] ?? "")) return lines.slice(1);
  const next = lines[1] ?? "";
  const nextIsName = !!next && !AMOUNT.test(next) && !BULLET.test(next) && !ING.test(words(next)) && !STEPS.test(words(next));
  return nextIsName && (HANDLE.test(lines[0]) || (lines[0].length <= 40 && PAGE_NAME.test(words(lines[0])))) ? lines.slice(1) : lines;
}

const AMOUNT_NEXT = String.raw`(?=[\d¼½¾⅓⅔⅛]|[Ff]or (?:the|your)\b|\p{Lu}[\p{L} ]{2,30}:)`;
const ING_INSIDE = new RegExp(String.raw`(?:^|[^\p{L}])ingredients?\b[^\p{L}\p{N}¼½¾⅓⅔⅛]{0,10}\s*` + AMOUNT_NEXT, "iu");
const STEPS_INSIDE = /(?:^|[^\p{L}])(?:(?:D(?:irections|IRECTIONS)|I(?:nstructions|NSTRUCTIONS)|M(?:ethod|ETHOD)|S(?:teps|TEPS)|P(?:reparation|REPARATION))\b|(?:directions|instructions|method|steps|preparation)(?=\s*:))[^\p{L}\p{N}]{0,10}\s*(?=\d{1,2}\s*[.):]|\p{Lu})/u;

/** Copying can lose every line break. This puts back the ones a caption can't do without: name, ingredients, steps. */
function withBreaks(line: string): string[] {
  if (line.length < 90) return [line];
  const flat = line.replace(/(?:\s*#[\p{L}\p{N}_]+)+\s*$/u, "");
  const ing = flat.match(ING_INSIDE);
  const start = ing ? ing.index! + ing[0].length : 0;
  let list = flat.slice(start);
  let steps = "";
  const at = list.match(STEPS_INSIDE);
  const one = list.search(/(?:^|\s)1\s*[.)]\s+(?=\p{L})/u);
  if (at) [list, steps] = [list.slice(0, at.index), list.slice(at.index! + at[0].length)];
  else if (one >= 0) [list, steps] = [list.slice(0, one), list.slice(one)];
  let name = ing ? flat.slice(0, ing.index) : "";
  let items = splitRunTogether([list], true);
  if (!ing) {
    // No heading: the words before the first amount are the name.
    if (items.length < 4 || AMOUNT.test(items[0])) return [line];
    [name, items] = [items[0], items.slice(1)];
  }
  if (items.length < 2) return [line];
  const tail = (t: string) => t.replace(/[^\p{L}\p{N}.!?)%°]+$/u, "").trim();
  const cut = name.match(/^(.{4,}?)\s*\p{Extended_Pictographic}/u);
  return [...(cut ? [cut[1], name.slice(cut[1].length)] : [name]), "Ingredients", ...items.map((t) => (t.endsWith(":") ? t : tail(t))), ...(steps.trim() ? ["Instructions", steps.trim()] : [])].filter((l) => l.trim());
}

/** Loose headings ("🧂 INGREDIENTS 🧂") that the plain reader would miss. */
const looseHeading = (l: string) => {
  const w = words(l);
  return w !== l.replace(/:$/, "").trim() && ((ING.test(w) && w.length < 45) || STEPS.test(w));
};

const size = (r: ImportedRecipe | null) => (r ? r.ingredients.length + r.steps.length : 0);

/** A recipe from a caption or note, however it's laid out. */
export function recipeFromCaptionText(copied: string): ImportedRecipe | null {
  const text = withoutExtras(copied.replace(/\r\n?|[\u2028\u2029]/g, "\n")).flatMap(withBreaks).join("\n");
  const plain = recipeFromText(text);
  const tidy = recipeFromText(tidyCaption(text));
  if (!plain || !tidy) return plain ?? tidy;
  if (text.split("\n").some(looseHeading)) return tidy;
  return plain.steps.length === 0 && size(tidy) > size(plain) ? tidy : plain;
}

/** "Full recipe at example.com/lemon-orzo": a recipe page the caption points to. Social sites and bare home pages don't count. */
export function recipeSiteIn(text: string): string | null {
  const found = text.match(/(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}\/[^\s"'<>)\]]+/gi) ?? [];
  for (const raw of found) {
    try {
      const u = new URL(/^https?:/i.test(raw) ? raw : `https://${raw}`);
      if (/(^|\.)(?:facebook\.com|fb\.\w+|instagram\.com|tiktok\.com|youtu\.be|youtube\.com|threads\.\w+|x\.com|twitter\.com|pinterest\.\w+|pin\.it|amazon\.\w+|amzn\.to|linktr\.ee)$/i.test(u.hostname)) continue;
      const path = u.pathname.replace(/[.,;:!?…]+$/, "");
      if (path.length > 2) return `https://${u.host}${path}`;
    } catch {
      /* not an address after all */
    }
  }
  return null;
}
