"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, ChefHat, Clock, ListPlus, Minus, Pin, Plus, X } from "lucide-react";
import { BOOK_ICONS, BookIcon } from "./bookIcons";
import { useAuth } from "@/lib/AuthProvider";
import { useKitchen } from "@/lib/KitchenProvider";
import { addToList } from "@/lib/db";
import { createCookbook } from "@/lib/extras";
import { guessCategory, titleCase } from "@/lib/match";
import { type Cookbook, type IngredientStatus, type Recipe, type RecipeMatch, fmtMinutes } from "@/lib/recipes";
import { shopRows } from "@/lib/shopName";
import { type Yield, stepYield, yieldLabel } from "@/lib/measures";
import { cleanTag } from "@/lib/recipeImport";
import { isOurs } from "@/lib/links";
import { SUGGESTED_TAGS, allTags } from "@/lib/recipeFilter";
import { plainTags } from "@/lib/staple";
import { RatingBadge } from "./Rating";
import { StatusChip } from "./ui";
import Sheet from "./Sheet";

export const BOOK_COLORS: Record<string, { tint: string; ink: string; label: string }> = {
  green: { tint: "#E3F5E8", ink: "#0F5A2C", label: "Green" },
  yellow: { tint: "#FFF0CC", ink: "#8A5A06", label: "Yellow" },
  coral: { tint: "#FFE4DA", ink: "#A8380A", label: "Coral" },
  blue: { tint: "#E0F0FF", ink: "#1D57B0", label: "Blue" },
  purple: { tint: "#EDE7FF", ink: "#6D28D9", label: "Purple" },
  red: { tint: "#FFDFDF", ink: "#A81E1E", label: "Red" },
  orange: { tint: "#FFE3C2", ink: "#96450A", label: "Orange" },
  pink: { tint: "#FFE1EF", ink: "#A81860", label: "Pink" },
  teal: { tint: "#D3F3EF", ink: "#0B5E58", label: "Teal" },
  lime: { tint: "#E6F6C2", ink: "#40600A", label: "Lime" },
  navy: { tint: "#DDE3F8", ink: "#27368F", label: "Navy" },
  brown: { tint: "#F0E3D6", ink: "#6B4021", label: "Brown" },
  gray: { tint: "#E4E8E6", ink: "#3B4A43", label: "Gray" },
  ink: { tint: "#0E2318", ink: "#C6F56F", label: "Midnight" },
};
export const bookColor = (c: string) => BOOK_COLORS[c] ?? BOOK_COLORS.green;

/** Tries a photo again when it doesn't load: after a moment, then whenever the phone is back online or the app is reopened. */
function usePhoto(url: string | null) {
  const [tries, setTries] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setTries(0);
    setFailed(false);
  }, [url]);
  useEffect(() => {
    if (!failed) return;
    const again = () => {
      if (document.visibilityState === "hidden") return;
      setTries((n) => n + 1);
      setFailed(false);
    };
    const timer = tries < RETRY_AFTER.length ? setTimeout(again, RETRY_AFTER[tries]) : null;
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [failed, tries]);
  // A new address makes the phone ask again instead of remembering the failure.
  const src = !url || failed ? null : tries && isOurs(url) ? `${url}?again=${tries}` : url;
  return { src, tries, gaveUp: failed && tries >= RETRY_AFTER.length, onError: () => setFailed(true) };
}
const RETRY_AFTER = [1000, 4000, 12000];

/** Recipe photo. A quiet placeholder shows until it arrives, or when there isn't one. */
export function RecipePhoto({ recipe, className, onMissing }: { recipe: Pick<Recipe, "image_url" | "title">; className: string; onMissing?: (missing: boolean) => void }) {
  const p = usePhoto(recipe.image_url);
  const missing = !recipe.image_url || p.gaveUp;
  useEffect(() => onMissing?.(missing), [missing, onMissing]);
  return (
    <span className={`relative flex items-center justify-center overflow-hidden bg-primary-tint text-primary ${className}`} aria-hidden>
      <ChefHat size={26} strokeWidth={1.8} />
      {p.src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={p.tries} src={p.src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={p.onError} className="absolute inset-0 h-full w-full object-cover" />
      )}
    </span>
  );
}

