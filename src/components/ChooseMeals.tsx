"use client";

import { useCallback, useMemo, useState } from "react";
import { ChevronLeft, Lock, type LucideIcon, PiggyBank, RefreshCw, Shuffle, Sparkles, Star, Timer, Unlock } from "lucide-react";
import { useAuth } from "@/lib/AuthProvider";
import { useKitchen } from "@/lib/KitchenProvider";
import { type MealPick, MOODS, MOOD_TAG, type Mood, chooseMeals, mealOptions, moodNote, openDays } from "@/lib/chooseMeals";
import { dropMeal, planMeal } from "@/lib/extras";
import { type MealOnPlan, planNeeds } from "@/lib/plan";
import { aboutDollars, basketCost } from "@/lib/prices";
import type { IngredientStatus } from "@/lib/recipes";
import { dayName } from "./PlanMeal";
import { RecipePhoto } from "./recipes";
import Sheet from "./Sheet";
import { Spinner, StatusChip } from "./ui";

const ICON: Record<Mood, LucideIcon> = { cheap: PiggyBank, easy: Timer, favorites: Star, new: Sparkles, mix: Shuffle };
const MOST = 7;

/** How many, what mood, then a plan to keep, swap or lock. Nothing is saved until "Add to my plan". */
export default function ChooseMeals({ onClose, onAdded }: { onClose: () => void; onAdded: (toBuy: IngredientStatus[], meals: number) => void }) {
  const { householdId, user } = useAuth();
  const k = useKitchen();
  const { recipes, entries, cookbooks, meals } = k.extras;
  const { options, lately } = useMemo(() => mealOptions(recipes, entries, cookbooks, k.view, meals), [recipes, entries, cookbooks, k.view, meals]);
  const most = Math.min(MOST, options.length);
  const [count, setCount] = useState(Math.min(5, most));
  const [mood, setMood] = useState<Mood | null>(null);
  const [picks, setPicks] = useState<MealPick[]>([]);
  const [locked, setLocked] = useState<string[]>([]);
  // Turned down this time, so they don't come straight back.
  const [passed, setPassed] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const id = (p: MealPick) => p.option.recipe.id;
  const seed = () => Math.floor(Math.random() * 1e9) + 1;
  const days = useMemo(() => openDays(picks.length, meals), [picks.length, meals]);
  const plan = useCallback((list: MealPick[]): MealOnPlan[] => list.map((p) => ({ recipe: p.option.recipe, meal: { id: p.option.recipe.id, household_id: "", recipe_id: p.option.recipe.id, planned_for: "", times: 1, cooked_at: null, added_by: null, created_at: "" } })), []);
  const needs = useMemo(() => planNeeds(plan(picks), k.view), [picks, plan, k.view]);
  const cost = useMemo(() => basketCost(needs), [needs]);

  /** Fills every place that isn't kept. Runs out of new ones? Then earlier ones may come back. */
  function fill(m: Mood, keep: (MealPick | null)[], skip: string[]) {
    const go = (s: string[]) => chooseMeals({ options, lately, count: keep.length, mood: m, keep, skip: new Set(s), seed: seed() });
    let next = go(skip);
    if (next.length < keep.length) next = go([]);
    setPassed(next.some((p) => skip.includes(id(p))) ? [] : skip);
    setPicks(next);
  }
  function start(m: Mood) {
    setMood(m);
    setLocked([]);
    fill(m, Array.from({ length: count }, () => null), []);
  }
  const again = () => fill(mood!, picks.map((p) => (locked.includes(id(p)) ? p : null)), [...passed, ...picks.filter((p) => !locked.includes(id(p))).map(id)]);
  const swap = (at: number) => fill(mood!, picks.map((p, i) => (i === at ? null : p)), [...passed, id(picks[at])]);

  async function add() {
    if (busy || !householdId) return;
    setBusy(true);
    const made: string[] = [];
    const undo = async () => {
      for (const m of made) await dropMeal(m);
    };
    try {
      for (let i = 0; i < picks.length; i++) made.push(await planMeal(householdId, id(picks[i]), days[i], 1, user?.id ?? null));
      await k.reload();
      k.toast(`${picks.length} meal${picks.length === 1 ? "" : "s"} on your plan`, undo);
      onAdded(needs.filter((n) => !n.onList), picks.length);
    } catch {
      // Half a plan is worse than none.
      await undo().catch(() => {});
      await k.reload().catch(() => {});
      k.toast("That didn’t save. Try again.");
      setBusy(false);
    }
  }

  const note = mood ? moodNote(mood, picks) : null;
  if (options.length === 0)
    return (
      <Sheet title="Choose for me" onClose={onClose}>
        <p className="m-0 py-4 text-[15px] leading-relaxed text-muted">Save a few dinner recipes with their ingredients first. Then this can choose from them.</p>
      </Sheet>
    );
  if (!mood)
    return (
      <Sheet title="Choose for me" onClose={onClose} tall step="ask">
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-2.5">
            <h3 className="m-0 text-base font-bold">How many meals?</h3>
            <div role="radiogroup" aria-label="How many meals" className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: MOST }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={n === count}
                  disabled={n > most}
                  onClick={() => setCount(n)}
                  className={`d h-[52px] rounded-2xl text-xl font-extrabold disabled:opacity-40 ${n === count ? "bg-primary text-white" : "bg-surface shadow-soft"}`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-2.5">
            <h3 className="m-0 text-base font-bold">What are you in the mood for?</h3>
            {MOODS.map((m) => {
              const Icon = ICON[m.value];
              return (
                <button key={m.value} type="button" onClick={() => start(m.value)} className="card flex min-h-[68px] items-center gap-3.5 px-4 py-2.5 text-left active:bg-primary-tint">
                  <span className="flex h-11 w-11 flex-none items-center justify-center rounded-2xl bg-primary-tint text-primary">
                    <Icon size={22} strokeWidth={1.9} aria-hidden />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-base font-bold">{m.label}</span>
                    <span className="text-[13px] leading-snug text-muted">{m.about}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </Sheet>
    );

  return (
    <Sheet
      title={`${MOODS.find((m) => m.value === mood)!.label}: ${picks.length} meal${picks.length === 1 ? "" : "s"}`}
      onClose={onClose}
      tall
      step="plan"
      footer={
        <div className="flex gap-2">
          <button type="button" onClick={again} disabled={busy || picks.every((p) => locked.includes(id(p)))} className="btn-ghost h-[54px] flex-none gap-1.5 px-4 text-[15px] disabled:opacity-40">
            <RefreshCw size={18} aria-hidden />
            New picks
          </button>
          <button type="button" onClick={add} disabled={busy} className="btn-primary h-[54px] flex-1 text-base">
            {busy ? "Adding…" : "Add to my plan"}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <button type="button" onClick={() => setMood(null)} className="-ml-1 flex h-9 items-center gap-1 self-start text-sm font-bold text-primary">
          <ChevronLeft size={18} aria-hidden />
          Change the number or mood
        </button>
        <div role="status" className="rounded-[20px] bg-primary-tint px-4 py-3">
          <p className="d m-0 text-lg font-extrabold leading-tight">{cost.dollars === 0 && !cost.unpriced.length ? "You have everything for these" : `${aboutDollars(cost.dollars).replace(/^./, (c) => c.toUpperCase())} to buy`}</p>
          {(cost.dollars > 0 || cost.unpriced.length > 0) && (
            <p className="m-0 mt-1 text-[13px] leading-snug text-muted">
              {picks.length > 1 && `${aboutDollars(cost.dollars / picks.length).replace(/^./, (c) => c.toUpperCase())} a meal. `}
              An estimate from typical prices, not your store’s. What’s in your kitchen counts as free, and food that meals share counts once.
              {cost.unpriced.length > 0 && ` ${cost.unpriced.length} thing${cost.unpriced.length === 1 ? " has" : "s have"} no price here.`}
            </p>
          )}
        </div>
        {note && <p className="mx-1 my-0 text-[13px] leading-snug text-muted">{note}</p>}
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {picks.map((p, i) => {
            const r = p.option.recipe;
            const on = locked.includes(r.id);
            const n = p.option.match.need.length;
            return (
              <li key={r.id} className={`card flex flex-col gap-2 p-2.5 ${on ? "ring-2 ring-primary" : ""}`}>
                <div className="flex items-start gap-3">
                  <RecipePhoto recipe={r} className="h-[72px] w-[72px] flex-none rounded-2xl" />
                  <span className="flex min-w-0 flex-1 flex-col gap-1 pt-0.5">
                    <span className="text-xs font-semibold text-muted">
                      {dayName(days[i])}
                      {mood === "mix" && ` · ${MOOD_TAG[p.mood]}`}
                    </span>
                    <span className="line-clamp-2 text-[15px] font-bold leading-tight">{r.title}</span>
                    <span className="text-[13px] leading-snug text-muted">{p.why}</span>
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 pl-1">
                  <StatusChip tone={n === 0 ? "ok" : "soft"}>{n === 0 ? "Nothing to buy" : `${n} to buy · ${aboutDollars(p.option.cost.dollars)}`}</StatusChip>
                  <span className="ml-auto flex flex-none gap-1.5">
                    <button
                      type="button"
                      aria-pressed={on}
                      aria-label={`Keep ${r.title}`}
                      onClick={() => setLocked(on ? locked.filter((x) => x !== r.id) : [...locked, r.id])}
                      className={`flex h-11 items-center gap-1 rounded-xl px-2.5 text-sm font-bold ${on ? "bg-primary text-white" : "bg-chip text-ink"}`}
                    >
                      {on ? <Lock size={15} aria-hidden /> : <Unlock size={15} aria-hidden />}
                      {on ? "Kept" : "Keep"}
                    </button>
                    <button type="button" aria-label={`Swap ${r.title}`} disabled={busy || on} onClick={() => swap(i)} className="flex h-11 items-center gap-1 rounded-xl bg-chip px-2.5 text-sm font-bold text-ink disabled:opacity-40">
                      <RefreshCw size={15} aria-hidden />
                      Swap
                    </button>
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
        {busy && <Spinner />}
      </div>
    </Sheet>
  );
}
