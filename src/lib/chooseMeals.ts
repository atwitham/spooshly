/**
 * "Choose for me": picks meals for the plan by the mood someone is in.
 * Everything it says about a pick comes from the recipe, the kitchen or their
 * own ratings; nothing is sent anywhere. Pure, with a seed so it can be tested.
 */
import { allIngredients } from "./ingredients";
import { timersIn } from "./cook";
import { addDaysISO, todayISO } from "./dates";
import { coreTokens } from "./match";
import { tokens } from "./normalize";
import { type Basket, aboutDollars, basketCost } from "./prices";
import { type Cookbook, type CookbookEntry, type KitchenView, type PlannedMeal, type Recipe, type RecipeMatch, checkRecipe, fmtMinutes } from "./recipes";
import { isStaple } from "./staple";

export type Mood = "cheap" | "easy" | "favorites" | "new" | "mix";
type SlotMood = Exclude<Mood, "mix">;
export const MOODS: { value: Mood; label: string; about: string }[] = [
  { value: "cheap", label: "Cheap", about: "Uses what you have, with the least to buy" },
  { value: "easy", label: "Fast and easy", about: "Quick ones, few steps or the slow cooker" },
  { value: "favorites", label: "Favorites", about: "House Staples and your best rated" },
  { value: "new", label: "Something new", about: "Ones you haven’t cooked or rated yet" },
  { value: "mix", label: "A mix", about: "Some of each" },
];
export const MOOD_TAG: Record<SlotMood, string> = { cheap: "Cheap", easy: "Easy", favorites: "Favorite", new: "New" };
/** What a mix goes through, meal by meal. */
const MIX: SlotMood[] = ["favorites", "cheap", "easy", "new"];

export interface Option {
  recipe: Recipe;
  match: RecipeMatch;
  cost: Basket;
  /** Rough minutes of work, higher when nobody can tell. */
  effort: number;
  slow: boolean;
  /** 0 to 1. Null when nothing says they like it. */
  liked: number | null;
  /** Neither cooked here nor rated. */
  untried: boolean;
  /** Added on its own lately, not in one big import. */
  fresh: boolean;
  cooked: number;
  dish: string;
  protein: string;
  words: Set<string>;
  foods: Set<string>;
}

export interface MealPick {
  option: Option;
  mood: SlotMood;
  why: string;
}

// ---------------------------------------------------------------------------
// What a recipe is
// ---------------------------------------------------------------------------
const NOT_A_MEAL = /\b(sides?|side dish(es)?|sauces?|dips?|dressings?|condiments?|spreads?|desserts?|sweets?|treats?|baking|snacks?|appetizers?|starters?|drinks?|cocktails?|smoothies?|breads?|breakfasts?|brekky|brekkie|brunch|marinades?|seasonings?)\b/i;
const A_MEAL = /\b(dinners?|mains?|entr[eé]es?|suppers?|lunch(es)?|weeknights?|meals?)\b/i;
const TITLE_NOT = /\b(crema|sauce|dip|dressing|vinaigrette|marinade|seasoning|salsa|guacamole|jam|stuffing|deviled eggs?|(?<!pizza )bread|biscuits?|cornbread|pancakes?|waffles?|muffins?|scones?|smoothie|cookies?|brownies?|cake|cheesecake|pie(?! casserole)|cupcakes?|fudge|ice cream|granola|oatmeal|latte|margarita|lemonade|potato salad|coleslaw|side)\b\s*$/i;

/** Side dishes, sauces, breakfast and baking don't make a dinner. A cookbook or tag that says so counts most. */
export function isMeal(r: Recipe, books: string[]): boolean {
  const said = [...books, ...(r.tags ?? [])];
  if (said.some((s) => A_MEAL.test(s))) return true;
  if (said.some((s) => NOT_A_MEAL.test(s))) return false;
  return !TITLE_NOT.test(r.title.replace(/\s*(?:recipe|\(.*\)|[^\p{L}\p{N}\s)]+)\s*$/iu, "").trim());
}

