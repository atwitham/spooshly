"use client";

import { useMemo, useState } from "react";
import { format } from "date-fns";
import { Search } from "lucide-react";
import { useAuth } from "@/lib/AuthProvider";
import { useKitchen } from "@/lib/KitchenProvider";
import { addDaysISO, daysUntil, parseDay, todayISO } from "@/lib/dates";
import { changeMeal, planMeal } from "@/lib/extras";
import { readYield } from "@/lib/measures";
import { NO_FILTER, applyFilter, sortRecipes } from "@/lib/recipeFilter";
import { type PlannedMeal, type Recipe, checkRecipe } from "@/lib/recipes";
import { RecipePhoto, ServingsStepper } from "./recipes";
import { StatusChip } from "./ui";
import Sheet from "./Sheet";

/** "Tonight", "Tomorrow", "Wednesday", then dates. */
export function dayName(iso: string) {
  const d = daysUntil(iso) ?? 0;
  if (d === 0) return "Today";
  if (d === 1) return "Tomorrow";
  if (d === -1) return "Yesterday";
  return format(parseDay(iso), d > 1 && d < 7 ? "EEEE" : "EEE, MMM d");
}

/** Pick a day and how many it's for. Also used to change a meal that's already planned. */
export function PlanSheet({ recipe, meal, times: t0 = 1, onClose }: { recipe: Recipe; meal?: PlannedMeal; times?: number; onClose: () => void }) {
  const { user } = useAuth();
  const k = useKitchen();
  const today = todayISO();
  const [day, setDay] = useState(meal?.planned_for ?? today);
  const [times, setTimes] = useState(meal?.times ?? t0);
  const [busy, setBusy] = useState(false);
  const days = Array.from({ length: 14 }, (_, i) => addDaysISO(today, i));
  const y = readYield(recipe.servings);
  return (
    <Sheet
      title={meal ? "Change this meal" : "Plan this meal"}
      onClose={onClose}
      footer={
        <button
          type="button"
          disabled={busy || !day}
          className="btn-primary h-[52px] w-full text-base"
          onClick={async () => {
            setBusy(true);
            try {
              if (meal) await changeMeal(meal.id, { planned_for: day, times });
              else await planMeal(recipe.household_id, recipe.id, day, times, user?.id ?? null);
              await k.reload();
              k.toast(meal ? "Meal changed" : `Planned for ${dayName(day).replace(/^(Today|Tomorrow)$/, (s) => s.toLowerCase())}`);
              onClose();
            } catch {
              k.toast("That didn’t save. Try again.");
              setBusy(false);
            }
          }}
        >
          {meal ? "Save" : "Add to plan"}
        </button>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="m-0 text-[15px] font-bold leading-snug">{recipe.title}</p>
        <div role="radiogroup" aria-label="Day" className="grid grid-cols-7 gap-1.5">
          {days.map((d) => {
            const on = d === day;
            const busyDay = k.extras.meals.some((m) => m.planned_for === d && m.id !== meal?.id);
            return (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={`${format(parseDay(d), "EEEE, MMMM d")}${busyDay ? ", already has a meal" : ""}`}
                onClick={() => setDay(d)}
                className={`flex h-[62px] flex-col items-center justify-center gap-0.5 rounded-2xl ${on ? "bg-primary text-white" : "bg-surface shadow-soft"}`}
              >
                <span className={`text-[11px] font-semibold ${on ? "" : "text-muted"}`}>{format(parseDay(d), "EEE")}</span>
                <span className="d text-lg font-extrabold leading-none">{format(parseDay(d), "d")}</span>
                <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${busyDay ? (on ? "bg-white" : "bg-primary") : ""}`} />
              </button>
            );
          })}
        </div>
        <label className="flex items-center justify-between gap-3">
          <span className="lbl">Another date</span>
          <input type="date" className="fld !h-12 !w-[170px]" value={day} onChange={(e) => setDay(e.target.value)} />
        </label>
        <div className="flex flex-col gap-1.5">
          <span className="lbl">How much</span>
          <ServingsStepper y={y} times={times} onChange={setTimes} />
        </div>
      </div>
    </Sheet>
  );
}

/** Choose a saved recipe for a day. */
export function PickRecipeSheet({ day, onPick, onClose }: { day: string; onPick: (r: Recipe) => void; onClose: () => void }) {
  const k = useKitchen();
  const [q, setQ] = useState("");
  const all = useMemo(() => sortRecipes(k.extras.recipes.map((r) => checkRecipe(r, k.view)), "fewest"), [k.extras.recipes, k.view]);
  const list = applyFilter(all, { ...NO_FILTER, q });
  return (
    <Sheet title={`What’s for ${dayName(day).replace(/^(Today|Tomorrow)$/, (s) => s.toLowerCase())}?`} onClose={onClose}>
      <div className="flex flex-col gap-3">
        <label className="card flex h-[52px] items-center gap-2.5 !rounded-[18px] px-4 text-muted">
          <Search size={20} strokeWidth={1.9} aria-hidden />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search recipes or ingredients…" aria-label="Search recipes to plan" autoComplete="off" className="min-w-0 flex-1 border-0 bg-transparent text-base text-ink outline-none placeholder:text-muted" />
        </label>
        <div className="card overflow-hidden py-1">
          {list.map((m) => (
            <button key={m.recipe.id} type="button" onClick={() => onPick(m.recipe)} className="flex min-h-[64px] w-full items-center gap-3 px-3.5 py-1.5 text-left">
              <RecipePhoto recipe={m.recipe} className="h-12 w-12 flex-none rounded-xl" />
              <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                <span className="text-[15px] font-bold leading-snug">{m.recipe.title}</span>
                <StatusChip tone={m.ready ? "ok" : m.need.length <= 3 ? "warn" : "soft"}>{m.label}</StatusChip>
              </span>
            </button>
          ))}
          {list.length === 0 && <p className="m-0 px-4 py-3 text-sm text-muted">{q ? `Nothing matches “${q}”.` : "Save a recipe first, then plan it here."}</p>}
        </div>
      </div>
    </Sheet>
  );
}
