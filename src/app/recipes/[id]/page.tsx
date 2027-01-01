"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { CalendarPlus, Check, ChefHat, Clock, ExternalLink, Pencil, Pin, Plus, ShoppingCart, Tag, Trash2, Users } from "lucide-react";
import { useKitchen } from "@/lib/KitchenProvider";
import { deleteRecipe, forgetMatch, markRecipe, saveMatches, setRecipeCookbooks, setRecipeIngredients } from "@/lib/extras";
import { oneAmountForAll, splitIngredients } from "@/lib/ingredients";
import { type Measures, readYield, showIngredient, showStep, stepsNameAmounts, yieldLabel } from "@/lib/measures";
import { type IngredientStatus, type Recipe, checkRecipe, fmtMinutes, recipeRows } from "@/lib/recipes";
import { titleCase } from "@/lib/match";
import { postSite } from "@/lib/sharedRecipe";
import type { Product } from "@/lib/types";
import { BackButton, Segmented, Spinner, StatusChip } from "@/components/ui";
import { CookbookPicker, RanTogether, RecipePhoto, ServingsStepper, TagPicker, bookColor, useAddIngredients } from "@/components/recipes";
import { MEASURES, useMeasures } from "@/lib/useMeasures";
import { Rating } from "@/components/Rating";
import { STAPLE_BOOK, isStaple, plainTags } from "@/lib/staple";
import { PlanSheet } from "@/components/PlanMeal";
import PhotoHelp from "@/components/PhotoHelp";
import CookedSheet from "@/components/CookedSheet";
import { BookIcon } from "@/components/bookIcons";
import DatabaseStep from "@/components/DatabaseStep";
import ProductCombobox from "@/components/ProductCombobox";
import Sheet from "@/components/Sheet";

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "the original page";
  }
};
const isWebLink = (u: string | null): u is string => !!u && /^https?:\/\//i.test(u);