const DISHES: [string, RegExp][] = [
  ["taco", /taco|burrito|quesadilla|enchilada|fajita|chalupa|wrap|roll ups?/i],
  ["burger", /burger|sandwich|slider|panini|sub\b/i],
  ["soup", /soup|chili|stew|chowder|curry|masala/i],
  ["pasta", /pasta|spaghetti|rotini|alfredo|gnocchi|tortellini|ravioli|lasagna|orzo|carbonara|mac n|macaroni|noodle|see ew|ramen/i],
  ["pizza", /pizza|braid/i],
  ["bowl", /bowl|rice/i],
];
const PROTEINS = ["shrimp", "tilapia", "salmon", "fish", "pork", "rib", "sausage", "turkey", "beef", "chicken", "bacon", "tofu"];
const FILLER = new Set("easy best recipe one pan pot high protein low calorie healthy homemade classic the and with a of crispy creamy cheesy crockpot slow cooker viral my in under minute".split(" "));

/** In nearly everything, so they say nothing about how alike two dishes are. */
const EVERYWHERE = new Set("salt pepper garlic onion oil olive butter powder paprika water sugar seasoning chicken".split(" "));

const minutesIn = (r: Recipe) => r.steps.flatMap((s) => timersIn(s).map((t) => t.seconds / 60));

/** A missing time never counts as fast: steps, ingredients and timers stand in for it. */
export function effortOf(r: Recipe): { effort: number; slow: boolean } {
  const text = `${r.title} ${r.steps.join(" ")}`;
  const timers = minutesIn(r);
  const slow = /crock ?-?pot|slow ?-?cook/i.test(text);
  const work = 5 + allIngredients(r.ingredients).length * 1.2 + r.steps.length * 2;
  // The slow cooker does the waiting.
  if (slow) return { effort: Math.min(work, 60), slow };
  if (r.total_minutes) return { effort: r.total_minutes, slow };
  if (!r.steps.length) return { effort: 70 + allIngredients(r.ingredients).length, slow };
  return { effort: Math.max(work, timers.reduce((a, b) => a + b, 0)) + 8, slow };
}

// ---------------------------------------------------------------------------
// Getting ready: one look at every recipe
// ---------------------------------------------------------------------------
const DAY = 86_400_000;
const BATCH = 10;

/** Recipes brought in together, like a whole box from another app, aren't "recently added". */
export function addedInBulk(recipes: Pick<Recipe, "id" | "created_at">[]): Set<string> {
  const sorted = [...recipes].sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
  const out = new Set<string>();
  let run: string[] = [];
  let last = 0;
  const close = () => run.length >= BATCH && run.forEach((id) => out.add(id));
  for (const r of sorted) {
    const t = Date.parse(r.created_at);
    if (run.length && t - last > 30 * 60_000) {
      close();
      run = [];
    }
    run.push(r.id);
    last = t;
  }
  close();
  return out;
}

const LATELY_DAYS = 10;

export function mealOptions(recipes: Recipe[], entries: CookbookEntry[], books: Pick<Cookbook, "id" | "name">[], v: KitchenView, meals: PlannedMeal[], now = new Date()): { options: Option[]; lately: Set<string> } {
  const bookName = new Map(books.map((b) => [b.id, b.name]));
  const bulk = addedInBulk(recipes);
  const today = todayISO(now);
  const lately = new Set(meals.filter((m) => (m.cooked_at ? now.getTime() - Date.parse(m.cooked_at) < LATELY_DAYS * DAY : m.planned_for >= today)).map((m) => m.recipe_id));
  const options = recipes
    // Nothing can be said about a recipe with no ingredients, and nobody wants one they rated 1 or 2.
    .filter((r) => r.ingredients.length > 0 && !(r.rating && r.rating <= 2))
    .filter((r) => isMeal(r, entries.filter((e) => e.recipe_id === r.id).map((e) => bookName.get(e.cookbook_id) ?? "")))
    .map((r): Option => {
      const match = checkRecipe(r, v);
      const cooked = meals.filter((m) => m.recipe_id === r.id && m.cooked_at).length;
      const stars = isStaple(r) ? 1 : r.rating === 5 ? 0.9 : r.rating === 4 ? 0.75 : r.rating === 3 ? 0.35 : null;
      const other = (r.pinned ? 0.7 : 0) || (cooked > 1 ? 0.6 : cooked ? 0.45 : 0);
      const text = `${r.title} ${allIngredients(r.ingredients).map((i) => i.name).join(" ")}`.toLowerCase().replace(/(?:fish|oyster) sauce/g, "");
      return {
        recipe: r,
        match,
        cost: basketCost(match.need),
        ...effortOf(r),
        liked: stars !== null ? Math.min(1, Math.max(stars, stars > 0.5 ? other : 0) + (cooked ? 0.05 : 0)) : other || null,
        untried: !cooked && !r.rating && !isStaple(r),
        fresh: !bulk.has(r.id) && now.getTime() - Date.parse(r.created_at) < 21 * DAY,
        cooked,
        dish: DISHES.find(([, re]) => re.test(r.title))?.[0] ?? "other",
        protein: PROTEINS.find((p) => r.title.toLowerCase().includes(p)) ?? PROTEINS.find((p) => text.includes(p)) ?? "none",
        words: new Set(tokens(r.title).filter((w) => !FILLER.has(w))),
        foods: new Set(allIngredients(r.ingredients).flatMap((i) => coreTokens(i.name)).filter((w) => !EVERYWHERE.has(w))),
      };
    });
  return { options, lately };
}

