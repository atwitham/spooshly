"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { format } from "date-fns";
import { Check, ChevronLeft, ChevronRight, Pencil, Plus, ShoppingCart, Sparkles, X } from "lucide-react";
import { useKitchen } from "@/lib/KitchenProvider";
import { parseDay, todayISO } from "@/lib/dates";
import { removeMeal } from "@/lib/extras";
import { readYield, yieldLabel } from "@/lib/measures";
import { type MealOnPlan, mealsOn, planDays, planNeeds } from "@/lib/plan";
import { type IngredientStatus, type Recipe, checkRecipe } from "@/lib/recipes";
import { BackButton, Spinner, StatusChip } from "@/components/ui";
import { RecipePhoto } from "@/components/recipes";
import ChooseMeals from "@/components/ChooseMeals";
import ShopSheet from "@/components/ShopSheet";
import { PickRecipeSheet, PlanSheet, dayName } from "@/components/PlanMeal";
import { planMeal } from "@/lib/extras";
import { useAuth } from "@/lib/AuthProvider";
import DatabaseStep from "@/components/DatabaseStep";

export default function PlanPage() {
  const { householdId, user } = useAuth();
  const k = useKitchen();
  const [shop, setShop] = useState(false);
  const [choosing, setChoosing] = useState(false);
  // What the meals just chosen still need, offered once they're on the plan.
  const [chosen, setChosen] = useState<{ items: IngredientStatus[]; meals: number } | null>(null);
  const [week, setWeek] = useState(0);
  const [pick, setPick] = useState<string | null>(null);
  const [edit, setEdit] = useState<MealOnPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const days = useMemo(() => planDays(week), [week]);
  const list = useMemo(() => mealsOn(days, k.extras.meals, k.extras.recipes), [days, k.extras.meals, k.extras.recipes]);
  const needs = useMemo(() => planNeeds(list, k.view), [list, k.view]);
  const toCook = list.filter((x) => !x.meal.cooked_at);
  const toBuy = needs.filter((n) => !n.onList);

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
  const add = (r: Recipe, day: string) =>
    run(async () => {
      if (!householdId) return;
      await planMeal(householdId, r.id, day, 1, user?.id ?? null);
      setPick(null);
      await k.reload();
    });
  const first = parseDay(days[0]);
  const last = parseDay(days[6]);
  const range = `${format(first, "MMM d")} to ${format(last, first.getMonth() === last.getMonth() ? "d" : "MMM d")}`;

  return (
    <div className="mx-auto max-w-[560px]">
      <header className="flex items-center gap-3 px-5 pb-1.5 pt-[18px]">
        <BackButton href="/recipes" label="Back to recipes" />
        <h1 className="d m-0 text-[28px] font-extrabold">Meal plan</h1>
      </header>
      <main className="flex flex-col gap-4 px-5 pt-3">
        {!k.ready ? (
          <Spinner />
        ) : !k.extras.planReady ? (
          <DatabaseStep what="The meal plan" file={k.extras.ready ? "2026-12-28_meals_pins_ratings_tags.sql" : undefined} />
        ) : (
          <>
            <button type="button" onClick={() => setChoosing(true)} className="flex min-h-[72px] items-center gap-3.5 rounded-[22px] bg-ink px-4 py-3 text-left text-white active:opacity-90">
              <span className="flex h-11 w-11 flex-none items-center justify-center rounded-2xl bg-accent text-ink">
                <Sparkles size={22} aria-hidden />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-base font-bold">Choose for me</span>
                <span className="text-[13px] leading-snug text-on-dark-muted">Say how many meals and what you’re in the mood for</span>
              </span>
              <ChevronRight size={20} className="flex-none text-accent" aria-hidden />
            </button>

            <div className="flex items-center justify-between">
              <button type="button" aria-label="Earlier week" onClick={() => setWeek(week - 1)} className="btn-ghost h-11 w-11">
                <ChevronLeft size={22} aria-hidden />
              </button>
              <button type="button" onClick={() => setWeek(0)} className="h-11 px-3 text-base font-bold">
                {week === 0 ? `Next 7 days · ${range}` : range}
              </button>
              <button type="button" aria-label="Later week" onClick={() => setWeek(week + 1)} className="btn-ghost h-11 w-11">
                <ChevronRight size={22} aria-hidden />
              </button>
            </div>

            {week >= 0 && toCook.length > 0 && (
              <button type="button" disabled={busy || toBuy.length === 0} onClick={() => setShop(true)} className="btn-primary h-[52px] text-[15px]">
                {toBuy.length === 0 ? <Check size={20} aria-hidden /> : <ShoppingCart size={20} strokeWidth={1.9} aria-hidden />}
                {needs.length === 0 ? "You have everything for these meals" : toBuy.length === 0 ? "Everything missing is on your list" : `Shop for the week · ${toBuy.length} item${toBuy.length === 1 ? "" : "s"}`}
              </button>
            )}

            {days.map((d) => {
              const meals = list.filter((m) => m.meal.planned_for === d);
              const past = d < todayISO();
              return (
                <section key={d} aria-label={format(parseDay(d), "EEEE, MMMM d")} className="flex flex-col gap-2">
                  <div className="flex h-11 items-center justify-between">
                    <h2 className="m-0 text-[17px] font-bold">
                      {dayName(d)} {(dayName(d) === "Today" || /^[A-Z][a-z]+day$/.test(dayName(d)) || dayName(d) === "Tomorrow") && <span className="font-medium text-muted">{format(parseDay(d), "MMM d")}</span>}
                    </h2>
                    {!past && (
                      <button type="button" aria-label={`Add a meal on ${format(parseDay(d), "EEEE, MMMM d")}`} onClick={() => setPick(d)} className="flex h-11 w-11 items-center justify-center rounded-xl bg-chip text-primary">
                        <Plus size={20} strokeWidth={2.4} aria-hidden />
                      </button>
                    )}
                  </div>
                  {meals.map((x) => {
                    const m = checkRecipe(x.recipe, k.view, x.meal.times);
                    return (
                      <div key={x.meal.id} className="card flex items-center gap-1 p-2.5">
                        <Link href={`/recipes/${x.recipe.id}?meal=${x.meal.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                          <RecipePhoto recipe={x.recipe} className="h-14 w-14 flex-none rounded-2xl" />
                          <span className="flex min-w-0 flex-1 flex-col gap-1">
                            <span className="line-clamp-2 text-base font-bold leading-tight">{x.recipe.title}</span>
                            <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
                              {x.meal.cooked_at ? <StatusChip tone="ok">Cooked</StatusChip> : !past && x.recipe.ingredients.length > 0 && <StatusChip tone={m.ready ? "ok" : "warn"}>{m.label}</StatusChip>}
                              {yieldLabel(readYield(x.recipe.servings), x.meal.times)}
                            </span>
                          </span>
                        </Link>
                        <button type="button" aria-label={`Change ${x.recipe.title}`} onClick={() => setEdit(x)} className="flex h-11 w-10 flex-none items-center justify-center text-muted">
                          <Pencil size={18} aria-hidden />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={`Take ${x.recipe.title} off the plan`}
                          onClick={() =>
                            run(async () => {
                              const undo = await removeMeal(x.meal);
                              await k.reload();
                              k.toast("Taken off the plan", undo);
                            })
                          }
                          className="flex h-11 w-10 flex-none items-center justify-center text-muted"
                        >
                          <X size={19} aria-hidden />
                        </button>
                      </div>
                    );
                  })}
                </section>
              );
            })}
          </>
        )}
      </main>
      {pick && <PickRecipeSheet day={pick} onPick={(r) => add(r, pick)} onClose={() => setPick(null)} />}
      {shop && <ShopSheet items={toBuy} meals={toCook.length} onClose={() => setShop(false)} />}
      {choosing && (
        <ChooseMeals
          onClose={() => setChoosing(false)}
          onAdded={(items, meals) => {
            setChoosing(false);
            setWeek(0);
            if (items.length) setChosen({ items, meals });
          }}
        />
      )}
      {chosen && <ShopSheet items={chosen.items} meals={chosen.meals} onClose={() => setChosen(null)} />}
      {edit && <PlanSheet recipe={edit.recipe} meal={edit.meal} onClose={() => setEdit(null)} />}
    </div>
  );
}
