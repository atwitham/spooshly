"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { BookOpen, Link2, Plus, Search, SlidersHorizontal, X } from "lucide-react";
import { useAuth } from "@/lib/AuthProvider";
import { useKitchen } from "@/lib/KitchenProvider";
import { createCookbook } from "@/lib/extras";
import { saveSettings } from "@/lib/db";
import { tokens } from "@/lib/normalize";
import { rankRecipes, type RecipeMatch } from "@/lib/recipes";
import { Segmented, Spinner } from "@/components/ui";
import { CookbookForm, RecipeRow, bookColor } from "@/components/recipes";
import DatabaseStep from "@/components/DatabaseStep";
import Sheet from "@/components/Sheet";

type View = "make" | "all";

export default function RecipesPage() {
  const { householdId } = useAuth();
  const k = useKitchen();
  const [view, setView] = useState<View>("make");
  const [q, setQ] = useState("");
  const [sheet, setSheet] = useState<"book" | "staples" | null>(null);
  const [busy, setBusy] = useState(false);
  const { recipes, cookbooks, entries, ready } = k.extras;

  const ranked = useMemo(() => rankRecipes(recipes, k.view), [recipes, k.view]);
  const checked = useMemo(() => {
    const m = new Map(ranked.map((r) => [r.recipe.id, r]));
    // Newest first; recipes with no ingredients still show here.
    return [...recipes]
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
      .map((r): RecipeMatch => m.get(r.id) ?? { recipe: r, items: [], need: [], useSoon: [], ready: false, label: "No ingredients yet" });
  }, [recipes, ranked]);

  const words = tokens(q);
  const hits = (list: RecipeMatch[]) =>
    words.length === 0
      ? list
      : list.filter((m) => {
          const hay = tokens(`${m.recipe.title} ${m.recipe.ingredients.map((i) => i.name).join(" ")}`);
          return words.every((w) => hay.some((h) => h.startsWith(w)));
        });

  const readyNow = hits(ranked.filter((r) => r.ready));
  const almost = hits(ranked.filter((r) => !r.ready && r.need.length <= 3));
  const more = hits(ranked.filter((r) => !r.ready && r.need.length > 3));

  return (
    <div className="mx-auto max-w-[560px]">
      <header className="flex items-center justify-between px-5 pb-1.5 pt-[18px]">
        <h1 className="d m-0 text-[30px] font-extrabold">Recipes</h1>
        {ready && (
          <Link href="/recipes/new" className="btn-primary h-11 rounded-[14px] px-4 text-[15px]">
            <Plus size={18} strokeWidth={2.6} aria-hidden />
            Add recipe
          </Link>
        )}
      </header>

      <main className="flex flex-col gap-5 px-5 pt-3">
        {!k.ready ? (
          <Spinner />
        ) : !ready ? (
          <DatabaseStep what="The recipe box" />
        ) : recipes.length === 0 ? (
          <div className="flex flex-col gap-3 rounded-[26px] bg-primary-tint p-5">
            <h2 className="d m-0 text-xl font-extrabold">Save your first recipe</h2>
            <p className="m-0 text-[15px] leading-relaxed text-[#2E4A3B]">Paste a link and Splooshly keeps the ingredients, the steps and the original link. Then it shows what you can make with what’s in your kitchen.</p>
            <Link href="/recipes/new" className="btn-primary h-[52px] text-base">
              <Link2 size={20} aria-hidden />
              Paste a recipe link
            </Link>
          </div>
        ) : (
          <>
            <section aria-labelledby="books-h" className="flex flex-col gap-2.5">
              <h2 id="books-h" className="eyebrow">
                Cookbooks
              </h2>
              <div className="-mx-5 flex gap-2.5 overflow-x-auto px-5 pb-1">
                {cookbooks.map((b) => {
                  const n = entries.filter((e) => e.cookbook_id === b.id).length;
                  const c = bookColor(b.color);
                  return (
                    <Link key={b.id} href={`/recipes/cookbook/${b.id}`} className="flex h-[104px] w-[134px] flex-none flex-col justify-between rounded-[22px] p-3.5" style={{ background: c.tint, color: c.ink }}>
                      <BookOpen size={22} strokeWidth={1.9} aria-hidden />
                      <span className="flex flex-col">
                        <span className="d line-clamp-2 text-[15px] font-extrabold leading-tight">{b.name}</span>
                        <span className="text-xs font-semibold">
                          {n} recipe{n === 1 ? "" : "s"}
                        </span>
                      </span>
                    </Link>
                  );
                })}
                <button type="button" onClick={() => setSheet("book")} className="flex h-[104px] w-[134px] flex-none flex-col items-start justify-between rounded-[22px] border-2 border-dashed border-[#CBD5CC] p-3.5 text-left text-primary">
                  <Plus size={22} strokeWidth={2.4} aria-hidden />
                  <span className="d text-[15px] font-extrabold leading-tight">New cookbook</span>
                </button>
              </div>
            </section>

            <label className="card flex h-[52px] items-center gap-2.5 !rounded-[18px] px-4 text-muted">
              <Search size={20} strokeWidth={1.9} aria-hidden />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search recipes or ingredients…" aria-label="Search recipes" autoComplete="off" className="min-w-0 flex-1 border-0 bg-transparent text-base text-ink outline-none placeholder:text-muted" />
              {q && (
                <button type="button" aria-label="Clear search" onClick={() => setQ("")} className="flex h-10 w-10 items-center justify-center rounded-xl bg-chip">
                  <X size={18} aria-hidden />
                </button>
              )}
            </label>

            <Segmented<View>
              label="Show"
              value={view}
              onChange={setView}
              options={[
                { value: "make", label: "What can I make?" },
                { value: "all", label: `All recipes · ${recipes.length}` },
              ]}
            />

            {view === "make" ? (
              <>
                <Group title="Ready to make" list={readyNow} />
                <Group title="Almost there" list={almost} />
                <Group title="Needs a shop" list={more} />
                {readyNow.length + almost.length + more.length === 0 && <p className="text-center text-sm text-muted">{q ? `Nothing matches “${q}”.` : "Your saved recipes have no ingredients yet."}</p>}
                <button type="button" onClick={() => setSheet("staples")} className="btn-ghost h-12 gap-2 rounded-2xl text-[15px]">
                  <SlidersHorizontal size={18} aria-hidden />
                  Staples you always have · {k.view.staples.length}
                </button>
              </>
            ) : (
              <section className="flex flex-col gap-2.5">
                {hits(checked).map((m) => (
                  <RecipeRow key={m.recipe.id} match={m} />
                ))}
                {hits(checked).length === 0 && <p className="text-center text-sm text-muted">Nothing matches “{q}”.</p>}
              </section>
            )}
          </>
        )}
      </main>

      {sheet === "book" && (
        <Sheet title="New cookbook" onClose={() => setSheet(null)}>
          <CookbookForm
            busy={busy}
            cta="Create cookbook"
            onSave={async (name, color) => {
              if (!householdId) return;
              setBusy(true);
              try {
                await createCookbook(householdId, name, color);
                await k.reload();
                setSheet(null);
              } catch {
                k.toast("Couldn’t create that cookbook. Try again.");
              } finally {
                setBusy(false);
              }
            }}
          />
        </Sheet>
      )}
      {sheet === "staples" && <StaplesSheet onClose={() => setSheet(null)} />}
    </div>
  );

}