// ---------------------------------------------------------------------------
// Choosing
// ---------------------------------------------------------------------------
const overlap = (a: Set<string>, b: Set<string>) => {
  const both = Array.from(a).filter((x) => b.has(x)).length;
  return both / Math.max(1, a.size + b.size - both);
};
/** The same dish under two names, like two one-pan garlic parmesan chickens. */
const twin = (a: Option, b: Option) => a.recipe.id === b.recipe.id || overlap(a.words, b.words) >= 0.5;

/** Small, repeatable random numbers. */
function random(seed: number) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How much chance goes in: enough that the same few don't come up every time. */
const CHANCE: Record<SlotMood, number> = { cheap: 0.2, easy: 0.3, favorites: 0.2, new: 0.6 };

export interface ChooseInput {
  options: Option[];
  /** Cooked in the last days or already planned. Used only when there's nothing else. */
  lately: Set<string>;
  count: number;
  mood: Mood;
  /** Meals that stay where they are, by place. */
  keep?: (MealPick | null)[];
  /** Turned down already. */
  skip?: Set<string>;
  seed: number;
}

const likedOnes = (options: Option[]) => options.filter((o) => (o.liked ?? 0) >= 0.45);
/** The liked recipe this is closest to: the kind of dish first, then what's in it. */
const nearest = (o: Option, liked: Option[]) =>
  liked.filter((l) => l !== o).reduce<{ to: Option; by: number } | null>((best, to) => {
    const by = (o.dish === to.dish && o.dish !== "other" ? 0.35 : 0) + (o.protein === to.protein ? 0.2 : 0) + overlap(o.foods, to.foods) / 2;
    return !best || by > best.by ? { to, by } : best;
  }, null);

export const costOf = (picks: MealPick[]) => basketCost(picks.flatMap((p) => p.option.match.need));

export function chooseMeals({ options, lately, count, mood, keep = [], skip = new Set(), seed }: ChooseInput): MealPick[] {
  const rnd = random(seed);
  const chance = new Map(options.map((o) => [o, rnd()]));
  const liked = likedOnes(options);
  const out: (MealPick | null)[] = Array.from({ length: count }, (_, i) => keep[i] ?? null);
  // With nothing liked yet, a mix has no favorites to give a place to.
  const turns = MIX.filter((m) => m !== "favorites" || liked.length > 0);

  for (let i = 0; i < count; i++) {
    if (out[i]) continue;
    const have = out.filter((p): p is MealPick => !!p).map((p) => p.option);
    const slot: SlotMood = mood === "mix" ? turns[i % turns.length] : mood;
    const free = (strict: boolean) => options.filter((o) => !skip.has(o.recipe.id) && !(strict && lately.has(o.recipe.id)) && !have.some((h) => (strict ? twin(h, o) : h.recipe.id === o.recipe.id)));
    const pool = free(true).length ? free(true) : free(false);
    if (!pool.length) continue;
    const before = have.length ? basketCost(have.flatMap((h) => h.match.need)).dollars : 0;

    const score = (o: Option) => {
      const all = Math.max(1, o.match.items.length);
      const stocked = 1 - Math.min(1, o.match.need.length / all);
      let s = 0.12 * stocked + (o.match.useSoon.length ? 0.08 : 0) + CHANCE[slot] * chance.get(o)!;
      if (slot === "cheap") {
        // What this adds to the trip, so meals that share food come out ahead.
        const adds = basketCost([...have.flatMap((h) => h.match.need), ...o.match.need]).dollars - before;
        s += 1.3 * (1 - Math.min(adds, 30) / 30) - 0.05 * o.cost.unpriced.length;
      } else if (slot === "easy") s += 1.2 * (1 - Math.min(o.effort, 90) / 90);
      else if (slot === "favorites") s += o.liked !== null ? 0.5 + o.liked : 0.8 * (nearest(o, liked)?.by ?? 0);
      else s += (o.untried ? 0.6 : 0) + (o.fresh ? 0.35 : 0);
      // Not five chicken tacos in a row.
      s -= 0.22 * have.filter((h) => h.dish === o.dish && o.dish !== "other").length;
      s -= 0.07 * have.filter((h) => h.protein === o.protein).length;
      return s;
    };
    const best = pool.map((o) => ({ o, s: score(o) })).reduce((a, b) => (b.s > a.s ? b : a)).o;
    out[i] = { option: best, mood: slot, why: "" };
  }
  const picks = out.filter((p): p is MealPick => !!p);
  return picks.map((p) => ({ ...p, why: why(p, picks, liked) }));
}

