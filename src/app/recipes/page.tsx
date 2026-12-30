"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { CalendarDays, Camera, ChevronRight, Link2, Plus, SlidersHorizontal, X } from "lucide-react";
import { useAuth } from "@/lib/AuthProvider";
import { useKitchen } from "@/lib/KitchenProvider";
import { createCookbook } from "@/lib/extras";
import { saveSettings } from "@/lib/db";
import { addDaysISO, todayISO } from "@/lib/dates";
import { mealsOn } from "@/lib/plan";
import { applyFilter, isFiltering, sortRecipes } from "@/lib/recipeFilter";
import { needsPhoto } from "@/lib/links";
import { bookCover, rankRecipes, type RecipeMatch } from "@/lib/recipes";
import { STAPLE_BOOK, stapleEntries } from "@/lib/staple";
import { Segmented, Spinner } from "@/components/ui";
import { BookTile, CookbookForm, RecipeRow } from "@/components/recipes";
import RecipeFilters, { useRecipeFilter } from "@/components/RecipeFilters";
import { dayName } from "@/components/PlanMeal";
import DatabaseStep from "@/components/DatabaseStep";
import Sheet from "@/components/Sheet";

type View = "make" | "all";
// Coming back from a recipe returns to the same tab.
let lastView: View = "make";

export default function RecipesPage() {
  const { householdId } = useAuth();
  const k = useKitchen();
  const [view, setView] = useState<View>(lastView);
  const [filter, setFilter] = useRecipeFilter("all");
  const [sheet, setSheet] = useState<"book" | "staples" | null>(null);
  const [busy, setBusy] = useState(false);
  const { recipes, cookbooks, entries, ready } = k.extras;

  const staples = useMemo(() => stapleEntries(recipes), [recipes]);
  const ranked = useMemo(() => rankRecipes(recipes, k.view), [recipes, k.view]);
  const checked = useMemo(() => {
    const m = new Map(ranked.map((r) => [r.recipe.id, r]));
    // Recipes with no ingredients still show here.
    return recipes.map((r): RecipeMatch => m.get(r.id) ?? { recipe: r, items: [], need: [], useSoon: [], ready: false, label: "No ingredients yet" });
  }, [recipes, ranked]);

  const hits = useMemo(() => applyFilter(ranked, filter), [ranked, filter]);
  const all = useMemo(() => sortRecipes(applyFilter(checked, filter), filter.sort), [checked, filter]);
  const pinned = hits.filter((r) => r.recipe.pinned);
  const rest = hits.filter((r) => !r.recipe.pinned);
  const readyNow = rest.filter((r) => r.ready);
  const almost = rest.filter((r) => !r.ready && r.need.length <= 3);
  const more = rest.filter((r) => !r.ready && r.need.length > 3);
  const nothing = <p className="text-center text-sm text-muted">{isFiltering(filter) ? "No recipes match. Try fewer filters." : "Your saved recipes have no ingredients yet."}</p>;

  const today = todayISO();
  const photoless = recipes.filter(needsPhoto).length;
  const next = mealsOn(Array.from({ length: 7 }, (_, i) => addDaysISO(today, i)), k.extras.meals, recipes).filter((x) => !x.meal.cooked_at);

  return (
    <div className="mx-auto max-w-[560px]">
      <header className="flex items-center justify-between px-5 pb-1.5 pt-[18px]">
        <h1 className="d m-0 text-[30px] font-extrabold">Recipes</h1>
        {ready && (
          <Link href="/recipes/new" className="btn-primary h-11 rounded-[14px] px-4 text-[15px]">
            <Plus size={18} strokeWidth={2.6} aria-hidden />
            Add recipe
          </Link>
        )}
      </header>

      <main className="flex flex-col gap-5 px-5 pt-3">
        {!k.ready ? (
          <Spinner />
        ) : !ready ? (
          <DatabaseStep what="The recipe box" />
        ) : recipes.length === 0 ? (
          <div className="flex flex-col gap-3 rounded-[26px] bg-primary-tint p-5">
            <h2 className="d m-0 text-xl font-extrabold">Save your first recipe</h2>
            <p className="m-0 text-[15px] leading-relaxed text-[#2E4A3B]">Paste a link and Splooshly keeps the ingredients, the steps and the original link. Then it shows what you can make with what’s in your kitchen.</p>
            <Link href="/recipes/new" className="btn-primary h-[52px] text-base">
              <Link2 size={20} aria-hidden />
              Paste a recipe link
            </Link>
          </div>
        ) : (
          <>
            <section aria-labelledby="books-h" className="flex flex-col gap-2.5">
              <h2 id="books-h" className="eyebrow">
                Cookbooks
              </h2>
              <div className="-mx-5 flex gap-2.5 overflow-x-auto px-5 pb-1">
                {staples.length > 0 && <BookTile book={STAPLE_BOOK} count={staples.length} cover={bookCover(STAPLE_BOOK.id, staples, recipes)} />}
                {cookbooks.map((b) => (
                  <BookTile key={b.id} book={b} count={entries.filter((e) => e.cookbook_id === b.id).length} cover={bookCover(b.id, entries, recipes)} />
                ))}
                <button type="button" onClick={() => setSheet("book")} className="flex min-h-[118px] w-[134px] flex-none flex-col items-start justify-between gap-2.5 rounded-[22px] border-2 border-dashed border-[#CBD5CC] p-3.5 text-left text-primary">
                  <Plus size={22} strokeWidth={2.4} aria-hidden />
                  <span className="d text-[15px] font-extrabold leading-tight">New cookbook</span>
                </button>
              </div>
            </section>

            <Link href="/recipes/plan" className="card flex min-h-[64px] items-center gap-3 px-4 py-2.5">
              <CalendarDays size={24} strokeWidth={1.9} className="flex-none text-primary" aria-hidden />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-base font-bold">Meal plan</span>
                <span className="truncate text-[13px] text-muted">{next.length ? `${dayName(next[0].meal.planned_for)}: ${next[0].recipe.title}${next.length > 1 ? ` · ${next.length - 1} more` : ""}` : "Nothing planned for the next 7 days"}</span>
              </span>
              <ChevronRight size={20} className="flex-none text-muted" aria-hidden />
            </Link>

            {photoless > 0 && (
              <Link href="/recipes/photos" className="card flex min-h-[64px] items-center gap-3 px-4 py-2.5">
                <Camera size={24} strokeWidth={1.9} className="flex-none text-primary" aria-hidden />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-base font-bold">
                    {photoless} recipe{photoless === 1 ? " needs" : "s need"} a photo
                  </span>
                  <span className="truncate text-[13px] text-muted">Get it from the link, or add your own</span>
                </span>
                <ChevronRight size={20} className="flex-none text-muted" aria-hidden />
              </Link>
            )}

            <RecipeFilters filter={filter} onChange={setFilter} recipes={recipes} sorting={view === "all"} />

            <Segmented<View>
              label="Show"
              value={view}
              onChange={(v) => {
                lastView = v;
                setView(v);
              }}
              options={[
                { value: "make", label: "What can I make?" },
                { value: "all", label: `All recipes · ${recipes.length}` },
              ]}
            />

            {view === "make" ? (
              <>
                <Group title="Pinned" list={pinned} />
                <Group title="Ready to make" list={readyNow} />
                <Group title="Almost there" list={almost} />
                <Group title="Needs a shop" list={more} />
                {hits.length === 0 && nothing}
                <button type="button" onClick={() => setSheet("staples")} className="btn-ghost h-12 gap-2 rounded-2xl text-[15px]">
                  <SlidersHorizontal size={18} aria-hidden />
                  Staples you always have · {k.view.staples.length}
                </button>
              </>
            ) : (
              <section className="flex flex-col gap-2.5">
                {all.map((m) => (
                  <RecipeRow key={m.recipe.id} match={m} />
                ))}
                {all.length === 0 && nothing}
              </section>
            )}
          </>
        )}
      </main>

      {sheet === "book" && (
        <Sheet title="New cookbook" onClose={() => setSheet(null)}>
          <CookbookForm
            busy={busy}
            cta="Create cookbook"
            onSave={async (name, color, icon) => {
              if (!householdId) return;
              setBusy(true);
              try {
                await createCookbook(householdId, name, color, icon);
                await k.reload();
                setSheet(null);
              } catch {
                k.toast("Couldn’t create that cookbook. Try again.");
              } finally {
                setBusy(false);
              }
            }}
          />
        </Sheet>
      )}
      {sheet === "staples" && <StaplesSheet onClose={() => setSheet(null)} />}
    </div>
  );

}

