"use client";

import { useMemo, useState } from "react";
import { ArrowDownUp, Check, Clock, Leaf, Search, Star, Tag, X } from "lucide-react";
import { useKitchen } from "@/lib/KitchenProvider";
import type { Recipe } from "@/lib/recipes";
import { NO_FILTER, type RecipeFilter, SORTS, STARS, type StarFilter, TIMES, allTags, commonIngredients, hasStars, isFiltering } from "@/lib/recipeFilter";
import { plainTags } from "@/lib/staple";
import { tokens } from "@/lib/normalize";
import Sheet from "./Sheet";

// Kept while the app is open, so opening a recipe and coming back keeps the search.
const kept = new Map<string, RecipeFilter>();

export function useRecipeFilter(key: string): [RecipeFilter, (f: RecipeFilter) => void] {
  const [f, setF] = useState<RecipeFilter>(() => {
    let sort = NO_FILTER.sort;
    try {
      sort = SORTS.find((s) => s.value === localStorage.getItem("splooshly:recipe-sort"))?.value ?? sort;
    } catch {
      /* private mode etc. */
    }
    return kept.get(key) ?? { ...NO_FILTER, sort };
  });
  return [
    f,
    (next) => {
      kept.set(key, next);
      setF(next);
      try {
        localStorage.setItem("splooshly:recipe-sort", next.sort);
      } catch {
        /* ignore */
      }
    },
  ];
}

