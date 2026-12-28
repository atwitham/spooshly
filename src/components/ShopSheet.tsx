"use client";

import { useState } from "react";
import { useMeasures, useAddIngredients } from "./recipes";
import { type IngredientStatus, listLabel } from "@/lib/recipes";
import { titleCase } from "@/lib/match";
import Sheet from "./Sheet";

/** One shopping list for every meal on the plan, minus what's in the kitchen. */
export default function ShopSheet({ items, meals, onClose }: { items: IngredientStatus[]; meals: number; onClose: () => void }) {
  const add = useAddIngredients();
  const [measures] = useMeasures();
  const [off, setOff] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const chosen = items.filter((_, i) => !off.includes(i));
  return (
    <Sheet
      title="Shop for the week"
      onClose={onClose}
      footer={
        <button
          type="button"
          disabled={busy || chosen.length === 0}
          onClick={async () => {
            setBusy(true);
            try {
              await add(chosen);
              onClose();
            } catch {
              setBusy(false);
            }
          }}
          className="btn-primary h-[54px] w-full text-base"
        >
          Add {chosen.length} to my list
        </button>
      }
    >
      <p className="m-0 mb-3 text-sm leading-relaxed text-muted">
        Everything {meals === 1 ? "this meal needs" : `these ${meals} meals need`} that isn’t in your kitchen or on your list. Untick what you don’t want.
      </p>
      <div className="card overflow-hidden py-1">
        {items.map((it, i) => (
          <label key={i} className="flex min-h-[54px] cursor-pointer items-center gap-3 px-4 py-1.5">
            <input type="checkbox" className="m-0 h-6 w-6 flex-none accent-primary" checked={!off.includes(i)} onChange={() => setOff((o) => (o.includes(i) ? o.filter((x) => x !== i) : [...o, i]))} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[15px] font-bold leading-snug">{it.product?.name ?? titleCase(it.ingredient.name.replace(/,.*$/, ""))}</span>
              {it.status === "low" && <span className="text-xs text-muted">{it.detail}</span>}
            </span>
            <span className="flex-none text-sm font-semibold text-muted">{listLabel(it.shortBy ? { ...it.ingredient, qty: it.shortBy } : it.ingredient, measures)}</span>
          </label>
        ))}
      </div>
    </Sheet>
  );
}
