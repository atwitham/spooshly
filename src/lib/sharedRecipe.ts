/**
 * Recipes from a post's caption: words someone copied, or the words in a
 * screenshot of it. Pure: nothing here opens a page or sends anything.
 */
import { parseIngredientLine, splitRunTogether } from "./ingredients";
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

/** Other ways captions head the list, and the steps. */
const NEED = String.raw`(?:(?:here['’]?s |all |everything )?(?:what )?you(?:['’]?ll| will)? need|(?:shopping|grocery|ingredients?) list|(?:here['’]?s )?what['’]?s in it|what (?:i|we) used|what goes in(?: it)?)`;
const MAKE = String.raw`(?:(?:here['’]?s )?how (?:to|i|we) make(?: it| them| this)?|to make(?: it| them| this)?|here['’]?s how(?: to do it)?|how to|what to do|how it['’]?s (?:made|done)|cooking steps|let['’]?s (?:cook|make it))`;
const ING_SAID = String.raw`(?:the )?ingredients?(?:\s+(?:list|needed|(?:that )?you(?:['’]?ll| will)? need))?`;
/** Inside a line it has to be the plural, and not "Two Ingredient Bagels" or "5 Ingredients Chili". */
const ING_HERE = String.raw`(?<!\b(?:\d+|two|three|four|five|six|seven|eight|nine|ten|few)[\s-])(?:the )?(?:ingredients|ingredient(?= list\b))(?:\s+(?:list|needed|(?:that )?you(?:['’]?ll| will)? need))?`;
const ING_LINE = new RegExp(`^${ING_SAID}$`, "i");
const NEED_LINE = new RegExp(`^${NEED}$`, "i");
const MAKE_LINE = new RegExp(`^${MAKE}$`, "i");

/** Facebook's own buttons, counts and clock, which a screenshot picks up around the caption. */
const CHROME = new RegExp(
  [
    String.raw`^\d{1,2}:\d{2}(?:\s?[ap]m)?(?:\s.{0,12})?$`, // clock, with signal and battery
    String.raw`^(?:5g|lte|4g|wi-?fi|sos)?\s*\d{0,3}\s?%?$`,
    String.raw`^[\d.,]+\s?[km]?$`,
    String.raw`^(?:see (?:more|less|translation|original)|reels?|for you|explore|video|follow(?:ing)?|like|comment|share|send|save|public|sponsored|suggested for you|watch more reels|use template|remix|menu|home|friends|marketplace|notifications|profile|back|search)$`,
    String.raw`^(?:like\s+comment|home\s+(?:reels|friends|video))\b.*$`,
    String.raw`^(?:[\d.,]+\s?[km]?\s+){1,2}(?:likes?|comments?|shares?|views?|plays?|reactions?|followers?)\b.*$`,
    String.raw`^original audio\b.*$`,
    String.raw`^.{0,60}\boriginal audio$`,
  ].join("|"),
  "i"
);
/** Everything from here down is other people. */
const COMMENTS = /^(?:most relevant|all comments|newest|all reactions?|(?:write|add) (?:a |your )?(?:public )?comment|comment as|view (?:more|all|previous) comments?|.{1,40} and [\d.,]+\s?[km]? others)\b/i;
const MONTH = "(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)";
/** When it was posted: "3h · 🌐", "December 28 at 4:05 PM". "30 mins" alone is how long the dish takes. */
const POSTED = new RegExp(String.raw`^(?:(?:\d{1,2}\s?(?:m|h|d|w|y|hrs?|mins?|days?)\s*[·•].{0,6}|\d{1,2} ?[hdwy]$)|just now|yesterday(?: at .*)?|${MONTH}\.? \d{1,2}(?:, \d{4})?(?: at \d.*)?)\s*(?:[·•.].{0,4})?$`, "i");