function Group({ title, list }: { title: string; list: RecipeMatch[] }) {
  if (list.length === 0) return null;
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="eyebrow">
        {title} · {list.length}
      </h2>
      {list.map((m) => (
        <RecipeRow key={m.recipe.id} match={m} />
      ))}
    </section>
  );
}

function StaplesSheet({ onClose }: { onClose: () => void }) {
  const { householdId } = useAuth();
  const k = useKitchen();
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState(k.view.staples);
  const [text, setText] = useState("");
  const add = () => {
    const t = text.trim().toLowerCase();
    if (t && !list.includes(t)) setList([...list, t]);
    setText("");
  };
  return (
    <Sheet
      title="Staples"
      onClose={onClose}
      footer={
        <button
          type="button"
          disabled={busy}
          className="btn-primary h-[52px] w-full text-base"
          onClick={async () => {
            if (!householdId) return;
            const t = text.trim().toLowerCase();
            setBusy(true);
            try {
              await saveSettings({ ...k.settings, household_id: householdId, staples: t && !list.includes(t) ? [...list, t] : list });
              await k.reload();
              onClose();
            } catch {
              k.toast("Couldn’t save. Try again.");
            } finally {
              setBusy(false);
            }
          }}
        >
          Save staples
        </button>
      }
    >
      <p className="m-0 mb-3 text-sm leading-relaxed text-muted">Recipes never count these as missing, even when they aren’t logged in your kitchen.</p>
      <div className="mb-3 flex flex-wrap gap-2">
        {list.map((s) => (
          <button key={s} type="button" aria-label={`Remove ${s}`} onClick={() => setList(list.filter((x) => x !== s))} className="flex h-11 items-center gap-1.5 rounded-full bg-surface px-4 text-[15px] font-bold shadow-soft">
            {s}
            <X size={16} className="text-muted" aria-hidden />
          </button>
        ))}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input className="fld" aria-label="Add a staple" placeholder="Olive oil" value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="btn-ghost h-[54px] flex-none rounded-2xl px-5 font-bold">
          Add
        </button>
      </form>
    </Sheet>
  );
}
