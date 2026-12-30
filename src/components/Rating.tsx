"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import type { Recipe } from "@/lib/recipes";
import { HOUSE_STAPLE, type Stars, isStaple, rate } from "@/lib/staple";

/** Five stars, then a sixth that makes the recipe a house staple. */
export function Rating({ recipe, onRate }: { recipe: Stars; onRate: (next: Stars, said?: string) => void }) {
  const staple = isStaple(recipe);
  const value = staple ? 5 : recipe.rating ?? 0;
  // Counts the times it's switched on here, so the burst plays on a tap and not when the page opens.
  const [burst, setBurst] = useState(0);
  return (
    <div role="group" aria-label="Your rating" className="-ml-2 flex flex-wrap items-center gap-y-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" aria-label={`${n} star${n === 1 ? "" : "s"}`} aria-pressed={!staple && value === n} onClick={() => onRate(rate(recipe, n))} className="flex h-11 w-[38px] items-center justify-center">
          <Star size={26} strokeWidth={1.8} aria-hidden className={n <= value ? "fill-[#F5A524] text-[#F5A524]" : "text-[#A9B5AC]"} />
        </button>
      ))}
      <button
        type="button"
        aria-pressed={staple}
        onClick={() => {
          if (!staple) setBurst(burst + 1);
          onRate(rate(recipe, 6), staple ? undefined : `${recipe.rating === 5 ? "Now" : "Five stars, and now"} a ${HOUSE_STAPLE}`);
        }}
        className="ml-1.5 flex h-11 items-center"
      >
        <span
          key={burst}
          className={`relative flex h-[34px] items-center gap-1.5 whitespace-nowrap rounded-full pl-2.5 pr-3 text-[13px] font-extrabold ${
            staple ? `bg-ink text-accent ${burst ? "staple-pop" : ""}` : "border-[1.5px] border-dashed border-[#A9B5AC] text-muted"
          }`}
        >
          <Star size={17} strokeWidth={2.2} aria-hidden className={staple ? "fill-current" : ""} />
          {HOUSE_STAPLE}
          {staple && burst > 0 && (
            <span aria-hidden className="staple-burst">
              {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                <Star key={i} size={12} className="fill-[#F5A524] text-[#F5A524]" style={{ "--a": `${i * 51}deg` } as React.CSSProperties} />
              ))}
            </span>
          )}
        </span>
      </button>
    </div>
  );
}

/** The rating in a recipe list. */
export function RatingBadge({ recipe }: { recipe: Pick<Recipe, "rating" | "tags"> }) {
  if (isStaple(recipe))
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-ink px-2 py-0.5 text-xs font-extrabold text-accent">
        <Star size={12} className="fill-current" aria-hidden />
        {HOUSE_STAPLE}
      </span>
    );
  if (!recipe.rating) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs font-bold text-warn-ink" aria-label={`Rated ${recipe.rating} out of 5`}>
      <Star size={13} className="fill-current" aria-hidden />
      {recipe.rating}
    </span>
  );
}
