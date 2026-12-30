"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ClipboardPaste, Link2, PencilLine } from "lucide-react";
import { useAuth } from "@/lib/AuthProvider";
import { useKitchen } from "@/lib/KitchenProvider";
import { api } from "@/lib/api";
import { createRecipe, type RecipeInput } from "@/lib/extras";
import { type ImportedRecipe, recipeFromText } from "@/lib/recipeImport";
import { sameTitle, savedFrom } from "@/lib/links";
import type { Recipe } from "@/lib/recipes";
import { FullScreen, Spinner } from "@/components/ui";
import DatabaseStep from "@/components/DatabaseStep";
import { RecipePhoto } from "@/components/recipes";
import RecipeEditor from "@/components/RecipeEditor";

const BLANK: RecipeInput = { title: "", source_url: null, image_url: null, servings: null, total_minutes: null, ingredients: [], steps: [], notes: null };

function NewRecipe() {
  const router = useRouter();
  const params = useSearchParams();
  const { householdId, user } = useAuth();
  const k = useKitchen();
  const [draft, setDraft] = useState<{ title: string; recipe: RecipeInput } | null>(null);
  const [url, setUrl] = useState(params.get("url") ?? "");
  const [text, setText] = useState("");
  const [showText, setShowText] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // A video page can have a picture even when the recipe has to be pasted in.
  const [picture, setPicture] = useState<{ url: string; images: string[] } | null>(null);
  // Already saved: open that one, or carry on with `go`.
  const [saved, setSaved] = useState<{ recipe: Recipe; sameLink: boolean; go: () => void } | null>(null);
  const book = params.get("cookbook");

  function check(recipe: RecipeInput) {
    const go = () => (setSaved(null), setDraft({ title: "Check the recipe", recipe }));
    const byLink = savedFrom(recipe.source_url, k.extras.recipes);
    const same = byLink ?? (recipe.title === "Untitled recipe" ? undefined : k.extras.recipes.find((r) => sameTitle(r.title, recipe.title)));
    if (same) setSaved({ recipe: same, sameLink: !!byLink, go });
    else go();
  }

  async function importLink(anyway = false) {
    if (busy) return;
    if (!url.trim()) return setErr("Paste a link first.");
    const same = anyway ? null : savedFrom(url, k.extras.recipes);
    setSaved(same && { recipe: same, sameLink: true, go: () => importLink(true) });
    if (same) return setErr(null);
    setBusy(true);
    setErr(null);
    const r = await api<{ recipe: ImportedRecipe }>("/api/recipe", { body: { url } });
    setBusy(false);
    if (r.ok) {
      const recipe = { ...r.data.recipe, notes: null };
      return anyway ? setDraft({ title: "Check the recipe", recipe }) : check(recipe);
    }
    setErr(r.caption ? "The recipe isn’t laid out clearly in that caption. Here it is, so you can tidy it up." : r.error);
    if (r.caption) setText(r.caption);
    setPicture(r.images?.length ? { url, images: r.images } : null);
    if (r.code && r.code !== "bad_url" && r.code !== "not_found") setShowText(true);
  }

  function importText() {
    const r = recipeFromText(text);
    if (!r) return setErr("I couldn’t find ingredients in that text. Make sure it includes the ingredient list, or type the recipe in yourself.");
    let source: string | null = null;
    try {
      source = url.trim() ? new URL(/^https?:/i.test(url.trim()) ? url.trim() : `https://${url.trim()}`).toString() : null;
    } catch {
      /* no usable link */
    }
    setErr(null);
    const images = source && picture?.url === url ? picture.images : [];
    check({ ...r, source_url: source, image_url: images[0] ?? null, images, notes: null });
  }

  if (draft)
    return (
      <RecipeEditor
        title={draft.title}
        initial={{ recipe: draft.recipe, cookbookIds: book && k.extras.cookbooks.some((b) => b.id === book) ? [book] : [] }}
        saveLabel="Save recipe"
        askForPhoto
        onCancel={() => setDraft(null)}
        onSave={async ({ recipe, cookbookIds }) => {
          if (!householdId) return;
          const id = await createRecipe(householdId, recipe, cookbookIds, user?.id ?? null, k.extras.planReady);
          await k.reload();
          k.toast("Recipe saved");
          router.replace(`/recipes/${id}`);
        }}
      />
    );

  const header = (
    <header className="flex items-center justify-between px-4 pb-2 pt-3.5">
      <button type="button" onClick={() => router.back()} className="btn-ghost h-11 px-3.5 text-[15px]">
        Cancel
      </button>
      <h1 className="d m-0 text-[19px] font-extrabold">Add recipe</h1>
      <span className="w-[76px]" />
    </header>
  );

  return (
    <FullScreen header={header}>
      <div className="flex flex-col gap-4 px-5 pb-8 pt-3">
        {!k.ready ? (
          <Spinner />
        ) : !k.extras.ready ? (
          <DatabaseStep what="The recipe box" />
        ) : (
          <>
            <form
              className="flex flex-col gap-3 rounded-[26px] bg-primary-tint p-[18px]"
              onSubmit={(e) => {
                e.preventDefault();
                importLink();
              }}
            >
              <label className="flex flex-col gap-2">
                <span className="d flex items-center gap-2 text-lg font-extrabold">
                  <Link2 size={20} aria-hidden />
                  Paste a link
                </span>
                <input className="fld" type="url" inputMode="url" autoCapitalize="none" autoCorrect="off" enterKeyHint="go" placeholder="https://" value={url} onChange={(e) => (setUrl(e.target.value), setSaved(null))} />
              </label>
              <button type="submit" disabled={busy} className="btn-primary h-[52px] text-base">
                {busy ? "Reading the page…" : "Get recipe"}
              </button>
              <p className="m-0 text-[13px] leading-snug text-[#2E4A3B]">Works with most recipe websites. The link is saved with the recipe.</p>
            </form>

            {err && (
              <p role="alert" className="m-0 rounded-2xl bg-warn-tint px-4 py-3 text-sm font-semibold leading-snug text-warn-ink">
                {err}
              </p>
            )}

            {saved && (
              <div role="status" className="card flex flex-col gap-3 p-4">
                <div className="flex items-center gap-3">
                  <RecipePhoto recipe={saved.recipe} className="h-[74px] w-[74px] flex-none rounded-2xl" />
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="text-[13px] font-semibold text-muted">{saved.sameLink ? "You already have this one" : "You have one by this name"}</span>
                    <span className="text-base font-bold leading-tight">{saved.recipe.title}</span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Link href={`/recipes/${saved.recipe.id}`} className="btn-primary h-12 rounded-[14px] text-[15px]">
                    Open it
                  </Link>
                  <button type="button" onClick={saved.go} className="btn-ghost h-12 rounded-[14px] text-[15px]">
                    Add it anyway
                  </button>
                </div>
              </div>
            )}

            {showText ? (
              <div className="card flex flex-col gap-3 p-[18px]">
                <label className="flex flex-col gap-2">
                  <span className="d flex items-center gap-2 text-lg font-extrabold">
                    <ClipboardPaste size={20} aria-hidden />
                    Paste the text
                  </span>
                  <span className="text-[13px] leading-snug text-muted">Copy the recipe from the page, a caption or a note, ingredients and steps together.</span>
                  <textarea rows={8} className="w-full rounded-2xl border-[1.5px] border-line bg-surface px-3.5 py-3 text-base leading-snug outline-none focus:border-primary" value={text} onChange={(e) => setText(e.target.value)} />
                </label>
                <button type="button" onClick={importText} disabled={!text.trim()} className="btn-primary h-[52px] text-base">
                  Turn into a recipe
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setShowText(true)} className="card flex min-h-[64px] items-center gap-3 px-4 text-left">
                <ClipboardPaste size={22} className="flex-none text-primary" aria-hidden />
                <span className="flex flex-col">
                  <span className="font-bold">Paste recipe text</span>
                  <span className="text-[13px] text-muted">From a caption, message or note</span>
                </span>
              </button>
            )}
            <button type="button" onClick={() => setDraft({ title: "New recipe", recipe: BLANK })} className="card flex min-h-[64px] items-center gap-3 px-4 text-left">
              <PencilLine size={22} className="flex-none text-primary" aria-hidden />
              <span className="flex flex-col">
                <span className="font-bold">Write it yourself</span>
                <span className="text-[13px] text-muted">Family recipes and your own ideas</span>
              </span>
            </button>
          </>
        )}
      </div>
    </FullScreen>
  );
}

export default function NewRecipePage() {
  return (
    <Suspense>
      <NewRecipe />
    </Suspense>
  );
}