function Group({ title, list }: { title: string; list: RecipeMatch[] }) {
  if (list.length === 0) return null;
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="eyebrow">
        {title} · {list.length}
      </h2>
      {list.map((m) => (
        <RecipeRow key={m.recipe.id} match={m} />
      ))}
    </section>
  );
}

function StaplesSheet({ onClose }: { onClose: () => void }) {
  const { householdId } = useAuth();
  const k = useKitchen();
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState(k.view.staples);
  const [text, setText] = useState("");
  const add = () => {
    const t = text.trim().toLowerCase();
    if (t && !list.includes(t)) setList([...list, t]);
    setText("");
  };
  return (
    <Sheet
      title="Staples"
      onClose={onClose}
      footer={
        <button
          type="button"
          disabled={busy}
          className="btn-primary h-[52px] w-full text-base"
          onClick={async () => {
            if (!householdId) return;
            const t = text.trim().toLowerCase();
            setBusy(true);
            try {
              await saveSettings({ ...k.settings, household_id: householdId, staples: t && !list.includes(t) ? [...list, t] : list });
              await k.reload();
              onClose();
            } catch {
              k.toast("Couldn’t save. Try again.");
            } finally {
              setBusy(false);
            }
          }}
        >
          Save staples
        </button>
      }
    >
      <p className="m-0 mb-3 text-sm leading-relaxed text-muted">Recipes never count these as missing, even when they aren’t logged in your kitchen.</p>
      <div className="mb-3 flex flex-wrap gap-2">
        {list.map((s) => (
          <button key={s} type="button" aria-label={`Remove ${s}`} onClick={() => setList(list.filter((x) => x !== s))} className="flex h-11 items-center gap-1.5 rounded-full bg-surface px-4 text-[15px] font-bold shadow-soft">
            {s}
            <X size={16} className="text-muted" aria-hidden />
          </button>
        ))}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input className="fld" aria-label="Add a staple" placeholder="Olive oil" value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="btn-ghost h-[54px] flex-none rounded-2xl px-5 font-bold">
          Add
        </button>
      </form>
    </Sheet>
  );
}