/** Search box plus Sort, Ingredients, Tags and Time. */
export default function RecipeFilters({ filter: f, onChange, recipes, sorting = true }: { filter: RecipeFilter; onChange: (f: RecipeFilter) => void; recipes: Recipe[]; sorting?: boolean }) {
  const k = useKitchen();
  const [open, setOpen] = useState<"sort" | "stars" | "ingredients" | "tags" | "time" | null>(null);
  const tags = useMemo(() => plainTags(allTags(recipes)), [recipes]);
  const starred = STARS.find((s) => s.value === f.stars);
  const picked = plainTags(f.tags);
  const untimed = recipes.filter((r) => !r.total_minutes).length;
  const chip = (on: boolean) => `flex h-11 flex-none items-center gap-1.5 rounded-full px-4 text-sm font-bold ${on ? "bg-ink text-white" : "bg-surface text-ink shadow-soft"}`;
  const several = (list: string[], none: string) => (list.length === 0 ? none : list.length === 1 ? list[0] : `${list[0]} +${list.length - 1}`);
  const row = (on: boolean) => `flex min-h-[52px] w-full items-center justify-between rounded-2xl px-4 text-left text-base font-bold ${on ? "bg-primary-tint text-primary-tint-ink" : ""}`;

  return (
    <div className="flex flex-col gap-2.5">
      <label className="card flex h-[52px] items-center gap-2.5 !rounded-[18px] px-4 text-muted">
        <Search size={20} strokeWidth={1.9} aria-hidden />
        <input type="search" value={f.q} onChange={(e) => onChange({ ...f, q: e.target.value })} placeholder="Search recipes or ingredients…" aria-label="Search recipes" autoComplete="off" className="min-w-0 flex-1 border-0 bg-transparent text-base text-ink outline-none placeholder:text-muted" />
        {f.q && (
          <button type="button" aria-label="Clear search" onClick={() => onChange({ ...f, q: "" })} className="flex h-10 w-10 items-center justify-center rounded-xl bg-chip">
            <X size={18} aria-hidden />
          </button>
        )}
      </label>
      <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
        {sorting && (
          <button type="button" aria-haspopup="dialog" onClick={() => setOpen("sort")} className={chip(false)}>
            <ArrowDownUp size={15} aria-hidden />
            {SORTS.find((s) => s.value === f.sort)!.short}
          </button>
        )}
        {k.extras.planReady && (
          <button type="button" aria-haspopup="dialog" onClick={() => setOpen("stars")} className={f.stars === "staple" ? "flex h-11 flex-none items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-bold text-accent" : chip(!!starred)}>
            <Star size={15} className={starred ? "fill-current" : ""} aria-hidden />
            {starred?.short ?? "Stars"}
          </button>
        )}
        <button type="button" aria-haspopup="dialog" onClick={() => setOpen("ingredients")} className={chip(f.ingredients.length > 0)}>
          <Leaf size={15} aria-hidden />
          {several(f.ingredients, "Ingredients")}
        </button>
        {k.extras.planReady && (
          <button type="button" aria-haspopup="dialog" onClick={() => setOpen("tags")} className={chip(picked.length > 0)}>
            <Tag size={15} aria-hidden />
            {several(picked, "Tags")}
          </button>
        )}
        <button type="button" aria-haspopup="dialog" onClick={() => setOpen("time")} className={chip(f.maxMinutes !== null)}>
          <Clock size={15} aria-hidden />
          {f.maxMinutes === null ? "Time" : `${f.maxMinutes} min or less`}
        </button>
        {isFiltering(f) && (
          <button type="button" onClick={() => onChange({ ...NO_FILTER, sort: f.sort })} className="flex h-11 flex-none items-center px-2 text-sm font-bold text-primary">
            Clear all
          </button>
        )}
      </div>

      {open === "sort" && (
        <Sheet title="Sort recipes" onClose={() => setOpen(null)}>
          <div role="radiogroup" aria-label="Sort recipes" className="flex flex-col gap-1">
            {SORTS.filter((s) => s.value !== "rating" || k.extras.planReady).map((s) => (
              <button key={s.value} type="button" role="radio" aria-checked={f.sort === s.value} onClick={() => (onChange({ ...f, sort: s.value }), setOpen(null))} className={row(f.sort === s.value)}>
                {s.label}
                {f.sort === s.value && <Check size={20} strokeWidth={2.6} aria-hidden />}
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {open === "stars" && (
        <Sheet title="Stars" onClose={() => setOpen(null)}>
          <div role="radiogroup" aria-label="Stars" className="flex flex-col gap-1">
            {[{ value: null as StarFilter | null, label: "Any rating" }, ...STARS].map((s) => {
              const n = s.value === null ? recipes.length : recipes.filter((r) => hasStars(r, s.value!)).length;
              const on = f.stars === s.value;
              return (
                <button key={String(s.value)} type="button" role="radio" aria-checked={on} aria-label={`${s.label}, ${n} recipe${n === 1 ? "" : "s"}`} disabled={n === 0 && !on} onClick={() => (onChange({ ...f, stars: s.value }), setOpen(null))} className={`${row(on)} disabled:opacity-40`}>
                  {s.label}
                  <span className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-muted">{n}</span>
                    {on && <Check size={20} strokeWidth={2.6} aria-hidden />}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="m-0 mt-3 text-[13px] text-muted">You can also type “5 stars” or “house staple” in the search box.</p>
        </Sheet>
      )}
      {open === "time" && (
        <Sheet title="Time to cook" onClose={() => setOpen(null)}>
          <div role="radiogroup" aria-label="Time to cook" className="flex flex-col gap-1">
            {[null, ...TIMES].map((t) => (
              <button key={String(t)} type="button" role="radio" aria-checked={f.maxMinutes === t} onClick={() => (onChange({ ...f, maxMinutes: t }), setOpen(null))} className={row(f.maxMinutes === t)}>
                {t === null ? "Any time" : `${t} minutes or less`}
                {f.maxMinutes === t && <Check size={20} strokeWidth={2.6} aria-hidden />}
              </button>
            ))}
          </div>
          {untimed > 0 && (
            <p className="m-0 mt-3 text-[13px] text-muted">
              {untimed} recipe{untimed === 1 ? " has" : "s have"} no time saved, so {untimed === 1 ? "it" : "they"} won’t show in a timed search.
            </p>
          )}
        </Sheet>
      )}
      {open === "ingredients" && <IngredientSheet recipes={recipes} staples={k.view.staples} selected={f.ingredients} onChange={(ingredients) => onChange({ ...f, ingredients })} onClose={() => setOpen(null)} />}
      {open === "tags" && (
        <Sheet
          title="Tags"
          onClose={() => setOpen(null)}
          footer={
            <button type="button" onClick={() => setOpen(null)} className="btn-primary h-[52px] w-full text-base">
              Show recipes
            </button>
          }
        >
          {tags.length === 0 ? (
            <p className="m-0 text-[15px] leading-relaxed text-muted">No tags yet. Add them on a recipe with Edit, like Dinner, Soup or Kid friendly. Recipes you import from a link often come with some.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {tags.map((t) => {
                const on = f.tags.includes(t);
                return (
                  <button key={t} type="button" aria-pressed={on} onClick={() => onChange({ ...f, tags: on ? picked.filter((x) => x !== t) : [...picked, t] })} className={chip(on)}>
                    {on && <Check size={15} strokeWidth={3} aria-hidden />}
                    {t}
                  </button>
                );
              })}
            </div>
          )}
        </Sheet>
      )}
    </div>
  );
}

function IngredientSheet({ recipes, staples, selected, onChange, onClose }: { recipes: Recipe[]; staples: string[]; selected: string[]; onChange: (list: string[]) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  const common = useMemo(() => commonIngredients(recipes, staples), [recipes, staples]);
  const typed = tokens(text);
  const offered = common.filter((c) => !selected.includes(c) && typed.every((w) => tokens(c).some((x) => x.startsWith(w)))).slice(0, 24);
  const add = (name: string) => {
    const t = name.trim();
    if (t && !selected.some((s) => s.toLowerCase() === t.toLowerCase())) onChange([...selected, t]);
    setText("");
  };
  return (
    <Sheet
      title="With these ingredients"
      onClose={onClose}
      footer={
        <button type="button" onClick={() => (add(text), onClose())} className="btn-primary h-[52px] w-full text-base">
          Show recipes
        </button>
      }
    >
      <div className="flex flex-col gap-3">
        {selected.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {selected.map((s) => (
              <button key={s} type="button" aria-label={`Remove ${s}`} onClick={() => onChange(selected.filter((x) => x !== s))} className="flex h-11 items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-bold text-white">
                {s}
                <X size={15} strokeWidth={2.6} aria-hidden />
              </button>
            ))}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            add(text);
          }}
        >
          <input className="fld" aria-label="Find an ingredient" placeholder="Chicken, broccoli…" enterKeyHint="done" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} />
        </form>
        <div className="flex flex-wrap gap-2">
          {offered.map((c) => (
            <button key={c} type="button" onClick={() => add(c)} className="flex h-11 items-center rounded-full bg-surface px-4 text-sm font-bold shadow-soft">
              {c}
            </button>
          ))}
        </div>
        <p className="m-0 text-[13px] text-muted">Shows recipes that use all of them.</p>
      </div>
    </Sheet>
  );
}
