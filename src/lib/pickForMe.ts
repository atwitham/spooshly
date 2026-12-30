/**
 * The Kroger product to pick for a shopping-list item without asking, by the
 * shopper's own choices in "How I shop". First it keeps only products that are
 * clearly the same food, then it goes by price, value and organic. Null when
 * nothing clearly fits, so the item stays open and the shopper chooses.
 */
import type { HowIShop } from "./howIShop";
import { applySynonyms, coreTokens, guessCategory } from "./match";
import { tokens } from "./normalize";
import { perUnit } from "./unitPrice";

export interface Candidate {
  upc: string;
  description: string;
  size: string | null;
  price: number | null;
}

/** Same thing, other words on Kroger's labels. */
const plain = (s: string) =>
  applySynonyms(s)
    .replace(/\b(bath|bathroom) tissues?\b/g, "toilet paper")
    .replace(/\bnon[- ](fat|dairy|stick)\b/g, "non$1");

const words = (s: string) => s.split(" ");
/** Never a stand-in for food someone eats, unless the list says so. */
const ODD_ONE = /\b(dogs?|cats?|pupp(y|ies)|kittens?|pets?|baby food)\b/i;
/** Leaving a word off one of these can mean another food: "almond milk" is not milk. */
const MUST_ALL = new Set(words("milk butter oil sauce cheese flour sugar cream broth stock vinegar juice bean seed powder paste seasoning syrup bread chip cracker soup"));
/** On a label but not on the list, these make it another food: banana chips, garlic salt, chocolate milk. */
const OTHER_FOOD = words(
  "milk butter oil sauce cheese flour sugar cream broth stock vinegar juice bean powder paste seasoning syrup bread chip cracker soup salt chocolate strawberry vanilla " +
    "almond coconut oat soy cashew peanut evaporated condensed powdered eggnog flavored flavor mix kit dip breaded nugget jerky seasoned marinated pickled puree pouch drink " +
    "candy cookie cake pie bar yogurt cereal jam jelly preserve tea soda spread popcorn snack pizza salad burrito sandwich muffin pudding"
);

export const isOrganic = (p: { description: string }) => /\borganic\b/i.test(p.description);

/** Products that are clearly the same food, closest names first and Kroger's order after that. */
function same<T extends Candidate>(name: string, found: T[]): { p: T; score: number }[] {
  const want = coreTokens(plain(name));
  if (!want.length) return [];
  const every = tokens(plain(name));
  const pets = ODD_ONE.test(name);
  // No price at the store usually means it isn't sold there.
  const sold = found.some((p) => p.price !== null) ? found.filter((p) => p.price !== null) : found;
  const head = want[want.length - 1];
  const mayMiss = want.length >= 3 && !MUST_ALL.has(head) ? 1 : 0;
  const fits = sold.flatMap((p) => {
    if (!pets && ODD_ONE.test(p.description)) return [];
    const has = new Set(tokens(plain(p.description)));
    const missing = want.filter((w) => !has.has(w)).length;
    if (missing > mayMiss || !has.has(head)) return [];
    // "boneless" or "unsalted" on the list decides between products that both fit.
    return [{ p, has, score: every.filter((w) => has.has(w)).length - missing * every.length }];
  });
  // A word most of them share is just how Kroger labels this food: "cheese" for Cheddar.
  const odd = OTHER_FOOD.filter((w) => !every.includes(w) && fits.filter((f) => f.has.has(w)).length * 2 < fits.length);
  const meat = guessCategory(name) === "meat";
  const clean = fits.filter((f) => !odd.some((w) => f.has.has(w)) && (meat || guessCategory(f.p.description) !== "meat"));
  return (clean.length ? clean : fits).sort((a, b) => b.score - a.score);
}

function choose<T extends Candidate>(list: T[], by: HowIShop["by"]): T {
  const cheapest = (l: T[]) => l.reduce((a, b) => ((b.price ?? Infinity) < (a.price ?? Infinity) ? b : a));
  if (by === "match") return list[0];
  if (by === "price") return cheapest(list);
  // Ounces can't be compared with pieces, so the unit most of them use decides.
  const sized = list.flatMap((p) => {
    const u = perUnit(p.price, p.size);
    return u ? [{ p, u }] : [];
  });
  if (!sized.length) return cheapest(list);
  const count = (unit: string) => sized.filter((s) => s.u.unit === unit).length;
  const unit = sized.reduce((a, b) => (count(b.u.unit) > count(a.u.unit) ? b : a)).u.unit;
  return sized.filter((s) => s.u.unit === unit).reduce((a, b) => (b.u.each < a.u.each ? b : a)).p;
}

/** How much more `b` costs than `a`, for as much as `a` holds where both packs show it. */
export function costsMore(a: Candidate, b: Candidate): number | null {
  if (a.price === null || b.price === null) return null;
  const ua = perUnit(a.price, a.size);
  const ub = perUnit(b.price, b.size);
  return ua && ub && ua.unit === ub.unit ? (ub.each - ua.each) * ua.amount : b.price - a.price;
}

/** Whether an organic one is worth a search of its own: not for paper towels, or when the list says it. */
export const wantsOrganic = (name: string, shop: HowIShop, found: Candidate[]) =>
  shop.organic !== "any" && !isOrganic({ description: name }) && guessCategory(name) !== "essentials" && !same(name, found).some((f) => isOrganic(f.p));

export function pickForMe<T extends Candidate>(name: string, found: T[], shop: HowIShop): T | null {
  const ranked = same(name, found);
  if (!ranked.length) return null;
  const closest = ranked.filter((f) => f.score === ranked[0].score).map((f) => f.p);
  const pick = choose(closest, shop.by);
  if (shop.organic === "any" || isOrganic(pick)) return pick;
  const near = closest.filter(isOrganic);
  let organic = near.length ? near : ranked.map((f) => f.p).filter(isOrganic);
  if (shop.organic === "close")
    organic = organic.filter((o) => {
      const more = costsMore(pick, o);
      return more !== null && more <= shop.extra + 0.005;
    });
  return organic.length ? choose(organic, shop.by) : pick;
}
