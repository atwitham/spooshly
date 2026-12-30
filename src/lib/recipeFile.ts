/** Reads a file of recipes brought over from another app. Pure: takes the file's text, returns data. */
import { type Ingredient, parseIngredientLine } from "./ingredients";
import { sameTitle, savedFrom } from "./links";
import type { Cookbook, Recipe } from "./recipes";

export interface FileRecipe {
  title: string;
  /** Cookbook names, matched to the ones already in Splooshly. */
  cookbooks: string[];
  source_url: string | null;
  servings: string | null;
  total_minutes: number | null;
  ingredients: Ingredient[];
  steps: string[];
  notes: string | null;
  tags: string[];
  /** The picture itself, as a data: address. */
  photo: string | null;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const texts = (v: unknown) => (Array.isArray(v) ? v.map(text).filter(Boolean) : []);
const link = (v: unknown) => {
  try {
    const u = new URL(text(v));
    return /^https?:$/.test(u.protocol) ? u.toString() : null;
  } catch {
    return null;
  }
};

/** Ingredients are lines, or sections: { "group": "Sauce", "lines": [...] }. */
function ingredientsFrom(v: unknown): Ingredient[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x) => (isObj(x) ? texts(x.lines).flatMap((l) => parseIngredientLine(l, text(x.group) || null)) : parseIngredientLine(text(x))));
}

export function readRecipeFile(content: string): FileRecipe[] {
  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch {
    throw new Error("That file couldn’t be read.");
  }
  const list = isObj(data) ? data.recipes : data;
  if (!Array.isArray(list)) throw new Error("There are no recipes in that file.");
  const out = list.filter(isObj).flatMap((r): FileRecipe[] => {
    const title = text(r.title);
    if (!title) return [];
    const minutes = Number(r.total_minutes);
    const photo = text(r.photo);
    return [
      {
        title,
        cookbooks: texts(r.cookbooks),
        source_url: link(r.source_url),
        servings: text(r.servings) || null,
        total_minutes: minutes > 0 ? Math.round(minutes) : null,
        ingredients: ingredientsFrom(r.ingredients),
        steps: texts(r.steps),
        notes: text(r.notes) || null,
        tags: texts(r.tags),
        photo: /^data:image\/(jpeg|png|webp);base64,/.test(photo) ? photo : null,
      },
    ];
  });
  if (!out.length) throw new Error("There are no recipes in that file.");
  return out;
}

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** True when Splooshly already has this recipe: the same name, or the same original link. */
export const alreadyHave = (r: Pick<FileRecipe, "title" | "source_url">, saved: Pick<Recipe, "title" | "source_url">[]) => saved.some((s) => sameTitle(s.title, r.title)) || !!savedFrom(r.source_url, saved);

export const booksFor = (r: Pick<FileRecipe, "cookbooks">, books: Pick<Cookbook, "id" | "name">[]) =>
  books.filter((b) => r.cookbooks.some((n) => key(n) === key(b.name))).map((b) => b.id);
