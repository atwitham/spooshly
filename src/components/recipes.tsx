"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, ChefHat, Clock, Plus } from "lucide-react";
import { useAuth } from "@/lib/AuthProvider";
import { useKitchen } from "@/lib/KitchenProvider";
import { addToList } from "@/lib/db";
import { createCookbook } from "@/lib/extras";
import { guessCategory, titleCase } from "@/lib/match";
import { type Cookbook, type IngredientStatus, type Recipe, type RecipeMatch, fmtMinutes, listLabel } from "@/lib/recipes";
import { StatusChip } from "./ui";
import Sheet from "./Sheet";

export const BOOK_COLORS: Record<string, { tint: string; ink: string; label: string }> = {
  green: { tint: "#E3F5E8", ink: "#0F5A2C", label: "Green" },
  yellow: { tint: "#FFF0CC", ink: "#8A5A06", label: "Yellow" },
  coral: { tint: "#FFE4DA", ink: "#A8380A", label: "Coral" },
  blue: { tint: "#E0F0FF", ink: "#1D57B0", label: "Blue" },
  purple: { tint: "#EDE7FF", ink: "#6D28D9", label: "Purple" },
};
export const bookColor = (c: string) => BOOK_COLORS[c] ?? BOOK_COLORS.green;

/** Recipe photo, or a quiet placeholder when there isn't one or it won't load. */
export function RecipePhoto({ recipe, className }: { recipe: Pick<Recipe, "image_url" | "title">; className: string }) {
  const [bad, setBad] = useState(false);
  if (!recipe.image_url || bad)
    return (
      <span className={`flex items-center justify-center bg-primary-tint text-primary ${className}`} aria-hidden>
        <ChefHat size={26} strokeWidth={1.8} />
      </span>
    );
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={recipe.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} className={`bg-soft object-cover ${className}`} />;
}

export function RecipeRow({ match }: { match: RecipeMatch }) {
  const { recipe } = match;
  const time = fmtMinutes(recipe.total_minutes);
  return (
    <Link href={`/recipes/${recipe.id}`} className="card flex items-center gap-3 p-2.5">
      <RecipePhoto recipe={recipe} className="h-[74px] w-[74px] flex-none rounded-2xl" />
      <span className="flex min-w-0 flex-1 flex-col gap-1.5 pr-1">
        <span className="line-clamp-2 text-base font-bold leading-tight">{recipe.title}</span>
        <span className="flex flex-wrap items-center gap-1.5">
          {recipe.ingredients.length > 0 && <StatusChip tone={match.ready ? "ok" : match.need.length <= 3 ? "warn" : "soft"}>{match.label}</StatusChip>}
          {time && (
            <span className="inline-flex items-center gap-1 text-xs text-muted">
              <Clock size={13} aria-hidden />
              {time}
            </span>
          )}
        </span>
        {match.useSoon.length > 0 && <span className="truncate text-xs font-semibold text-warn-ink">Uses up {match.useSoon.map((p) => p.name).join(", ")}</span>}
      </span>
    </Link>
  );
}

/** Adds missing ingredients to the shopping list, skipping ones already on it. */
export function useAddIngredients() {
  const { householdId, user } = useAuth();
  const k = useKitchen();
  return async (items: IngredientStatus[]) => {
    if (!householdId) return 0;
    let n = 0;
    for (const i of items) {
      if (i.onList) continue;
      const name = i.product?.name ?? titleCase(i.ingredient.name.replace(/,.*$/, ""));
      await addToList(
        householdId,
        { name, category: i.product?.category ?? guessCategory(i.ingredient.name), productId: i.product?.id ?? null, quantityText: listLabel(i.ingredient), source: "recipe" },
        user?.id ?? null
      );
      n++;
    }
    await k.reload();
    k.toast(n === 0 ? "Already on your list" : `Added ${n} item${n === 1 ? "" : "s"} to your list`);
    return n;
  };
}

/** Name + color form used to make a cookbook. */
export function CookbookForm({ initial, busy, onSave, cta }: { initial?: Pick<Cookbook, "name" | "color">; busy: boolean; onSave: (name: string, color: string) => void; cta: string }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [color, setColor] = useState(initial?.color ?? "green");
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onSave(name, color);
      }}
    >
      <label className="flex flex-col gap-1.5">
        <span className="lbl">Cookbook name</span>
        <input className="fld" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Weeknight dinners" autoFocus />
      </label>
      <div role="radiogroup" aria-label="Color" className="flex gap-2.5">
        {Object.entries(BOOK_COLORS).map(([key, c]) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={color === key}
            aria-label={c.label}
            onClick={() => setColor(key)}
            className="flex h-11 w-11 items-center justify-center rounded-2xl"
            style={{ background: c.tint, color: c.ink, boxShadow: color === key ? `0 0 0 2px ${c.ink}` : undefined }}
          >
            {color === key && <Check size={18} strokeWidth={3} aria-hidden />}
          </button>
        ))}
      </div>
      <button type="submit" disabled={busy || !name.trim()} className="btn-primary h-[52px] text-base">
        {cta}
      </button>
    </form>
  );
}

/** Tick which cookbooks a recipe belongs to, or make a new one on the spot. */
export function CookbookPicker({ selected, onChange }: { selected: string[]; onChange: (ids: string[]) => void }) {
  const { householdId } = useAuth();
  const k = useKitchen();
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  return (
    <div className="flex flex-wrap gap-2">
      {k.extras.cookbooks.map((b) => {
        const on = selected.includes(b.id);
        const c = bookColor(b.color);
        return (
          <button
            key={b.id}
            type="button"
            aria-pressed={on}
            onClick={() => toggle(b.id)}
            className="flex h-11 items-center gap-1.5 rounded-full px-4 text-[15px] font-bold"
            style={on ? { background: c.ink, color: "#fff" } : { background: c.tint, color: c.ink }}
          >
            {on && <Check size={16} strokeWidth={3} aria-hidden />}
            {b.name}
          </button>
        );
      })}
      <button type="button" onClick={() => setCreating(true)} className="flex h-11 items-center gap-1.5 rounded-full border-2 border-dashed border-[#CBD5CC] px-4 text-[15px] font-bold text-primary">
        <Plus size={16} strokeWidth={2.6} aria-hidden />
        New cookbook
      </button>
      {creating && (
        <Sheet title="New cookbook" onClose={() => setCreating(false)}>
          <CookbookForm
            busy={busy}
            cta="Create cookbook"
            onSave={async (name, color) => {
              if (!householdId) return;
              setBusy(true);
              try {
                const id = await createCookbook(householdId, name, color);
                await k.reload();
                onChange([...selected, id]);
                setCreating(false);
              } catch {
                k.toast("Couldn’t create that cookbook. Try again.");
              } finally {
                setBusy(false);
              }
            }}
          />
        </Sheet>
      )}
    </div>
  );
}