/** The name on a line that ends with the Follow button. "Don't forget to follow" and "So easy to follow" have none. */
function nameByFollow(line: string): string | null {
  const at = line.match(/^(.*?)\s*([·•.\-|]?)\s*\bfollow(?:ing)?$/i);
  // The button has a capital. In lower case it's part of a sentence, unless a dot sets it apart.
  if (!at || (!at[2] && !/Follow|FOLLOW/.test(line))) return null;
  // The round profile picture is read as a few letters, with a gap after it: "Oo  Made Up Kitchen".
  const name = at[1].replace(/^\s*\S{1,3}\s{2,}(?=\S{2})/, "").replace(/^[^\p{L}\p{N}@]+|[^\p{L}\p{N}.!)]+$/gu, "").replace(/\s+/g, " ").trim();
  if (!/\p{L}{2}/u.test(name) || name.length > 60 || CHROME.test(name)) return null;
  // Someone asking you to follow, or a sentence that happens to end with the word.
  if (/^(?:please|pls|don['’]?t|do not|make sure|be sure|remember|like|if|want|click|tap|hit|press|go|give|save|share|comment|tag|turn|subscribe|for|so|it|this|that|these|super|very|really|easy|simple|quick|thanks|thank you|your|you)\b/i.test(name)) return null;
  if (/(?:^|\s)(?:to|and|&|or|please|pls|also|then|can|could|will|must|should|you|we|i|just|now|a|the|for|others|easily|below|here|recipes? (?:you|to).*)$/i.test(name)) return null;
  if (/[!?,;:]\s/.test(name) || /\b(?:forget|subscribe|you['’]?ll|easy|simple)\b/i.test(name)) return null;
  // A name has a capital, unless it's a handle.
  return /^[\p{Lu}\p{N}@]/u.test(name) || !/\s/.test(name) || at[2] ? name : null;
}
/** The line with the page's name, or the one under it saying when it was posted. */
const isByline = (l: string) => POSTED.test(l) || /^[^\p{L}\p{N}]*follow(?:ing)?$/iu.test(l) || nameByFollow(l) !== null;

const MEASURE = String.raw`(?:cups?|tbsp|tsp|tablespoons?|teaspoons?|lbs?|pounds?|oz|ounces?|cans?|sticks?|cloves?|large|medium|small)`;
/** Slips photo readers make in every recipe: "Ibs" for lbs, "11b" for 1 lb, "11/2" for 1 1/2, "oll" for oil, "l cup" for 1 cup. */
const fixSlips = (l: string) =>
  l
    .replace(/^([^\p{L}\p{N}]*)11[I|]b\b/u, "$11 lb")
    .replace(/(\d) ?[1lI|]b(s?)\b/g, "$1 lb$2")
    .replace(/^([^\p{L}\p{N}]*)(?:1b|Tlb)\b/u, "$11 lb")
    .replace(/\b[I|](bs?)\b/g, "l$1")
    .replace(/(^|\s)(\d)((?:1\/[2348]|[23]\/[348]|[57]\/8)\s)/g, "$1$2 $3")
    .replace(/^([^\p{L}\p{N}]*\d{1,2})(?=\p{Ll}{4,})/u, "$1 ")
    .replace(/\bthsp\b/g, "tbsp")
    .replace(/\boll\b/g, "oil")
    .replace(/\bOll\b/g, "Oil")
    .replace(new RegExp(`^([^\\p{L}\\p{N}]*)[lI|](?= ${MEASURE}\\b)`, "u"), "$11");

/** "½ cup" comes out as "Y2 cup" or "V2 cup". The other small fractions come out as anything, so they're left for the person to see. */
const fixHalf = (l: string) => l.replace(new RegExp(`^[YV¥%"’']2[.;]? (?=${MEASURE}\\b)`), "1/2 ");

/** A tick or a dot as a photo reader sees it: "v/", "M", "HB", "&", "{4". Never a word, and never an amount. */
const falseMark = (t: string) =>
  t.length <= 4 && !/^[\d¼½¾⅓⅔⅛]/.test(t) && (/^(?!(?:an?|to|of|or|up|no|my)$)\p{L}{1,2}$/iu.test(t) || /^[A-Z]\d{2}$/.test(t) || /[^\p{L}\p{N}.,'’(@-]/u.test(t));
const SIZE_NEXT = /^\d[\d./ -]*\s*-?\s*(?:oz|ounces?|g|grams?|ml|inch|in|lbs?|pounds?|")\b/i;

/**
 * Photo readers turn the tick in front of each ingredient into odd letters or
 * digits. One line can't tell, the whole list can: the same kind of oddity
 * before most of its amounts is a mark, so it goes from every line.
 */
function withoutFalseMarks(lines: string[]): string[] {
  const head = lines.findIndex((l) => words(l).length < 45 && (ING.test(words(l)) || NEED_LINE.test(words(l))));
  const ends = lines.findIndex((l, i) => i > head && (STEPS.test(words(l)) || MAKE_LINE.test(words(l))));
  const from = head + 1;
  const to = ends < 0 ? lines.length : ends;
  const AMT = /^[\d¼½¾⅓⅔⅛]|^[YVv¥%"’']2[.;]? |^[lI|] |^Tlb /;
  const list = lines.slice(from, to).map((line) => {
    const m = line.match(/^(\S+)\s+(.+)$/);
    const first = m?.[1] ?? "";
    const rest = m?.[2] ?? line;
    const digits = first.match(/^([^\p{L}\p{N}]*)(\d{1,2})[^\p{L}\p{N}]*$/u);
    return { line, first, rest, key: digits?.[2] ?? null, sign: digits?.[1] ?? "", next: AMT.test(rest) };
  });
  type Line = (typeof list)[number];
  const fraction = (x: Line) => /^\d\/\d/.test(x.rest);
  // "4 1 onion", "{4 2 tbsp": the same number in front of another number, again and again, is a tick too. "2 14 oz cans" and "1 1/2 cups" aren't that.
  const odd = (x: Line) => x.key !== null && /^\d/.test(x.rest) && (Number(x.key) > 12 || (!fraction(x) && (!SIZE_NEXT.test(x.rest) || /[£{[#]/.test(x.sign))));
  const keys = new Set(list.filter((x) => odd(x) && (/[£{[#]/.test(x.sign) || list.filter((y) => y.key === x.key && odd(y)).length > 1)).map((x) => x.key));
  /** What stands before the amount, when something odd does. */
  const mark = (x: Line): string | null => {
    if (x.key !== null) {
      if (/[£{[#]/.test(x.sign) || (/^\d/.test(x.rest) && (odd(x) || keys.has(x.key)))) return x.first;
      if (/^\p{Lu}/u.test(x.rest)) return null;
    } else if (x.next && falseMark(x.first)) return x.first;
    return x.line.match(/^(?:v\/?|[^\p{L}\p{N}(¼½¾⅓⅔⅛]+)(?=\d)/u)?.[0] ?? null;
  };
  const found = list.map(mark);
  const amounts = list.filter((x, i) => found[i] !== null || AMT.test(x.line)).length;
  const n = found.filter((f) => f !== null).length;
  const sure = n >= 2 && n >= amounts * 0.6;
  const fixed = list.map((x, i) => {
    // No food starts "v/ 2".
    if (!sure) return fixHalf(fixSlips(x.line.replace(/^[vV]{1,2}(?:\/\s*|\s+)(?=\d)/, "")));
    const m = found[i];
    if (m !== null) return fixHalf(fixSlips(x.line.slice(m.length).trim()).replace(/^v2 /, "V2 "));
    // "4 Salt and pepper", "HB Vegetable oil"
    const bare = x.first !== "" && (x.key !== null ? /^\p{Lu}/u.test(x.rest) && (keys.has(x.key) || x.sign !== "") : falseMark(x.first) && !new RegExp(`^${MEASURE}\\b`, "i").test(x.rest));
    return fixHalf(fixSlips(bare ? x.rest : x.line));
  });
  // "½ cup" can also lose its top half. Someone who writes "3 cups" doesn't write "2 cup".
  const plural = fixed.some((l) => /^[\d /.]*\d cups\b/.test(l));
  return [...lines.slice(0, from).map(fixSlips), ...fixed.map((l) => (plural ? l.replace(/^2 (?=cup\b)/, "1/2 ") : l)), ...lines.slice(to).map(fixSlips)];
}

/** The caption's own lines out of one screenshot. */
function captionLines(raw: string): string[] {
  let lines = raw.replace(/\r/g, "").split("\n").map((l) => l.replace(/[ \t\u00a0]+/g, " ").trim()).filter(Boolean);
  const comments = lines.findIndex((l) => COMMENTS.test(words(l)));
  if (comments > 0) lines = lines.slice(0, comments);
  // The name of the page sits above the caption, never below the first ingredient.
  let byline = -1;
  for (let i = 0; i < Math.min(lines.length, 14); i++) {
    if (ING.test(words(lines[i])) && i > 0) break;
    if (isByline(lines[i])) byline = i;
  }
  return lines
    .slice(byline + 1)
    .map((l) => l.replace(/\s*(?:…|\.\.\.)?\s*\bsee (?:less|more)$/i, "").trim())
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
  return unwrap(withoutFalseMarks(all)).join("\n");
}

/** Who posted it, from the line with their name and the Follow button. Only that line will do: no name is better than a wrong one. */
export function creatorIn(screens: string[]): string | null {
  for (const s of screens) {
    const lines = s.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 14);
    for (const l of lines) {
      if (ING.test(words(l))) break;
      const name = nameByFollow(l);
      if (name) return name;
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

const HANDLE = /^@[\w.]{2,}$|^(?!(?:\w\.)+\w?$)(?=.*[._\d])(?=.*[a-z])[a-z][\w.]{3,}$/;
/** Never a dish: "Sam Example Cooks", "Cooking with Sam", "The Lazy Cook". */
const PAGE_NAME = /^(?!.*\bfor cooks$).*\bcooks$|^cooking with \p{L}+$|^the \p{L}+ (?:cook|chef|baker)$/iu;
/** Mostly a page, "Made Up Kitchen", but "Copycat Panda Kitchen" is a dish. Only with a dish's name right under it. */
const MAYBE_PAGE = /^(?!.*\b(?:copycat|copy cat|style|inspired|from|like|my|our)\b).+\b(?:kitchen|bakery|foodie)$/i;
const SMALL_WORD = /^(?:a|an|and|the|of|with|in|on|for|to|or|n|&)$/i;
/** "Lemon Chicken Orzo": capitals, and not a sentence. */
const dishLike = (l: string) => {
  const w = words(l).split(" ").filter((x) => !SMALL_WORD.test(x));
  return w.length > 0 && l.length <= 60 && !/[.,;:!?]/.test(l) && !/^(?:serves|makes|yields?|prep|cook|total)\b/i.test(l) && w.every((x) => /^[\p{Lu}\p{N}]/u.test(x));
};

/** Links on their own line, and the page's name above the caption, would be taken for the recipe's name. When in doubt the first line stays: a page's name is easy to spot and change. */
function withoutExtras(text: string): string[] {
  const lines = text
    .replace(/(?:…|\.\.\.)\s*(?:see )?more\s*$/i, "")
    .split("\n")
    .map((l) => (postLinkIn(l) ? l.replace(URLS, " ") : l).trim())
    .filter((l) => l && !asLink(l));
  const [first = "", next = ""] = lines;
  // The page's name, then when it was posted.
  if (POSTED.test(next) && !AMOUNT.test(first)) return lines.slice(2);
  if (/^follow(?:ing)?$/i.test(next) && !AMOUNT.test(first)) return lines.slice(2);
  if (isByline(first)) return lines.slice(1);
  if (nameByFollow(next) && lines.length > 2) return [first, ...lines.slice(2)];
  const w = words(next);
  const nextIsWords = !!next && !AMOUNT.test(next) && !BULLET.test(next) && !ING.test(w) && !STEPS.test(w) && !NEED_LINE.test(w) && !MAKE_LINE.test(w);
  if (!nextIsWords || first.length > 40) return lines;
  const page = words(first);
  return HANDLE.test(first) || PAGE_NAME.test(page) || (MAYBE_PAGE.test(page) && dishLike(next)) ? lines.slice(1) : lines;
}

/** What people put in front of each thing in a list: ticks, dots, dashes, arrows, any emoji. */
const MARK = String.raw`(?:\p{Extended_Pictographic}[\uFE0F\u200D\p{Extended_Pictographic}\p{Emoji_Modifier}]*|[•·●○◦‣▪▫■□▢☐☑✓✔❖◆◇→➜➤►▸▶»›>~+*–—-]\uFE0F?)`;
const MARKS_FIRST = new RegExp(`^(?:${MARK}\\s*)+(?=\\S)`, "u");
/** "A Few Good Meatballs" is a name, "a few basil leaves" isn't. */
const A_TITLE = /^An? \p{Lu}\p{Ll}+ \p{Lu}/u;
/** "1. 1 lb pasta": the first number counts the lines. */
const COUNTED_LINE = /^\d{1,2}(?:\.\s+|\)\s*)(?=(?:\d|[¼½¾⅓⅔⅛]|an? (?:pinch|dash|handful|cup|few)\b))/i;

/** One line for each thing in a list that lost its line breaks but kept its marks. */
function atMarks(list: string, lead: string): string[] {
  // "1. 1 lb pasta 2. 2 tbsp oil"
  if (COUNTED_LINE.test(list)) {
    const out: string[] = [];
    let rest = list.replace(COUNTED_LINE, "");
    for (let n = 2; ; n++) {
      const at = rest.search(new RegExp(`\\s${n}[.)]\\s*(?=[\\d¼½¾⅓⅔⅛\\p{L}])`, "u"));
      if (at < 0) break;
      out.push(rest.slice(0, at));
      rest = rest.slice(at).replace(/^\s\d{1,2}[.)]\s*/, "");
    }
    if (out.length) return [...out, rest].map((x) => x.trim()).filter(Boolean);
  }
  // A dash or a star is a mark only when the list starts with one: "olive oil - 2 tbsp" isn't a list.
  const mark = lead.match(new RegExp(`(${MARK})\\s*$`, "u"))?.[1];
  if (!mark) return [list];
  const plain = mark.replace(/\uFE0F/g, "");
  const emoji = /\p{Extended_Pictographic}/u.test(plain);
  const parts = list.split(new RegExp(`\\s+${emoji ? MARK : `${plain.replace(/[+*]/g, "\\$&")}\\uFE0F?`}\\s*(?=[\\d¼½¾⅓⅔⅛\\p{L}])`, "u"));
  return parts.map((x) => x.trim()).filter(Boolean);
}

const AMOUNT_NEXT = String.raw`(?=[\d¼½¾⅓⅔⅛]|[Ff]or (?:the|your)\b|\p{Lu}[\p{L} ]{2,30}:)`;
const ING_INSIDE = new RegExp(String.raw`(?:^|[^\p{L}])${ING_HERE}(?![\p{L}'’])[^\p{L}\p{N}¼½¾⅓⅔⅛]{0,12}` + AMOUNT_NEXT, "iu");
const STEPS_INSIDE = /(?:^|[^\p{L}])(?:(?:D(?:irections|IRECTIONS)|I(?:nstructions|NSTRUCTIONS)|M(?:ethod|ETHOD)|S(?:teps|TEPS)|P(?:reparation|REPARATION))\b|(?:directions|instructions|method|steps|preparation)(?=\s*:))[^\p{L}\p{N}]{0,10}\s*(?=\d{1,2}\s*[.):]|\p{Lu})/u;

const NEED_INSIDE = new RegExp(String.raw`(?:^|[^\p{L}])${NEED}(?![\p{L}'’])[^\p{L}\p{N}¼½¾⅓⅔⅛]{1,12}` + AMOUNT_NEXT, "iu");
/** "Ingredients: pasta, olive oil, salt": no amounts, so only a colon will do. */
const BARE_LIST = new RegExp(String.raw`(?:^|[^\p{L}])(?:${ING_HERE}|${NEED})\s*:[^\p{L}\p{N}]{0,10}(?=\p{L})`, "iu");
const MAKE_INSIDE = new RegExp(String.raw`(?:^|[^\p{L}])${MAKE}\s*:[^\p{L}\p{N}]{0,10}\s*(?=\d{1,2}\s*[.):]|\p{L})`, "iu");
/** The same with no colon: "3 cloves garlic How to make it Boil the pasta." Only its capital, and the next one, tell it apart. */
const makeSaid = (list: string) =>
  Array.from(list.matchAll(new RegExp(String.raw`(?<=\s)${MAKE}(?![\p{L}'’])[^\p{L}\p{N}]{1,10}(?=(.))`, "giu"))).find((m) => /^\p{Lu}/u.test(m[0]) && /[\p{Lu}\d]/u.test(m[1]));
const SERVES_INSIDE = /\s[(|·•–-]?\s*((?:serves|makes|yields?)\s*:?\s*\d{1,3}(?:\s*(?:-|–|to)\s*\d{1,3})?(?:\s+(?:servings|people|portions))?)\)?(?=[\s:]|$)/i;
/** "Grandma's 3 Bean Chili", "20 Minute Stir Fry": a number in the dish's own name, by the capital after it. "2 Large" and "1 Tbsp" are amounts. */
const NUMBER_IN_NAME = /^([^\d¼½¾⅓⅔⅛]{0,40}\d{1,2}[- ](?!(?:Large|Medium|Small|Whole|Extra|Cups?|Tbsps?|Tsps?|Tablespoons?|Teaspoons?|Lbs?|Pounds?|Oz|Ounces?|Cloves?|Cans?|Sticks?|Slices?|Packages?|Bags?|T|C|G|Kg|Ml)\b)\p{Lu}[^\d¼½¾⅓⅔⅛:.!?]{2,60}?)\s+(?=[\d¼½¾⅓⅔⅛][\d\s/¼½¾⅓⅔⅛.-]*\p{Ll})/u;

/** Parts of a recipe: "For the sauce:", "Marinade:". */
const SECTION = /^(?:for (?:the |your )?[^:]{2,45}|(?:the )?(?:\p{L}+ )?(?:marinade|sauce|dough|filling|toppings?|dressing|crust|rub|frosting|icing|glaze|batter|coating|seasoning|garnish|salad|slaw|dry|wet))\s*:/iu;
/** Ingredients written with no amount. */
const ON_ITS_OWN = /^(?:(?:kosher|sea|table) )?salt\b|^(?:juice|zest|pinch|dash|handful) of\b|^(?:black )?pepper\b/i;
/** Where the last ingredient runs straight into the steps. */
const START_COOKING = /\s(?:Add|Bake|Beat|Blend|Boil|Bring|Brown|Chop|Coat|Combine|Cook|Cover|Cut|Dice|Drain|Drizzle|Dump|Fill|First|Fold|Fry|Grease|Grill|Heat|In a|Knead|Layer|Let|Line|Make|Marinate|Mash|Melt|Mix|Pat|Place|Pop|Pour|Preheat|Press|Put|Rinse|Roast|Roll|Rub|Saut[eé]|Sear|Season|Serve|Set|Simmer|Slice|Spray|Spread|Sprinkle|Start|Steam|Stir|Throw|Top|Toss|Whisk)\s+(?=[\p{Ll}\d(])/u;

/** "Rice Pudding - 1 cup rice - 2 cups milk - 1 tsp salt": no heading, but the marks show where the list starts. */
function marksInside(flat: string): RegExpMatchArray | null {
  const m = flat.match(new RegExp(`(?<=^[^\\d¼½¾⅓⅔⅛]*\\p{L}[^\\d¼½¾⅓⅔⅛]*)\\s+(?:${MARK}\\s*(?=[\\d¼½¾⅓⅔⅛])|(?=1(?:\\.\\s+|\\)\\s*)[\\d¼½¾⅓⅔⅛]))`, "u"));
  if (!m || /:/.test(flat.slice(0, m.index))) return null;
  const parts = atMarks(flat.slice(m.index! + m[0].length), m[0]);
  // "Olive oil - 2 tbsp Garlic - 4 cloves" has its amounts last, so the last one has no food.
  const list = parts.slice(0, -1).filter((x) => AMOUNT.test(x));
  const end = parts[parts.length - 1].match(/^[\d\s/.¼½¾⅓⅔⅛-]+\p{L}+\.?(?:\s+(.*))?$/u);
  return list.length > 1 && list.length === parts.length - 1 && list.some((x) => parseIngredientLine(x)[0]?.unit) && !(end && !/^\p{Ll}{3,}/u.test(end[1] ?? "") && parseIngredientLine(`${parts[parts.length - 1]} x`)[0]?.unit) ? m : null;
}

/** Copying can lose every line break. This puts back the ones a caption can't do without: name, ingredients, steps. A caption it can't be sure of comes back as it was, so nothing is made up. */
function withBreaks(line: string): string[] {
  if (line.length < 90) return [line];
  let flat = line.replace(/(?:\s+follow (?:me|us|for)\b[^.!?]{0,60}[.!?]*)$/i, "").replace(/(?:\s*#[\p{L}\p{N}_]+)+\s*$/u, "");
  // "Lemon Chicken Serves 4 2 lbs chicken", "Ingredients (serves 4): 2 lbs chicken"
  const said = flat.slice(0, 120).match(SERVES_INSIDE);
  const serves = said?.[1] ?? "";
  if (said) flat = `${flat.slice(0, said.index)}${flat[said.index! + said[0].length] === ":" ? "" : " "}${flat.slice(said.index! + said[0].length)}`;
  const ing = flat.match(ING_INSIDE) ?? flat.match(NEED_INSIDE) ?? flat.match(BARE_LIST) ?? marksInside(flat);
  let list = ing ? flat.slice(ing.index! + ing[0].length) : flat;
  let name = ing ? flat.slice(0, ing.index) : "";
  let steps = "";
  const at = [list.match(STEPS_INSIDE), list.match(MAKE_INSIDE), makeSaid(list)].filter((m): m is NonNullable<typeof m> => !!m).sort((a, b) => a.index! - b.index!)[0];
  const one = list.search(/(?:^|\s)1\s*[.)]\s+(?=\p{L})/u);
  if (at) [list, steps] = [list.slice(0, at.index), list.slice(at.index! + at[0].length)];
  else if (one >= 0) [list, steps] = [list.slice(0, one), list.slice(one)];
  // Commas between things with no amounts: "pasta, olive oil, salt and pepper".
  const listed = list.replace(/[\s.,;]+$/, "").split(/[,;]\s+(?:and\s+)?|\s*(?:\p{Extended_Pictographic}|[•▪·✓✔☑])\uFE0F?\s*/u).filter(Boolean);
  const bare = !!ing && !AMOUNT.test(list) && listed.length > 2 && listed.every((x) => x.length <= 45 && !/[.!?:]/.test(x));
  const numbered = ing ? null : list.match(NUMBER_IN_NAME);
  if (numbered) list = list.slice(numbered[0].length);
  const marked = bare ? [] : atMarks(list, ing?.[0] ?? "");
  let items = bare ? listed : marked.length > 1 ? marked.flatMap((x) => splitRunTogether([x], true)) : splitRunTogether([list], true);
  if (numbered && !items.every((x) => (parseIngredientLine(x)[0]?.name ?? "").length > 2 && !/^[\d\s/.¼½¾⅓⅔⅛-]+\p{L}+$/u.test(x.replace(/^\d+ (?=\p{L}{3,}$)/u, "")))) return [line];
  if (ing && !bare && !items.slice(0, 3).some((x) => AMOUNT.test(x))) return [line];
  if (!ing) {
    // No heading: the words before the first amount are the name.
    const lead = numbered ? [numbered[1]] : [];
    while (!numbered && items.length > 1 && (!AMOUNT.test(items[0]) || (!lead.length && A_TITLE.test(items[0]))) && !SECTION.test(items[0]) && !(lead.length && ON_ITS_OWN.test(items[0]))) lead.push(items.shift()!);
    name = lead.join(" ");
    // "One Pot Pasta 12 oz pasta": the first amount never belongs to the name.
    const own = name.match(/^(.*?\p{L}.*?)\s+((?:\d|[¼½¾⅓⅔⅛]).*)$/u);
    if (own && !numbered && /^\p{Ll}/u.test(own[2].replace(/^[\d\s/.¼½¾⅓⅔⅛-]+/, "")) && parseIngredientLine(own[2])[0]?.unit) {
      name = own[1];
      items.unshift(own[2]);
    }
    // Any other heading before the first amount: no telling where the name stops.
    if (items.length < 3 || /:/.test(name) || new RegExp(`\\b(?:ingredients?|${NEED})\\b(?!\\s+\\p{Lu})`, "iu").test(name)) return [line];
  }
  if (items.length < 2) return [line];
  if (!steps) {
    const end = items[items.length - 1];
    const verb = end.search(START_COOKING);
    if (verb > 0 && /\p{L}{3}/u.test(parseIngredientLine(end.slice(0, verb))[0]?.name ?? "")) [items[items.length - 1], steps] = [end.slice(0, verb).replace(/\s\p{Lu}[^:\d]{2,40}:$/u, ""), end.slice(verb).trim()]; // "3 cloves garlic Now the fun part: Boil …"
  }
  if (!steps) {
    // "2 cups broth. Simmer it all for 10 minutes."
    const last = items[items.length - 1];
    const m = last.match(/^([^.!?:]{3,60})[.!]\s+(\p{Lu}.*)$/u);
    if (m && !/\b(?:oz|lbs?|tbsp|tsp|pkg|c|pt|qt|approx|dr|mr|mrs|st)$/i.test(m[1])) [items[items.length - 1], steps] = [m[1], m[2]];
    else if (/[.!?:]\s+\p{L}/u.test(last.replace(/\b(?:oz|lbs?|tbsp|tsp|pkg|c|pt|qt|approx|dr|mr|mrs|st)\./gi, "")) || last.length > 110) return [line];
  }
  // One that swallowed a sentence is a list we've misread.
  if (items.some((x) => x.length > 160)) return [line];
  const tail = (t: string) => t.replace(/[^\p{L}\p{N}.!?)%°]+$/u, "").trim();
  const cut = name.match(/^(.{4,}?)\s*\p{Extended_Pictographic}/u);
  return [...(cut ? [cut[1], name.slice(cut[1].length)] : [name]), serves, "Ingredients", ...items.map((t) => (t.endsWith(":") ? t : tail(t))), ...(steps.trim() ? ["Instructions", steps.trim()] : [])].filter((l) => l.trim());
}

/** Loose headings ("🧂 INGREDIENTS 🧂") that the plain reader would miss. */
const looseHeading = (l: string) => {
  const w = words(l);
  return w !== l.replace(/:$/, "").trim() && ((ING.test(w) && w.length < 45) || STEPS.test(w));
};

const size = (r: ImportedRecipe | null) => (r ? r.ingredients.length + r.steps.length : 0);

/** A recipe from a caption or note, however it's laid out. */
export function recipeFromCaptionText(copied: string): ImportedRecipe | null {
  // Every way of heading the list or the steps becomes the plain one, and the marks in front of each line go.
  let loose = false;
  let part: "" | "ing" | "steps" = "";
  const all = withoutExtras(copied.replace(/\r\n?|[\u2028\u2029]/g, "\n").replace(/(\d)\uFE0F?\u20E3\s*/g, "$1. "));
  // One line with "1." may be a slip for "1.5 lbs"; a list goes on to 2.
  const counted = [1, 2].every((n) => all.some((l) => COUNTED_LINE.test(l) && l.startsWith(String(n))));
  const lines = all.map((l, i) => {
    const w = words(l);
    const list = ING_LINE.test(w) || NEED_LINE.test(w);
    if (list || STEPS.test(w) || MAKE_LINE.test(w)) {
      part = list ? "ing" : "steps";
      if (NEED_LINE.test(w) || !(ING.test(w) || STEPS.test(w)) || looseHeading(l)) loose = true;
      return list ? "Ingredients" : "Instructions";
    }
    if (ING.test(w) && w.length < 45) part = "ing";
    if (i === 0) return l;
    // A photo reader turns a tick into almost any sign, so nothing but letters stands before an amount.
    const text = l.replace(MARKS_FIRST, "").replace(/^[^\p{L}\p{N}¼½¾⅓⅔⅛(]+(?=[\d¼½¾⅓⅔⅛])/u, "");
    return part !== "steps" && counted ? text.replace(COUNTED_LINE, "") : text;
  });
  const headed = lines.some((l) => ING.test(words(l)) && words(l).length < 45);
  const text = (headed ? lines : lines.flatMap(withBreaks)).join("\n");
  // "5 Ingredient Chili" starts with a number, but it's the name.
  const top = text.split("\n")[0];
  const named = (r: ImportedRecipe | null) => (r && r.title !== top && (A_TITLE.test(top) || (/^\d{1,2}[- ]\p{Lu}/u.test(top) && NUMBER_IN_NAME.test(`${top} 1 a`))) && !r.ingredients.some((i) => i.text === top) ? { ...r, title: top.slice(0, 120) } : r);
  const plain = named(recipeFromText(text));
  const tidy = named(recipeFromText(tidyCaption(text)));
  if (!plain || !tidy) return plain ?? tidy;
  if (loose || text.split("\n").some(looseHeading)) return { ...tidy, servings: tidy.servings ?? plain.servings, total_minutes: tidy.total_minutes ?? plain.total_minutes };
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
