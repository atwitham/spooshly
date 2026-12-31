"use client";

import { useState } from "react";
import { useAddIngredients } from "./recipes";
import { showFractions } from "@/lib/ingredients";
import type { IngredientStatus } from "@/lib/recipes";
import { shopRows, showRow } from "@/lib/shopName";
import { useMeasures } from "@/lib/useMeasures";
import Sheet from "./Sheet";

/** One shopping list for every meal on the plan, minus what's in the kitchen. */
export default function ShopSheet({ items, meals, onClose }: { items: IngredientStatus[]; meals: number; onClose: () => void }) {
  const add = useAddIngredients();
  const { measures } = useMeasures();
  const [off, setOff] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const chosen = items.filter((_, i) => !off.includes(i));
  const rows = items.map((it) => {
    const r = shopRows([it])[0];
    return showRow({ item_name: r.title, quantity_text: r.quantityText }, measures);
  });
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
          Add {shopRows(chosen).length} to my list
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
              <span className="text-[15px] font-bold leading-snug">{rows[i].title}</span>
              <span className="text-[13px] leading-snug text-muted">{[showFractions(rows[i].small), it.status === "low" ? it.detail : null].filter(Boolean).join(" · ")}</span>
            </span>
          </label>
        ))}
      </div>
    </Sheet>
  );
}
