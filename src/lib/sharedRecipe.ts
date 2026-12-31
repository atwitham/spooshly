/**
 * Recipes sent in from another app's share button, through the "Send to
 * Splooshly" shortcut on an iPhone. The shortcut opens
 * /recipes/new#text=<words from the screenshot>&link=<the shared link>.
 * Everything sits after the #, so it stays on the phone and never reaches a
 * server until someone taps Save. Pure, apart from the two "keep" helpers.
 */
import { type ImportedRecipe, recipeFromText, tidyCaption } from "./recipeImport";

export interface SharedRecipe {
  link: string;
  text: string;
}

const MAX_TEXT = 20_000;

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

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    // The shortcut can pass the words on as they are; a lone % isn't a mistake.
    return s;
  }
};

/** Reads what the shortcut sent. The link comes last, so it can hold its own & and =. */
export function parseShared(hash: string): SharedRecipe | null {
  const h = hash.replace(/^#/, "");
  const at = h.search(/(?:^|&)link=/);
  const tail = at < 0 ? "" : decode(h.slice(h.indexOf("link=", at) + 5)).trim();
  const rest = at < 0 ? h : h.slice(0, at);
  const text = rest.startsWith("text=") ? decode(rest.slice(5)).slice(0, MAX_TEXT).trim() : "";
  // Some apps share a sentence with the link in it.
  const link = tail.match(/https?:\/\/[^\s"'<>]+/i)?.[0].slice(0, 2000) ?? "";
  return link || text ? { link, text } : null;
}

const KEY = "splooshly-shared-recipe";
const KEEP_FOR = 30 * 60_000;

/** Holds on to a shared recipe while someone signs in. Gone when the tab closes. */
export function keepShared(hash: string) {
  try {
    if (parseShared(hash)) sessionStorage.setItem(KEY, JSON.stringify({ hash, at: Date.now() }));
  } catch {
    /* private browsing: sign in, then share again */
  }
}

/** Something is waiting for whoever just signed in. */
export function hasShared(): boolean {
  try {
    return sessionStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

/** What was kept, once. */
export function takeShared(): string | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    const v = raw ? (JSON.parse(raw) as { hash?: unknown; at?: unknown }) : null;
    return v && typeof v.hash === "string" && Date.now() - Number(v.at) < KEEP_FOR ? v.hash : null;
  } catch {
    return null;
  }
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

/** Loose headings ("🧂 INGREDIENTS 🧂") that the plain reader would miss. */
const looseHeading = (l: string) => {
  const w = words(l);
  return w !== l.replace(/:$/, "").trim() && ((ING.test(w) && w.length < 45) || STEPS.test(w));
};

/** Who posted it, from the line with their name and the Follow button. Only used to credit them, so no guess is better than a wrong one. */
export function creatorIn(screens: string[]): string | null {
  for (const s of screens) {
    const lines = s.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 14);
    for (let i = 0; i < lines.length; i++) {
      const at = lines[i].match(/^(.*?)\s*[·•.\-]?\s*\bfollow(?:ing)?$/i);
      if (!at) continue;
      const name = at[1].replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.!)]+$/gu, "").trim();
      if (name.length >= 2 && name.length <= 60 && !CHROME.test(name)) return name;
    }
  }
  return null;
}

/** The dish, as well as one screenshot can say: the first words of the caption. */
export function dishIn(text: string): string {
  return words(text.split("\n").find((l) => words(l).length > 3) ?? "").split(" ").slice(0, 8).join(" ");
}

/** A plain web search for the creator's own page. The person opens it and picks; nothing is read from the results. */
export const searchFor = (dish: string, creator: string | null) => `https://www.google.com/search?q=${encodeURIComponent([creator, dish, "recipe"].filter(Boolean).join(" "))}`;

const PARTS = "splooshly-shared-parts";
/** A long caption can be shared in two goes. Earlier parts of the same post wait on this phone for ten minutes. */
export function addPart(link: string, text: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(PARTS) ?? "null") as { link?: string; texts?: string[]; at?: number } | null;
    const before = v && v.link === link && Array.isArray(v.texts) && Date.now() - Number(v.at) < 10 * 60_000 ? v.texts.slice(-5) : [];
    const texts = before.includes(text) ? before : [...before, text];
    localStorage.setItem(PARTS, JSON.stringify({ link, texts, at: Date.now() }));
    return texts;
  } catch {
    return [text];
  }
}
export function dropParts() {
  try {
    localStorage.removeItem(PARTS);
  } catch {
    /* nothing kept */
  }
}

const size = (r: ImportedRecipe | null) => (r ? r.ingredients.length + r.steps.length : 0);

/** A recipe from a caption or note, however it's laid out. */
export function recipeFromCaptionText(text: string): ImportedRecipe | null {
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