/** A cookbook on the shelf. Its cover is a photo from one of its recipes, or its icon when none has one. */
export function BookTile({ book, count, cover }: { book: Cookbook; count: number; cover: Recipe | null }) {
  const p = usePhoto(cover?.image_url ?? null);
  const c = bookColor(book.color);
  const photo = !!cover?.image_url && !p.gaveUp;
  return (
    <Link href={`/recipes/cookbook/${book.id}`} className="relative flex min-h-[118px] w-[134px] flex-none flex-col justify-between overflow-hidden rounded-[22px]" style={{ background: c.tint, color: c.ink }}>
      {photo ? (
        <span className="relative block h-[92px] w-full flex-none bg-white/50">
          {p.src && (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={p.tries} src={p.src} alt="" referrerPolicy="no-referrer" onError={p.onError} className="absolute inset-0 h-full w-full object-cover" />
          )}
        </span>
      ) : (
        <span className="px-3.5 pt-3.5">
          <BookIcon icon={book.icon} size={26} />
        </span>
      )}
      {photo && (
        <span className="absolute right-2 top-[74px] flex h-9 w-9 items-center justify-center rounded-full" style={{ background: c.tint }}>
          <BookIcon icon={book.icon} size={19} />
        </span>
      )}
      <span className={`flex flex-col px-3.5 pb-3.5 ${photo ? "flex-1 pt-3" : "pt-2.5"}`}>
        <span className={`d line-clamp-2 text-[15px] font-extrabold leading-tight ${photo ? "pr-6" : ""}`}>{book.name}</span>
        <span className="text-xs font-semibold">
          {count} recipe{count === 1 ? "" : "s"}
        </span>
      </span>
    </Link>
  );
}

export function RecipeRow({ match, href }: { match: RecipeMatch; href?: string }) {
  const { recipe } = match;
  const time = fmtMinutes(recipe.total_minutes);
  return (
    <Link href={href ?? `/recipes/${recipe.id}`} className="card flex items-center gap-3 p-2.5">
      <RecipePhoto recipe={recipe} className="h-[74px] w-[74px] flex-none rounded-2xl" />
      <span className="flex min-w-0 flex-1 flex-col gap-1.5 pr-1">
        <span className="line-clamp-2 text-base font-bold leading-tight">
          {recipe.pinned && <Pin size={14} className="mr-1 inline -translate-y-px fill-current text-primary" aria-label="Pinned" />}
          {recipe.title}
        </span>
        <span className="flex flex-wrap items-center gap-1.5">
          {recipe.ingredients.length > 0 && <StatusChip tone={match.ready ? "ok" : match.need.length <= 3 ? "warn" : "soft"}>{match.label}</StatusChip>}
          {time && (
            <span className="inline-flex items-center gap-1 text-xs text-muted">
              <Clock size={13} aria-hidden />
              {time}
            </span>
          )}
          <RatingBadge recipe={recipe} />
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
    const rows = shopRows(items.filter((i) => !i.onList));
    // Amounts are kept in the recipe's own units; the list shows them in the units each person chose.
    for (const { item: i, title, quantityText } of rows)
      await addToList(householdId, { name: title, category: i.product?.category ?? guessCategory(title), productId: i.product?.id ?? null, quantityText, source: "recipe" }, user?.id ?? null);
    const n = rows.length;
    await k.reload();
    k.toast(n === 0 ? "Already on your list" : `Added ${n} item${n === 1 ? "" : "s"} to your list`);
    return n;
  };
}