export default function RecipePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const k = useKitchen();
  const addIngredients = useAddIngredients();
  const [match, setMatch] = useState<IngredientStatus | null>(null);
  const [booksOpen, setBooksOpen] = useState(false);
  const [sheet, setSheet] = useState<"plan" | "tags" | "cooked" | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const { measures, change: setMeasures } = useMeasures();
  // Opened from the meal plan: show it for that many people.
  const mealId = useSearchParams().get("meal");
  const [confirm, setConfirm] = useState(false);
  const [photoless, setPhotoless] = useState(false);
  const [busy, setBusy] = useState(false);
  const [settling, setSettling] = useState(false);

  // Pin and stars show at once and save one after another, so a quick second tap is never lost.
  const [marks, setMarks] = useState<Partial<Pick<Recipe, "pinned" | "rating" | "tags">>>({});
  const saves = useRef<Promise<unknown>>(Promise.resolve());

  const recipe = k.extras.recipes.find((r) => r.id === id);
  const times = picked ?? k.extras.meals.find((x) => x.id === mealId && x.recipe_id === id)?.times ?? 1;
  const m = useMemo(() => (recipe ? checkRecipe(recipe, k.view, times) : null), [recipe, k.view, times]);

  if (!k.ready) return <Spinner />;
  if (!k.extras.ready)
    return (
      <div className="px-5 pt-5">
        <DatabaseStep what="The recipe box" />
      </div>
    );
  if (!recipe || !m) return busy ? <Spinner /> : <p className="p-6 text-center text-muted">That recipe isn’t here any more.</p>;

  const bookIds = k.extras.entries.filter((e) => e.recipe_id === id).map((e) => e.cookbook_id);
  const books = k.extras.cookbooks.filter((b) => bookIds.includes(b.id));
  const toBuy = m.need.filter((i) => !i.onList);
  const time = fmtMinutes(recipe.total_minutes);
  const y = readYield(recipe.servings);
  const post = postSite(recipe.source_url);
  const planReady = k.extras.planReady;
  const tags = marks.tags ?? recipe.tags ?? [];
  const shownTags = plainTags(tags);
  const pinned = marks.pinned ?? !!recipe.pinned;
  const rating = marks.rating !== undefined ? marks.rating : recipe.rating;
  const mark = (change: Partial<Pick<Recipe, "pinned" | "rating" | "tags">>, said?: string) => {
    setMarks((x) => ({ ...x, ...change }));
    saves.current = saves.current.then(async () => {
      try {
        await markRecipe(id, change);
        await k.reload();
        if (said) k.toast(said);
      } catch {
        setMarks({});
        k.toast("That didn’t save. Try again.");
      }
    });
  };

  const run = async (f: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await f();
    } catch {
      k.toast("That didn’t save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const away = m.items.filter((i) => i.status === "missing" || i.status === "optional").length;
  const rows = recipeRows(m);
  const joined = rows.some((r) => r.joined);
  const split = () =>
    run(async () => {
      const before = recipe.ingredients;
      const after = splitIngredients(before);
      await setRecipeIngredients(id, after);
      // The notice goes and everything below moves up: a second tap shouldn't land on what's there now.
      setSettling(true);
      setTimeout(() => setSettling(false), 700);
      await k.reload();
      k.toast(`Now ${new Set(after.map((i) => `${i.group}|${i.text}`)).size} separate ingredients`, async () => {
        await setRecipeIngredients(id, before);
        await k.reload();
      });
    });

  return (
    <div className="mx-auto max-w-[560px]">
      <div className="relative">
        <RecipePhoto recipe={recipe} onMissing={setPhotoless} className={recipe.image_url && !photoless ? "aspect-[4/3] w-full" : "h-[130px] w-full"} />
        <div className="absolute left-4 top-4">
          <BackButton />
        </div>
        <div className="absolute right-4 top-4 flex gap-2">
          {planReady && (
            <button
              type="button"
              aria-pressed={pinned}
              aria-label={pinned ? "Unpin recipe" : "Pin recipe"}
              onClick={() => mark({ pinned: !pinned }, pinned ? "Unpinned" : "Pinned to the top")}
              className={`flex h-11 w-11 items-center justify-center rounded-[14px] shadow-soft ${pinned ? "bg-primary text-white" : "bg-surface"}`}
            >
              <Pin size={19} className={pinned ? "fill-current" : ""} aria-hidden />
            </button>
          )}
          <Link href={`/recipes/${id}/edit`} aria-label="Edit recipe" className="card flex h-11 w-11 items-center justify-center !rounded-[14px]">
            <Pencil size={19} aria-hidden />
          </Link>
        </div>
      </div>

      <main className="flex flex-col gap-5 px-5 pt-4">
        {photoless && <PhotoHelp recipe={recipe} />}
        <div className="flex flex-col gap-2.5">
          <h1 className="d m-0 text-[28px] font-extrabold leading-[1.08]">{recipe.title}</h1>
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 text-sm text-muted">
            <StatusChip tone={m.ready ? "ok" : "warn"}>{m.label}</StatusChip>
            {time && (
              <span className="inline-flex items-center gap-1.5">
                <Clock size={16} aria-hidden />
                {time}
              </span>
            )}
            {recipe.servings && (
              <span className="inline-flex items-center gap-1.5">
                <Users size={16} aria-hidden />
                {/^\d+$/.test(recipe.servings) ? `Serves ${recipe.servings}` : recipe.servings}
              </span>
            )}
          </div>
          {planReady && <Rating recipe={{ rating, tags }} onRate={mark} />}
          {!isWebLink(recipe.source_url) && recipe.credit && <p className="m-0 text-sm font-bold text-muted">By {recipe.credit}</p>}
          {isWebLink(recipe.source_url) && (
            <a href={recipe.source_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[32px] items-center gap-1.5 self-start text-sm font-bold text-primary">
              {recipe.credit ? `By ${recipe.credit} on` : post ? "Original post on" : "Original recipe on"} {post ?? host(recipe.source_url)}
              <ExternalLink size={15} aria-hidden />
            </a>
          )}
          <div className="flex flex-wrap gap-2">
            {[...(isStaple({ tags }) ? [STAPLE_BOOK] : []), ...books].map((b) => (
              <Link key={b.id} href={`/recipes/cookbook/${b.id}`} className="flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-bold" style={{ background: bookColor(b.color).tint, color: bookColor(b.color).ink }}>
                <BookIcon icon={b.icon} size={14} />
                {b.name}
              </Link>
            ))}
            <button type="button" onClick={() => setBooksOpen(true)} className="flex h-9 items-center gap-1.5 rounded-full bg-surface px-3 text-[13px] font-bold text-primary shadow-soft">
              <Plus size={14} strokeWidth={2.6} aria-hidden />
              {books.length ? "Cookbooks" : "Add to a cookbook"}
            </button>
            {planReady && (
              <button type="button" onClick={() => setSheet("tags")} aria-label="Edit tags" className="flex h-9 items-center gap-1.5 rounded-full bg-surface px-3 text-[13px] font-bold text-primary shadow-soft">
                <Tag size={14} aria-hidden />
                {shownTags.length ? shownTags.join(", ") : "Add tags"}
              </button>
            )}
          </div>
          <div className="mt-1 grid auto-cols-fr grid-flow-col gap-2">
            {recipe.steps.length > 0 && (
              <Link href={`/recipes/${id}/cook?times=${times}${mealId ? `&meal=${mealId}` : ""}`} className="btn-primary h-[52px] text-[15px]">
                <ChefHat size={20} aria-hidden />
                Start cooking
              </Link>
            )}
            {planReady && (
              <button type="button" onClick={() => setSheet("plan")} className="btn-ghost h-[52px] gap-2 rounded-2xl text-[15px] font-bold">
                <CalendarPlus size={19} aria-hidden />
                Plan it
              </button>
            )}
          </div>
        </div>

        {recipe.ingredients.length > 0 && (
          <section aria-labelledby="ing-h" className={`flex flex-col gap-2.5 ${settling ? "pointer-events-none" : ""}`}>
            <h2 id="ing-h" className="d m-0 text-[21px] font-extrabold">
              Ingredients
            </h2>
            {joined && <RanTogether busy={busy} onSplit={split} />}
            <ServingsStepper y={y} times={times} onChange={setPicked} />
            {times !== 1 && (
              <button type="button" onClick={() => setPicked(1)} className="-mt-1 h-9 self-center text-sm font-bold text-primary">
                Back to the recipe’s {yieldLabel(y, 1)}
              </button>
            )}
            <Segmented<Measures>
              label="Measures"
              value={measures}
              onChange={setMeasures}
              options={MEASURES}
            />
            {m.need.length > 0 && (
              <button type="button" disabled={busy || toBuy.length === 0} onClick={() => run(() => addIngredients(toBuy))} className="btn-primary h-[52px] text-[15px]">
                {toBuy.length === 0 ? <Check size={20} aria-hidden /> : <ShoppingCart size={20} strokeWidth={1.9} aria-hidden />}
                {toBuy.length === 0 ? "Everything missing is on your list" : `Add ${toBuy.length} missing to my list`}
              </button>
            )}
            {/* Said once here, so each row only has to say what you do have. */}
            {(!joined || away === m.items.length) && <p className="m-0 px-1 text-sm text-muted">{away === m.items.length ? "None of these are in your kitchen yet." : away > 0 ? "The ticked ones are in your kitchen. The rest aren’t." : m.need.length > 0 ? "You’re only low on some of these." : "You have everything for this."}</p>}
            <div className="card overflow-hidden py-1">
              {rows.map(({ ingredient, items: [it, ...more], joined: several }, i) => (
                <div key={i}>
                  {ingredient.group && ingredient.group !== rows[i - 1]?.ingredient.group && <div className="border-t border-divider px-4 pb-0.5 pt-3 text-[13px] font-bold text-muted first:border-t-0">{ingredient.group}</div>}
                  {several ? (
                    <SeveralRow items={[it, ...more]} text={ingredient.text} label={oneAmountForAll(ingredient.text) ? showIngredient(ingredient.text, times) : showIngredient(ingredient.text)} busy={busy} onAdd={(need) => run(() => addIngredients(need))} first={i === 0} />
                  ) : (
                    <IngredientRow item={it} label={m.items.some((o) => o.ingredient.text === it.ingredient.text && o.ingredient.name !== it.ingredient.name) ? titleCase(it.ingredient.name) : showIngredient(it.ingredient.text, times, measures)} busy={busy} onAdd={() => run(() => addIngredients([it]))} onMatch={() => setMatch(it)} first={i === 0} />
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {recipe.steps.length > 0 && (
          <section aria-labelledby="steps-h" className="flex flex-col gap-3">
            <h2 id="steps-h" className="d m-0 text-[21px] font-extrabold">
              Instructions
            </h2>
            {times !== 1 && (
              <p className="m-0 rounded-2xl bg-warn-tint px-4 py-3 text-sm font-semibold leading-snug text-warn-ink">
                {stepsNameAmounts(recipe.steps) ? `Amounts in the steps are still for ${yieldLabel(y, 1)}. ` : ""}Cooking time and pan size may change too.
              </p>
            )}
            <ol className="m-0 flex list-none flex-col gap-4 p-0">
              {recipe.steps.map((s, i) => (
                <li key={i} className="flex gap-3.5">
                  <span className="d flex h-8 w-8 flex-none items-center justify-center rounded-full bg-ink text-[15px] font-extrabold text-accent">{i + 1}</span>
                  <p className="m-0 min-w-0 flex-1 pt-1 text-[17px] leading-[1.5]">{showStep(s, measures)}</p>
                </li>
              ))}
            </ol>
          </section>
        )}

        {recipe.ingredients.length > 0 && (
          <button type="button" onClick={() => setSheet("cooked")} className="btn-ghost h-14 gap-2 rounded-2xl text-base font-bold text-primary">
            <Check size={20} strokeWidth={2.6} aria-hidden />I cooked this
          </button>
        )}

        {recipe.notes && (
          <section className="rounded-[22px] bg-warn-tint p-4">
            <h2 className="m-0 text-sm font-bold text-warn-ink">Your notes</h2>
            <p className="m-0 mt-1 whitespace-pre-wrap text-[15px] leading-relaxed text-[#5C2A04]">{recipe.notes}</p>
          </section>
        )}

        {confirm ? (
          <div className="card flex flex-col gap-3 p-4">
            <p className="m-0 text-[15px] font-bold">Delete “{recipe.title}”?</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" autoFocus onClick={() => setConfirm(false)} className="h-12 rounded-[14px] bg-chip font-bold">
                Keep
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const undo = await deleteRecipe(recipe, bookIds, k.extras.meals.filter((x) => x.recipe_id === id));
                    router.replace("/recipes");
                    await k.reload();
                    k.toast("Recipe deleted", undo);
                  })
                }
                className="h-12 rounded-[14px] bg-danger font-bold text-white"
              >
                Delete
              </button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirm(true)} className="flex h-12 items-center justify-center gap-2 text-sm font-bold text-danger-ink">
            <Trash2 size={17} aria-hidden />
            Delete recipe
          </button>
        )}
      </main>

      {match && <MatchSheet item={match} onClose={() => setMatch(null)} />}
      {booksOpen && <BooksSheet householdId={recipe.household_id} recipeId={id} current={bookIds} onClose={() => setBooksOpen(false)} />}
      {sheet === "plan" && <PlanSheet recipe={recipe} times={times} onClose={() => setSheet(null)} />}
      {sheet === "cooked" && <CookedSheet recipe={recipe} times={times} mealId={mealId} onClose={() => setSheet(null)} />}
      {sheet === "tags" && <TagsSheet current={tags} busy={busy} onClose={() => setSheet(null)} onSave={(t) => run(async () => { await saves.current; await markRecipe(id, { tags: t }); await k.reload(); setMarks((x) => ({ ...x, tags: undefined })); }).then(() => setSheet(null))} />}
    </div>
  );
}

/** Several ingredients still saved as one line: what's missing counts, and is added, one by one. */
function SeveralRow({ items, text, label, busy, onAdd, first }: { items: IngredientStatus[]; text: string; label: string; busy: boolean; onAdd: (need: IngredientStatus[]) => void; first: boolean }) {
  const need = items.filter((i) => i.status === "missing" || i.status === "low");
  const have = items.filter((i) => i.status === "have" || i.status === "staple").length;
  const item: IngredientStatus = {
    ...items[0],
    ingredient: { ...items[0].ingredient, text, name: `these ${need.length}` },
    product: null,
    status: need.length ? "missing" : "have",
    detail: have ? `You have ${have} of these ${items.length}` : null,
    onList: need.every((i) => i.onList),
  };
  return <IngredientRow item={item} label={label} busy={busy} onAdd={() => onAdd(need)} first={first} />;
}

function IngredientRow({ item, label, busy, onAdd, onMatch, first }: { item: IngredientStatus; label: string; busy: boolean; onAdd: () => void; onMatch?: () => void; first: boolean }) {
  const { status, ingredient, product } = item;
  const ok = status === "have" || status === "staple";
  const buy = status === "missing" || status === "low" || status === "optional";
  // Only what you have, or have run out of, needs saying.
  const said = status === "optional" ? null : [product && status !== "staple" ? product.name : null, item.detail ?? (product ? "None left" : null)].filter(Boolean).join(" · ");
  return (
    <div className={`flex min-h-[54px] items-center gap-3 px-4 py-2 ${first ? "" : "border-t border-divider"}`}>
      <span aria-hidden className={`flex h-6 w-6 flex-none items-center justify-center rounded-full ${ok ? "bg-primary text-white" : status === "low" ? "bg-warn-tint text-warn-ink" : "border-2 border-[#CBD5CC]"}`}>
        {ok ? <Check size={14} strokeWidth={3.2} /> : status === "low" ? <span className="text-sm font-extrabold">!</span> : null}
      </span>
      <button type="button" disabled={!onMatch} onClick={onMatch} aria-label={`${label}. ${said || (ok ? "" : "Not in your kitchen")}.${onMatch ? " Change what this matches" : ""}`} className="flex min-w-0 flex-1 flex-col text-left">
        <span className="text-[16px] font-semibold leading-snug">{label}</span>
        {said && <span className={`text-[13px] ${status === "low" ? "font-semibold text-warn-ink" : "text-muted"}`}>{said}</span>}
      </button>
      {buy &&
        (item.onList ? (
          <span className="flex-none text-[13px] font-bold text-primary">On list</span>
        ) : (
          <button type="button" disabled={busy} aria-label={`Add ${ingredient.name} to list`} onClick={onAdd} className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-chip text-primary">
            <Plus size={20} strokeWidth={2.4} aria-hidden />
          </button>
        ))}
    </div>
  );
}

/** Fix a wrong match once; every recipe with that ingredient follows. */
function MatchSheet({ item, onClose }: { item: IngredientStatus; onClose: () => void }) {
  const k = useKitchen();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const householdId = k.settings.household_id;
  const save = async (f: () => Promise<void>) => {
    setBusy(true);
    try {
      await f();
      await k.reload();
      onClose();
    } catch {
      k.toast("That didn’t save. Try again.");
      setBusy(false);
    }
  };
  const set = (p: Product | null) => save(() => saveMatches(householdId, "recipe", [{ raw: item.ingredient.name, productId: p?.id ?? null }]));
  return (
    <Sheet title="Which one is it?" onClose={onClose}>
      <div className="flex flex-col gap-3">
        <p className="m-0 text-[15px] leading-relaxed">
          <strong>{item.ingredient.name}</strong>{" "}
          {item.product ? (
            <>
              is matched to <strong>{item.product.name}</strong>.
            </>
          ) : (
            "isn’t matched to anything in your kitchen."
          )}
        </p>
        <ProductCombobox id="match-in" value={q} onChange={setQ} onPick={set} chosenId={null} placeholder="Search your products…" compact />
        {item.product && (
          <button type="button" disabled={busy} onClick={() => set(null)} className="btn-ghost h-12 rounded-2xl text-[15px]">
            None of these, I don’t have it
          </button>
        )}
        {item.confirmed && (
          <button type="button" disabled={busy} onClick={() => save(() => forgetMatch(householdId, "recipe", item.ingredient.name))} className="h-11 text-sm font-bold text-primary">
            Go back to automatic matching
          </button>
        )}
        <p className="m-0 text-[13px] text-muted">Splooshly remembers this for every recipe.</p>
      </div>
    </Sheet>
  );
}

function TagsSheet({ current, busy, onSave, onClose }: { current: string[]; busy: boolean; onSave: (t: string[]) => void; onClose: () => void }) {
  const [sel, setSel] = useState(current);
  return (
    <Sheet
      title="Tags"
      onClose={onClose}
      footer={
        <button type="button" disabled={busy} onClick={() => onSave(sel)} className="btn-primary h-[52px] w-full text-base">
          Save tags
        </button>
      }
    >
      <TagPicker selected={sel} onChange={setSel} />
    </Sheet>
  );
}

function BooksSheet({ householdId, recipeId, current, onClose }: { householdId: string; recipeId: string; current: string[]; onClose: () => void }) {
  const k = useKitchen();
  const [sel, setSel] = useState(current);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet
      title="Cookbooks"
      onClose={onClose}
      footer={
        <button
          type="button"
          disabled={busy}
          className="btn-primary h-[52px] w-full text-base"
          onClick={async () => {
            setBusy(true);
            try {
              await setRecipeCookbooks(householdId, recipeId, sel, current);
              await k.reload();
              onClose();
            } catch {
              k.toast("That didn’t save. Try again.");
              setBusy(false);
            }
          }}
        >
          Save
        </button>
      }
    >
      <CookbookPicker selected={sel} onChange={setSel} />
    </Sheet>
  );
}
