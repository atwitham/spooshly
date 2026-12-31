"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { ChevronRight, ClipboardPaste, Images, Link2, PencilLine, Share } from "lucide-react";
import { useAuth } from "@/lib/AuthProvider";
import { useKitchen } from "@/lib/KitchenProvider";
import { api } from "@/lib/api";
import { createRecipe, type RecipeInput } from "@/lib/extras";
import type { ImportedRecipe } from "@/lib/recipeImport";
import { addPart, captionFromScreens, creatorIn, dishIn, dropParts, isFacebook, searchFor, parseShared, recipeFromCaptionText, recipeSiteIn, takeShared } from "@/lib/sharedRecipe";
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
  /** Asking for the caption, because the link's own page can't be read. */
  const [needsWords, setNeedsWords] = useState(false);
  const [reading, setReading] = useState<number | null>(null);
  const screens = useRef<HTMLInputElement>(null);

  // A recipe sent from another app's share button. Read once the saved recipes are in, so a repeat is noticed.
  const opened = useRef(false);
  const ready = k.ready && k.extras.ready;
  useEffect(() => {
    if (!ready || opened.current) return;
    opened.current = true;
    const shared = parseShared(window.location.hash || takeShared() || "");
    if (!shared) return;
    // So going back or refreshing doesn't bring it in twice.
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    if (shared.link) setUrl(shared.link);
    // A recipe site sent with the same button: its page has the whole recipe, so the picture isn't needed.
    if (shared.link && !isFacebook(shared.link)) return void importLink(false, shared.link);
    setFromShare(true);
    if (shared.text) return void fromScreens(addPart(shared.link, shared.text), shared.link, "");
    importLink(false, shared.link);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  /** What's been read so far, for a caption that takes several screenshots. */
  const heard = useRef<string[]>([]);
  /** Ingredients but no steps: the caption probably goes on below the screenshot. */
  const [fromShare, setFromShare] = useState(false);
  /** The post opened fine but holds no recipe: offer to look for the creator's own page. */
  const [lookFor, setLookFor] = useState<{ dish: string; creator: string | null } | null>(null);
  const [half, setHalf] = useState<{ recipe: ImportedRecipe; link: string } | null>(null);

  /** Makes a recipe out of the words in screenshots, or says what to do next. */
  async function fromScreens(texts: string[], link: string, none: string) {
    const words = captionFromScreens([...heard.current, ...texts]);
    const found = recipeFromCaptionText(words);
    const creator = creatorIn([...heard.current, ...texts]);
    const r = found && { ...found, credit: creator };
    setHalf(null);
    setLookFor(null);
    setNeedsWords(true);
    setShowText(true);
    if (r && r.ingredients.length >= 2) {
      heard.current = [...heard.current, ...texts];
      if (r.steps.length) return dropParts(), fromWords(r, link);
      setErr(null);
      return setHalf({ recipe: r, link });
    }
    // No recipe in the caption, but it may say where the full one is.
    const site = recipeSiteIn(words);
    if (site) {
      setBusy(true);
      const page = await api<{ recipe: ImportedRecipe }>("/api/recipe", { body: { url: site } });
      setBusy(false);
      if (page.ok) return check({ ...page.data.recipe, credit: creator, notes: null });
    }
    if (!none) return dropParts(), setLookFor({ dish: dishIn(words), creator });
    setErr(none);
  }

  function check(recipe: RecipeInput) {
    const go = () => (setSaved(null), setDraft({ title: "Check the recipe", recipe }));
    const byLink = savedFrom(recipe.source_url, k.extras.recipes);
    const same = byLink ?? (recipe.title === "Untitled recipe" ? undefined : k.extras.recipes.find((r) => sameTitle(r.title, recipe.title)));
    if (same) setSaved({ recipe: same, sameLink: !!byLink, go });
    else go();
  }

  async function importLink(anyway = false, link = url) {
    if (busy) return;
    if (!link.trim()) return setErr("Paste a link first.");
    const same = anyway ? null : savedFrom(link, k.extras.recipes);
    setSaved(same && { recipe: same, sameLink: true, go: () => importLink(true, link) });
    if (same) return setErr(null);
    // Facebook doesn't let other apps read its pages, so don't ask it: go straight to the caption.
    if (isFacebook(link)) {
      setErr(null);
      setPicture(null);
      setNeedsWords(true);
      return setShowText(true);
    }
    setBusy(true);
    setErr(null);
    const r = await api<{ recipe: ImportedRecipe }>("/api/recipe", { body: { url: link } });
    setBusy(false);
    if (r.ok) {
      const recipe = { ...r.data.recipe, notes: null };
      return anyway ? setDraft({ title: "Check the recipe", recipe }) : check(recipe);
    }
    setErr(r.caption ? "The recipe isn’t laid out clearly in that caption. Here it is, so you can tidy it up." : r.error);
    if (r.caption) setText(r.caption);
    setPicture(r.images?.length ? { url: link, images: r.images } : null);
    if (r.code && r.code !== "bad_url" && r.code !== "not_found") setShowText(true);
  }

  async function readScreens(files: FileList | null) {
    const list = Array.from(files ?? []);
    if (!list.length || reading !== null) return;
    setErr(null);
    setReading(0);
    try {
      const { readPhotos } = await import("@/lib/ocr");
      const got = await readPhotos(list, setReading);
      const words = captionFromScreens(got.texts);
      if (words && !text.trim() && !recipeFromCaptionText(words) && !half) setText(words);
      await fromScreens(got.texts, url, words ? "I couldn’t find ingredients in that. Here’s what I read, so you can tidy it up, or choose another screenshot." : "I couldn’t read any words in that screenshot. Open the full caption and take another, or paste it instead.");
    } catch {
      setErr("The screenshot reader didn’t start. Check your connection and try again, or paste the caption instead.");
    } finally {
      setReading(null);
    }
  }

  function importText() {
    const r = recipeFromCaptionText(text);
    if (!r) return setErr("I couldn’t find ingredients in that text. Make sure it includes the ingredient list, or type the recipe in yourself.");
    fromWords(r, url);
  }

  /** A recipe read from words, with the link it came from. */
  function fromWords(r: ImportedRecipe, link: string) {
    let source: string | null = null;
    try {
      source = link.trim() ? new URL(/^https?:/i.test(link.trim()) ? link.trim() : `https://${link.trim()}`).toString() : null;
    } catch {
      /* no usable link */
    }
    setErr(null);
    const images = source && picture?.url === link ? picture.images : [];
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
                <input className="fld" type="url" inputMode="url" autoCapitalize="none" autoCorrect="off" enterKeyHint="go" placeholder="https://" value={url} onChange={(e) => (setUrl(e.target.value), setSaved(null), setNeedsWords(false), setHalf(null), (heard.current = []))} />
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

            {lookFor && (
              <div role="status" className="card flex flex-col gap-3 p-[18px]">
                <h2 className="d m-0 text-lg font-extrabold">No recipe on that screen</h2>
                <p className="m-0 text-[13px] leading-snug text-muted">If the caption was cut short, tap See more in Facebook and send it again. If it has no recipe, {lookFor.creator ?? "the creator"} may have it on their own site. Send that page here the same way.</p>
                <a href={url} className="btn-primary h-[52px] rounded-2xl text-base font-bold">
                  Back to the post
                </a>
                <a href={searchFor(lookFor.dish, lookFor.creator)} className="btn-ghost h-[52px] rounded-2xl text-base font-bold">
                  Search for the full recipe
                </a>
                <button type="button" onClick={() => setLookFor(null)} className="h-11 text-[15px] font-bold text-primary">
                  Add it another way
                </button>
              </div>
            )}

            {half && reading === null && (
              <div role="status" className="card flex flex-col gap-3 p-[18px]">
                <h2 className="d m-0 text-lg font-extrabold">
                  Found {half.recipe.ingredients.length} ingredients, but no steps
                </h2>
                <p className="m-0 text-[13px] leading-snug text-muted">{fromShare ? "If the caption goes on, scroll down in Facebook and tap Send to Splooshly again. The rest joins this recipe." : "If the caption goes on, scroll down, take another screenshot and add it here."}</p>
                {fromShare ? (
                  <a href={half.link} className="btn-primary h-[52px] rounded-2xl text-base font-bold">
                    Back to the post
                  </a>
                ) : (
                  <button type="button" onClick={() => screens.current?.click()} className="btn-primary h-[52px] gap-2 rounded-2xl text-base font-bold">
                    <Images size={20} aria-hidden />
                    Add the next screenshot
                  </button>
                )}
                <button type="button" onClick={() => (setHalf(null), fromWords(half.recipe, half.link))} className="btn-ghost h-[52px] rounded-2xl text-base font-bold">
                  Carry on without steps
                </button>
              </div>
            )}

            {reading !== null ? (
              <div role="status" className="card flex flex-col items-center gap-3 p-6 text-center">
                <span className="d text-lg font-extrabold">Reading your screenshot…</span>
                <span className="block h-2.5 w-full max-w-[280px] overflow-hidden rounded-full bg-track">
                  <span className="block h-full rounded-full bg-bar transition-[width] duration-300" style={{ width: `${Math.max(6, Math.round(reading * 100))}%` }} />
                </span>
                <span className="text-[13px] leading-snug text-muted">This happens on your phone. The first time takes a little longer.</span>
              </div>
            ) : half || lookFor || (saved && needsWords) ? null : showText ? (
              <div className="card flex flex-col gap-3 p-[18px]">
                {needsWords && (
                  <div className="flex flex-col gap-1">
                    <h2 className="d m-0 text-lg font-extrabold">{isFacebook(url) ? "Now add the caption" : "Add the recipe’s words"}</h2>
                    <p className="m-0 text-[13px] leading-snug text-muted">
                      {isFacebook(url) ? "Facebook shares the link but not the words. Open the full caption there and take a screenshot. For a long one, take several." : "Take a screenshot of the recipe and choose it here. For a long one, choose several, top to bottom."}
                    </p>
                  </div>
                )}
                <button type="button" onClick={() => screens.current?.click()} className={`${needsWords ? "btn-primary" : "btn-ghost"} h-[52px] gap-2 rounded-2xl text-base font-bold`}>
                  <Images size={20} aria-hidden />
                  Choose screenshots
                </button>
                <label className="flex flex-col gap-2">
                  <span className="d flex items-center gap-2 text-lg font-extrabold">
                    <ClipboardPaste size={20} aria-hidden />
                    {needsWords ? "Or paste it" : "Paste the text"}
                  </span>
                  <span className="text-[13px] leading-snug text-muted">Copy the recipe from the page, a caption or a note, ingredients and steps together.</span>
                  <textarea rows={8} className="w-full rounded-2xl border-[1.5px] border-line bg-surface px-3.5 py-3 text-base leading-snug outline-none focus:border-primary" value={text} onChange={(e) => setText(e.target.value)} />
                </label>
                <button type="button" onClick={importText} disabled={!text.trim()} className={`${needsWords && !text.trim() ? "btn-ghost" : "btn-primary"} h-[52px] rounded-2xl text-base font-bold`}>
                  Turn into a recipe
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setShowText(true)} className="card flex min-h-[64px] items-center gap-3 px-4 text-left">
                <ClipboardPaste size={22} className="flex-none text-primary" aria-hidden />
                <span className="flex flex-col">
                  <span className="font-bold">Use a caption or screenshot</span>
                  <span className="text-[13px] text-muted">From Facebook, a message or a note</span>
                </span>
              </button>
            )}
            <input ref={screens} type="file" accept="image/*" multiple className="hidden" aria-label="Recipe screenshots" onChange={(e) => (readScreens(e.target.files), (e.target.value = ""))} />
            <button type="button" onClick={() => setDraft({ title: "New recipe", recipe: BLANK })} className="card flex min-h-[64px] items-center gap-3 px-4 text-left">
              <PencilLine size={22} className="flex-none text-primary" aria-hidden />
              <span className="flex flex-col">
                <span className="font-bold">Write it yourself</span>
                <span className="text-[13px] text-muted">Family recipes and your own ideas</span>
              </span>
            </button>
            <Link href="/recipes/from-facebook" className="card flex min-h-[64px] items-center gap-3 px-4">
              <Share size={22} className="flex-none text-primary" aria-hidden />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-bold">Send recipes from Facebook</span>
                <span className="text-[13px] text-muted">Add Splooshly to your iPhone’s share button</span>
              </span>
              <ChevronRight size={20} className="flex-none text-muted" aria-hidden />
            </Link>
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
