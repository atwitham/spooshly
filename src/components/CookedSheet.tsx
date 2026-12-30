"use client";

import { useMemo, useState } from "react";
import { Check, Minus, Plus, SlidersHorizontal } from "lucide-react";
import { useAuth } from "@/lib/AuthProvider";
import { useKitchen } from "@/lib/KitchenProvider";
import { type CookedItem, cookStep, cookedItems, extraItem, takeFrom } from "@/lib/cook";
import { todayISO } from "@/lib/dates";
import { logCooked } from "@/lib/db";
import { changeMeal, dropMeal, planMeal } from "@/lib/extras";
import { readYield } from "@/lib/measures";
import { type Recipe, checkRecipe } from "@/lib/recipes";
import type { Unit } from "@/lib/types";
import { fmtNum } from "@/lib/units";
import ProductCombobox from "./ProductCombobox";
import { ServingsStepper } from "./recipes";
import { CategoryTile } from "./ui";
import Sheet from "./Sheet";

const say = (n: number, unit: Unit) => (unit === "count" ? fmtNum(n) : `${unit === "lb" || unit === "kg" || unit === "l" ? Math.round(n * 100) / 100 : fmtNum(n)} ${unit}`);
/** Needs a number from the person: weighed food the recipe only counts, like "2 chicken breasts". */
const mustAsk = (i: CookedItem) => !i.known && i.unit !== "count";

