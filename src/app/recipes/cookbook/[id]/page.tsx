"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Check, Pencil, Plus } from "lucide-react";
import { useKitchen } from "@/lib/KitchenProvider";
import { deleteCookbook, setCookbookRecipes, updateCookbook } from "@/lib/extras";
import { checkRecipe } from "@/lib/recipes";
import { applyFilter, isFiltering, sortRecipes } from "@/lib/recipeFilter";
import RecipeFilters, { useRecipeFilter } from "@/components/RecipeFilters";
import { STAPLE_BOOK, stapleEntries } from "@/lib/staple";
import { BackButton, Spinner } from "@/components/ui";
import { CookbookForm, RecipePhoto, RecipeRow, bookColor } from "@/components/recipes";
import { BookIcon } from "@/components/bookIcons";
import Sheet from "@/components/Sheet";

export default function CookbookPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const k = useKitchen();
  const [sheet, setSheet] = useState<"edit" | "pick" | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [filter, setFilter] = useRecipeFilter(`book:${id}`);
  // This one fills itself, so there's nothing to edit or choose.
  const auto = id === STAPLE_BOOK.id;
  const book = auto ? STAPLE_BOOK : k.extras.cookbooks.find((b) => b.id === id);
  const inside = useMemo(
    () => (auto ? stapleEntries(k.extras.recipes) : k.extras.entries.filter((e) => e.cookbook_id === id)).map((e) => e.recipe_id),
    [auto, k.extras.recipes, k.extras.entries, id]
  );
  const list = useMemo(() => k.extras.recipes.filter((r) => inside.includes(r.id)).map((r) => checkRecipe(r, k.view)), [k.extras.recipes, inside, k.view]);
  const shown = useMemo(() => sortRecipes(applyFilter(list, filter), filter.sort), [list, filter]);
  const recipesInside = useMemo(() => list.map((m) => m.recipe), [list]);

  if (!k.ready || (busy && !book)) return <Spinner />;
  if (!book) return <p className="p-6 text-center text-muted">That cookbook isn’t here any more.</p>;
  const c = bookColor(book.color);

  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    try {
      await f();
    } catch {
      k.toast("That didn’t save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[560px]">
      <header className="flex flex-col gap-4 rounded-b-[28px] px-5 pb-5 pt-4" style={{ background: c.tint, color: c.ink }}>
        <div className="flex items-center justify-between">
          <BackButton href="/recipes" label="Back to recipes" />
          {!auto && (
            <button type="button" aria-label="Edit cookbook" onClick={() => (setConfirm(false), setSheet("edit"))} className="card flex h-11 w-11 items-center justify-center !rounded-[14px] text-ink">
              <Pencil size={19} aria-hidden />
            </button>
          )}
        </div>
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="d m-0 text-[28px] font-extrabold leading-tight">{book.name}</h1>
            <p className="m-0 mt-1 text-sm font-semibold">
              {list.length} recipe{list.length === 1 ? "" : "s"}
            </p>
          </div>
          <BookIcon icon={book.icon} size={52} strokeWidth={1.6} />
        </div>
      </header>
      <main className="flex flex-col gap-2.5 px-5 pt-4">
        {list.length > 0 && <RecipeFilters filter={filter} onChange={setFilter} recipes={recipesInside} />}
        {shown.map((m) => (
          <RecipeRow key={m.recipe.id} match={m} />
        ))}
        {list.length === 0 && <p className="my-4 text-center text-[15px] text-muted">Nothing in {book.name} yet.</p>}
        {auto && <p className="mx-1 my-1 text-center text-[13px] leading-snug text-muted">This book fills itself. Give a recipe the sixth star and it’s in here; take the star off and it leaves.</p>}
        {list.length > 0 && shown.length === 0 && isFiltering(filter) && <p className="my-4 text-center text-sm text-muted">No recipes match. Try fewer filters.</p>}
        {!auto && (
          <div className="mt-1 grid grid-cols-2 gap-2.5">
            <button type="button" disabled={k.extras.recipes.length === 0} onClick={() => (setPicked(inside), setSheet("pick"))} className="btn-ghost h-[52px] gap-2 rounded-2xl text-[15px] font-bold disabled:opacity-50">
              <Check size={18} aria-hidden />
              Choose recipes
            </button>
            <Link href={`/recipes/new?cookbook=${id}`} className="btn-primary h-[52px] text-[15px]">
              <Plus size={18} strokeWidth={2.6} aria-hidden />
              Add a new one
            </Link>
          </div>
        )}
      </main>

      {sheet === "edit" && (
        <Sheet title="Edit cookbook" onClose={() => setSheet(null)}>
          <CookbookForm
            initial={book}
            busy={busy}
            cta="Save changes"
            onSave={(name, color, icon) =>
              run(async () => {
                await updateCookbook(id, name, color, icon);
                await k.reload();
                setSheet(null);
              })
            }
          />
          {confirm ? (
            <div className="mt-4 flex flex-col gap-2.5">
              <p className="m-0 text-[15px] font-bold">Delete “{book.name}”? Its recipes stay in Splooshly.</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setConfirm(false)} className="h-12 rounded-[14px] bg-surface font-bold">
                  Keep
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className="h-12 rounded-[14px] bg-danger font-bold text-white"
                  onClick={() =>
                    run(async () => {
                      const undo = await deleteCookbook(book, inside);
                      router.replace("/recipes");
                      await k.reload();
                      k.toast("Cookbook deleted", undo);
                    })
                  }
                >
                  Delete
                </button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirm(true)} className="mt-2 h-11 w-full text-sm font-bold text-danger-ink">
              Delete cookbook
            </button>
          )}
        </Sheet>
      )}
      {sheet === "pick" && (
        <Sheet
          title={`Recipes in ${book.name}`}
          onClose={() => setSheet(null)}
          footer={
            <button
              type="button"
              disabled={busy}
              className="btn-primary h-[52px] w-full text-base"
              onClick={() =>
                run(async () => {
                  await setCookbookRecipes(book.household_id, id, picked, inside);
                  await k.reload();
                  setSheet(null);
                })
              }
            >
              Save
            </button>
          }
        >
          <div className="card overflow-hidden py-1">
            {k.extras.recipes.map((r) => (
              <label key={r.id} className="flex min-h-[60px] cursor-pointer items-center gap-3 px-3.5 py-1.5">
                <input type="checkbox" className="m-0 h-6 w-6 flex-none accent-primary" checked={picked.includes(r.id)} onChange={() => setPicked((p) => (p.includes(r.id) ? p.filter((x) => x !== r.id) : [...p, r.id]))} />
                <RecipePhoto recipe={r} className="h-11 w-11 flex-none rounded-xl" />
                <span className="min-w-0 flex-1 text-[15px] font-bold leading-snug">{r.title}</span>
              </label>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  );
}