/** Name + color form used to make a cookbook. */
export function CookbookForm({ initial, busy, onSave, cta }: { initial?: Pick<Cookbook, "name" | "color" | "icon">; busy: boolean; onSave: (name: string, color: string, icon: string | null) => void; cta: string }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [color, setColor] = useState(initial?.color ?? "green");
  const [icon, setIcon] = useState<string | null>(initial?.icon ?? null);
  const { planReady } = useKitchen().extras;
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onSave(name, color, icon);
      }}
    >
      <label className="flex flex-col gap-1.5">
        <span className="lbl">Cookbook name</span>
        <input className="fld" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Weeknight dinners" autoFocus />
      </label>
      <div role="radiogroup" aria-label="Color" className="grid grid-cols-7 gap-2">
        {Object.entries(BOOK_COLORS).map(([key, c]) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={color === key}
            aria-label={c.label}
            onClick={() => setColor(key)}
            className="flex h-11 w-full items-center justify-center rounded-2xl"
            style={{ background: c.tint, color: c.ink, boxShadow: color === key ? `0 0 0 2px ${c.ink}` : undefined }}
          >
            {color === key && <Check size={18} strokeWidth={3} aria-hidden />}
          </button>
        ))}
      </div>
      {planReady &&
        (["Food", "Seasons and holidays"] as const).map((group) => (
          <div key={group} className="flex flex-col gap-2">
            <span className="lbl">{group}</span>
            <div role="radiogroup" aria-label={group} className="grid grid-cols-7 gap-2">
              {BOOK_ICONS.filter((i) => i.group === group).map((i) => {
                const on = (icon ?? "book") === i.key;
                const c = bookColor(color);
                return (
                  <button
                    key={i.key}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={i.label}
                    onClick={() => setIcon(i.key)}
                    className="flex h-11 w-full items-center justify-center rounded-2xl"
                    style={on ? { background: c.tint, color: c.ink, boxShadow: `0 0 0 2px ${c.ink}` } : { background: "#fff" }}
                  >
                    <BookIcon icon={i.key} size={21} />
                  </button>
                );
              })}
            </div>
          </div>
        ))}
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
            {on ? <Check size={16} strokeWidth={3} aria-hidden /> : <BookIcon icon={b.icon} size={16} />}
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
            onSave={async (name, color, icon) => {
              if (!householdId) return;
              setBusy(true);
              try {
                const id = await createCookbook(householdId, name, color, icon);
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

/** Offered wherever a recipe's ingredients arrived as one long line. */
export function RanTogether({ busy, onSplit }: { busy?: boolean; onSplit: () => void }) {
  return (
    <div role="status" className="flex flex-col gap-3 rounded-2xl bg-warn-tint p-4 text-warn-ink">
      <p className="m-0 text-sm font-semibold leading-snug">Some lines hold more than one ingredient. Splooshly can give each its own line.</p>
      <button type="button" disabled={busy} onClick={onSplit} className="btn-primary h-12 gap-2 rounded-[14px] text-[15px]">
        <ListPlus size={19} aria-hidden />
        Split them up
      </button>
    </div>
  );
}

export function ServingsStepper({ y, times, onChange }: { y: Yield; times: number; onChange: (times: number) => void }) {
  const less = stepYield(y, times, -1);
  const more = stepYield(y, times, 1);
  const btn = "flex h-11 w-11 flex-none items-center justify-center rounded-[14px] text-accent disabled:opacity-35";
  return (
    <div role="group" aria-label="Servings" className="flex h-[52px] items-center justify-between rounded-[18px] bg-ink px-1 text-white">
      <button type="button" aria-label="Fewer" disabled={less === null} onClick={() => less !== null && onChange(less)} className={btn}>
        <Minus size={20} strokeWidth={2.6} aria-hidden />
      </button>
      <span aria-live="polite" className="text-[17px] font-bold">
        {yieldLabel(y, times)}
      </span>
      <button type="button" aria-label="More" disabled={more === null} onClick={() => more !== null && onChange(more)} className={btn}>
        <Plus size={20} strokeWidth={2.6} aria-hidden />
      </button>
    </div>
  );
}

/** Tags as toggles: the ones in use, a few suggestions, and room for your own. */
export function TagPicker({ selected, onChange }: { selected: string[]; onChange: (tags: string[]) => void }) {
  const k = useKitchen();
  const [text, setText] = useState("");
  const has = (t: string) => selected.some((x) => x.toLowerCase() === t.toLowerCase());
  const toggle = (t: string) => onChange(has(t) ? selected.filter((x) => x.toLowerCase() !== t.toLowerCase()) : [...selected, t]);
  const offered = Array.from(new Map(plainTags([...selected, ...allTags(k.extras.recipes), ...SUGGESTED_TAGS]).map((t) => [t.toLowerCase(), t])).values()).slice(0, 24);
  const add = () => {
    const t = cleanTag(text);
    if (t && !has(t)) onChange([...selected, t]);
    setText("");
  };
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap gap-2">
        {offered.map((t) => (
          <button key={t} type="button" aria-pressed={has(t)} onClick={() => toggle(t)} className={`flex h-10 items-center gap-1.5 rounded-full px-3.5 text-sm font-bold ${has(t) ? "bg-ink text-white" : "bg-surface text-ink shadow-soft"}`}>
            {t}
            {has(t) && <X size={14} strokeWidth={2.6} aria-hidden />}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          className="fld"
          aria-label="Add your own tag"
          placeholder="Add your own"
          maxLength={28}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={add}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            add();
          }}
        />
        <button type="button" onClick={add} className="btn-ghost h-[54px] flex-none rounded-2xl px-5 font-bold">
          Add
        </button>
      </div>
    </div>
  );
}
