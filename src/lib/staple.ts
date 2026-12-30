/**
 * The sixth star: a recipe good enough to be a regular in this house.
 * It's kept as a recipe tag, so it needs nothing new in the database.
 * Change the name here and it changes everywhere. Once recipes carry it,
 * their saved tag has to be renamed too.
 */
import type { Recipe } from "./recipes";

export const HOUSE_STAPLE = "House Staple";

const is = (tag: string) => tag.toLowerCase() === HOUSE_STAPLE.toLowerCase();
export const isStaple = (r: Pick<Recipe, "tags">) => (r.tags ?? []).some(is);
/** Tags without the sixth star, for the places that list tags. */
export const plainTags = (tags: string[] | undefined) => (tags ?? []).filter((t) => !is(t));

export type Stars = Pick<Recipe, "rating" | "tags">;
/** What a tap on star 1 to 6 changes. A tap on the top star that's lit takes that star off again. */
export function rate(r: Stars, n: number): Stars {
  const staple = isStaple(r);
  const tags = plainTags(r.tags);
  if (n === 6) return { rating: 5, tags: staple ? tags : [...tags, HOUSE_STAPLE] };
  return { rating: !staple && r.rating === n ? null : n, tags };
}