const short = (t: string) => {
  const s = t.replace(/[^\p{L}\p{N}\s&'’-]/gu, "").replace(/\s+/g, " ").trim();
  return s.length > 34 ? `${s.slice(0, 32).trim()}…` : s;
};

/** One plain reason, only from what's known. */
function why({ option: o, mood }: MealPick, all: MealPick[], liked: Option[]): string {
  const r = o.recipe;
  if (mood === "cheap") {
    if (!o.match.need.length) return "You have everything for it";
    const alone = basketCost(all.filter((p) => p.option !== o).flatMap((p) => p.option.match.need)).dollars;
    const adds = costOf(all).dollars - alone;
    if (o.cost.dollars - adds >= 3) return `Shares what you’d buy for the others, saving ${aboutDollars(o.cost.dollars - adds)}`;
    if (o.match.useSoon.length) return `Uses up your ${o.match.useSoon[0].name}`;
    const have = Array.from(new Map(o.match.items.filter((i) => i.status === "have").map((i) => [i.product!.id, i.product!])).values());
    // The chicken in the freezer says more than the paprika.
    const main = have.find((p) => p.category === "meat") ?? have.find((p) => p.category !== "seasoning" && p.category !== "oil");
    if (main) return `Uses your ${main.name}${have.length > 1 ? ` and ${have.length - 1} more you have` : ""}`;
    return have.length > 1 ? `You have ${have.length} of its ingredients` : `Only ${o.match.need.length} thing${o.match.need.length === 1 ? "" : "s"} to buy`;
  }
  if (mood === "easy") {
    if (o.slow) return "The slow cooker does most of the work";
    if (r.total_minutes) return `Ready in ${fmtMinutes(r.total_minutes)}`;
    if (!r.steps.length) return `${allIngredients(r.ingredients).length} ingredients, but no steps saved`;
    return `${allIngredients(r.ingredients).length} ingredients and ${r.steps.length} step${r.steps.length === 1 ? "" : "s"}, no time given`;
  }
  if (mood === "favorites") {
    if (isStaple(r)) return "A House Staple";
    if (r.rating && r.rating >= 3) return `You gave it ${r.rating} stars`;
    if (r.pinned) return "You pinned it";
    if (o.cooked) return o.cooked === 1 ? "You’ve cooked it before" : `You’ve cooked it ${o.cooked} times`;
    const n = nearest(o, liked);
    return n && n.by >= 0.6 ? `A lot like ${short(n.to.recipe.title)}` : "Not rated yet";
  }
  if (o.fresh) return "Added lately, and not cooked yet";
  return o.untried ? "Not cooked or rated yet" : "It’s been a while";
}

/** Said once above the picks when the mood has little to go on. */
export function moodNote(mood: Mood, picks: MealPick[]): string | null {
  if (mood !== "favorites") return null;
  const known = picks.filter((p) => p.option.liked !== null).length;
  if (known === picks.length) return null;
  return known === 0 ? "You haven’t rated any dinners yet, so these are close guesses. Rate a few and this gets better." : `${known === 1 ? "One is" : `${known} are`} from your ratings. The rest are a good guess, and get better as you rate more.`;
}

/** The next days with no dinner planned. After 7 in the evening it starts tomorrow. */
export function openDays(count: number, meals: PlannedMeal[], now = new Date()): string[] {
  const taken = new Set(meals.map((m) => m.planned_for));
  const out: string[] = [];
  for (let d = addDaysISO(todayISO(now), now.getHours() >= 19 ? 1 : 0), n = 0; out.length < count && n < 60; d = addDaysISO(d, 1), n++) if (!taken.has(d)) out.push(d);
  return out;
}
