"use client";

import type { Measures } from "@/lib/measures";
import { MEASURES, useMeasures } from "@/lib/useMeasures";
import { Segmented } from "./ui";

const ABOUT: Record<Measures, string> = {
  original: "Amounts stay the way each recipe wrote them.",
  us: "Metric amounts turn into US ones, like ounces and pounds, in recipes and on your list.",
  metric: "US amounts turn into metric ones, like grams and milliliters, in recipes and on your list.",
};

/** Settings › Measurements: one choice for recipes, cook mode and the shopping list. */
export default function Measurements() {
  const { measures, change, problem } = useMeasures();
  return (
    <section aria-labelledby="measures-h" className="flex flex-col gap-2">
      <h2 id="measures-h" className="eyebrow">
        Measurements
      </h2>
      <Segmented<Measures> label="Measurements" value={measures} onChange={change} options={MEASURES} />
      <p className="mx-1 my-0 text-[13px] leading-snug text-muted">
        {ABOUT[measures]}
        {measures !== "original" && " The original amount stays beside it on your list. Cans, cloves, spoons and pinches stay as they are."}
      </p>
      {problem && (
        <p role="alert" className="mx-1 my-0 text-[13px] font-semibold leading-snug text-warn-ink">
          That was saved on this phone only. Check your connection and choose it again.
        </p>
      )}
    </section>
  );
}