/** Asks whether everything was used, lets it be adjusted, then updates the kitchen. */
export default function CookedSheet({ recipe, times: t0, mealId, onClose, onDone }: { recipe: Recipe; times: number; mealId?: string | null; onClose: () => void; onDone?: () => void }) {
  const { user } = useAuth();
  const k = useKitchen();
  const [times, setTimes] = useState(t0);
  const [step, setStep] = useState<"ask" | "adjust">("ask");
  const [rows, setRows] = useState<CookedItem[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const items = useMemo(() => cookedItems(checkRecipe(recipe, k.view, times), k.packages), [recipe, k.view, k.packages, times]);
  const out = items.filter((i) => i.used > 0);
  const stays = items.filter((i) => i.used === 0 && !mustAsk(i));
  const ask = items.filter(mustAsk);
  // The planned meal this was, if any: the one it was opened from, or today's.
  const meal = k.extras.meals.find((m) => m.id === mealId) ?? k.extras.meals.find((m) => m.recipe_id === recipe.id && m.planned_for === todayISO() && !m.cooked_at);

  async function finish(list: CookedItem[]) {
    if (busy) return;
    setBusy(true);
    try {
      const used = list.filter((i) => i.used > 0);
      const takes = used.flatMap((i) => takeFrom(k.packages, i.product, i.used, i.unit).map((t) => ({ ...t, product: i.product })));
      const undo = await logCooked(takes, user?.id ?? null);
      // Cooked without being planned: it goes on today, so the plan and Choose for me know about it.
      const planned = k.extras.planReady;
      const cookedId = meal ? meal.id : planned ? await planMeal(recipe.household_id, recipe.id, todayISO(), times, user?.id ?? null) : null;
      const cooked_at = new Date().toISOString();
      if (cookedId) await changeMeal(cookedId, { cooked_at });
      await k.reload();
      k.toast(used.length ? `Kitchen updated: ${used.length} item${used.length === 1 ? "" : "s"} used` : "Marked as cooked", async () => {
        await undo();
        if (meal) await changeMeal(meal.id, { cooked_at: null });
        else if (cookedId) await dropMeal(cookedId);
      });
      onClose();
      onDone?.();
    } catch {
      k.toast("That didn’t save, so nothing was taken out. Try again.");
      setBusy(false);
    }
  }
  const adjust = () => {
    setRows([...ask, ...out, ...stays]);
    setStep("adjust");
  };
  const set = (id: string, used: number) => setRows((r) => r.map((x) => (x.product.id === id ? { ...x, used: Math.max(0, Math.min(x.have, Math.round(used * 100) / 100)) } : x)));

  if (step === "ask")
    return (
      <Sheet
        title="Did you use everything?"
        onClose={onClose}
        footer={
          <div className="flex flex-col gap-2">
            <button type="button" disabled={busy} onClick={() => (ask.length ? adjust() : finish(items))} className="btn-primary h-[54px] text-base">
              <Check size={20} strokeWidth={2.6} aria-hidden />
              {busy ? "Updating your kitchen…" : "Yes, all of it"}
            </button>
            <button type="button" disabled={busy} onClick={adjust} className="btn-ghost h-[52px] gap-2 rounded-2xl text-base font-bold">
              <SlidersHorizontal size={18} aria-hidden />
              No, let me adjust
            </button>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <span className="lbl">How much you made</span>
            <ServingsStepper y={readYield(recipe.servings)} times={times} onChange={setTimes} />
          </div>
          {out.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="lbl">Comes out of your kitchen</span>
              <ul className="card m-0 list-none overflow-hidden p-0">
                {out.map((i, n) => (
                  <li key={i.product.id} className={`flex min-h-[48px] items-center justify-between gap-3 px-4 ${n ? "border-t border-divider" : ""}`}>
                    <span className="min-w-0 truncate text-[15px] font-semibold">{i.product.name}</span>
                    <span className="flex-none text-[15px] font-bold">{say(i.used, i.unit)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {ask.length > 0 && <p className="m-0 text-sm leading-relaxed text-muted">The recipe gives no weight for {names(ask)}, so I’ll ask how much you used.</p>}
          {stays.length > 0 && <p className="m-0 text-sm leading-relaxed text-muted">{names(stays)} stay{stays.length === 1 ? "s" : ""} on your shelf, since the recipe only uses part. If something is finished, tap No and adjust it.</p>}
          {items.length === 0 && <p className="m-0 text-[15px] leading-relaxed text-muted">None of these ingredients are logged in your kitchen, so nothing comes out. Tap No to pick something you used.</p>}
        </div>
      </Sheet>
    );

  const missing = rows.some((r) => mustAsk(r) && r.used === 0);
  return (
    <Sheet
      title="What did you use?"
      onClose={onClose}
      footer={
        <button type="button" disabled={busy} onClick={() => finish(rows)} className="btn-primary h-[54px] w-full text-base">
          {busy ? "Updating your kitchen…" : "Update my kitchen"}
        </button>
      }
    >
      <div className="flex flex-col gap-2.5">
        <p className="m-0 text-sm text-muted">{missing ? "Set how much you used. Anything at 0 stays in your kitchen." : "Change any amount. Anything at 0 stays in your kitchen."}</p>
        {rows.map((r) => (
          <div key={r.product.id} className="card flex flex-col gap-2 p-3">
            <div className="flex items-center gap-3">
              <CategoryTile category={r.product.category} size={40} radius={13} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-[15px] font-bold leading-snug">{r.product.name}</span>
                <span className="truncate text-xs text-muted">{r.asked}</span>
              </span>
              <span className="flex flex-none items-center rounded-[14px] bg-chip">
                <button type="button" aria-label={`Less ${r.product.name}`} disabled={r.used <= 0} onClick={() => set(r.product.id, r.used - cookStep(r.unit))} className="flex h-11 w-10 items-center justify-center disabled:opacity-35">
                  <Minus size={18} strokeWidth={2.6} aria-hidden />
                </button>
                <span aria-live="polite" className="min-w-[52px] text-center text-[15px] font-bold">
                  {say(r.used, r.unit)}
                </span>
                <button type="button" aria-label={`More ${r.product.name}`} disabled={r.used >= r.have} onClick={() => set(r.product.id, r.used + cookStep(r.unit))} className="flex h-11 w-10 items-center justify-center disabled:opacity-35">
                  <Plus size={18} strokeWidth={2.6} aria-hidden />
                </button>
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" aria-pressed={r.used === 0} onClick={() => set(r.product.id, 0)} className="chip h-11 text-sm">
                Didn’t use
              </button>
              <button type="button" aria-pressed={r.used === r.have} onClick={() => set(r.product.id, r.have)} className="chip h-11 text-sm">
                Finished it ({say(r.have, r.unit)})
              </button>
            </div>
          </div>
        ))}
        <span className="lbl mt-2">Used something else?</span>
        <ProductCombobox
          id="cooked-extra"
          value={q}
          onChange={setQ}
          chosenId={null}
          placeholder="Search your products…"
          compact
          onPick={(p) => {
            setQ("");
            if (rows.some((r) => r.product.id === p.id)) return;
            const x = extraItem(p, k.packages);
            if (x) setRows([...rows, x]);
            else k.toast(`${p.name} isn’t in your kitchen right now`);
          }}
        />
      </div>
    </Sheet>
  );
}

function names(list: CookedItem[]) {
  const n = list.map((i) => i.product.name);
  return n.length < 2 ? n.join("") : `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}`;
}
