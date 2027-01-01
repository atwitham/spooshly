"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { Check, ClipboardPaste, Images, Keyboard, PencilLine } from "lucide-react";
import { useAuth } from "@/lib/AuthProvider";
import { useKitchen } from "@/lib/KitchenProvider";
import { api } from "@/lib/api";
import { createRecipe, type RecipeInput } from "@/lib/extras";
import { canPaste, readPaste } from "@/lib/paste";
import type { ImportedRecipe } from "@/lib/recipeImport";
import { captionFromScreens, creatorIn, cutShort, onlyLink, postLinkIn, postSite, recipeFromCaptionText, recipeSiteIn, searchFor } from "@/lib/sharedRecipe";
import { linkKey, sameTitle, savedFrom } from "@/lib/links";
import type { Recipe } from "@/lib/recipes";
import { FullScreen, Spinner } from "@/components/ui";
import DatabaseStep from "@/components/DatabaseStep";
import { RecipePhoto } from "@/components/recipes";
import RecipeEditor from "@/components/RecipeEditor";

const BLANK: RecipeInput = { title: "", source_url: null, image_url: null, servings: null, total_minutes: null, ingredients: [], steps: [], notes: null };

/** Opening the post can make the iPhone close Splooshly behind it, so the link waits here for ten minutes. */
const WAITING = "splooshly-post-link";
const keepLink = (link: string | null) => {
  try {
    if (link) localStorage.setItem(WAITING, JSON.stringify({ link, at: Date.now() }));
    else localStorage.removeItem(WAITING);
  } catch {
    /* private browsing */
  }
};
const keptLink = (): string | null => {
  try {
    const v = JSON.parse(localStorage.getItem(WAITING) ?? "null") as { link?: unknown; at?: unknown } | null;
    return v && typeof v.link === "string" && Date.now() - Number(v.at) < 10 * 60_000 ? v.link : null;
  } catch {
    return null;
  }
};

function NewRecipe() {
  const router = useRouter();
  const params = useSearchParams();
  const { householdId, user } = useAuth();
  const k = useKitchen();
  const book = params.get("cookbook");
  const [draft, setDraft] = useState<{ title: string; recipe: RecipeInput } | null>(null);
  /** The post or page the recipe is from, kept while its words are found. */
  const [link, setLink] = useState<string | null>(null);
  /** The link's own page can't be read: ask for a screenshot. */
  const [needsWords, setNeedsWords] = useState(false);
  const [seen, setSeen] = useState(false);
  const [msg, setMsg] = useState<{ text: string; calm?: boolean } | null>(null);
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState<number | null>(null);
  /** Ingredients but no steps: the caption probably goes on below the screenshot. */
  const [half, setHalf] = useState<ImportedRecipe | null>(null);
  /** Words, but no recipe in them. */
  const [none, setNone] = useState<{ words: string; creator: string | null } | null>(null);
  // A video page can have a picture even when the words have to come from a screenshot.
  const [picture, setPicture] = useState<{ url: string; images: string[] } | null>(null);
  // Already saved: open that one, or carry on with `go`.
  const [saved, setSaved] = useState<{ recipe: Recipe; sameLink: boolean; go: () => void } | null>(null);
  const screens = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  /** What's been read so far, for a caption that takes several screenshots. */
  const heard = useRef<string[]>([]);
  /** The saved recipe they chose to add again, so they aren't asked twice. */
  const again = useRef<string | null>(null);

  useEffect(() => {
    const kept = keptLink();
    if (!kept) return;
    setLink(kept);
    setNeedsWords(true);
    setSeen(true);
  }, []);

  function clear() {
    setMsg(null);
    setSaved(null);
    setHalf(null);
    setNone(null);
  }
  function dropLink() {
    clear();
    setLink(null);
    setPicture(null);
    setNeedsWords(false);
    setSeen(false);
    heard.current = [];
    again.current = null;
    keepLink(null);
  }

  function check(recipe: RecipeInput) {
    const go = () => (setSaved(null), setDraft({ title: "Check the recipe", recipe }));
    const byLink = savedFrom(recipe.source_url, k.extras.recipes);
    const same = byLink ?? (recipe.title === "Untitled recipe" ? undefined : k.extras.recipes.find((r) => sameTitle(r.title, recipe.title)));
    if (same && same.id !== again.current) setSaved({ recipe: same, sameLink: !!byLink, go });
    else go();
  }

  /** A recipe read from words, with the link it came from. */
  function checkWords(r: ImportedRecipe, from: string | null) {
    const images = from && picture?.url === from ? picture.images : [];
    check({ ...r, source_url: from, image_url: images[0] ?? null, images, notes: null });
  }

  async function fromSite(site: string): Promise<ImportedRecipe | null> {
    setBusy(true);
    const page = await api<{ recipe: ImportedRecipe }>("/api/recipe", { body: { url: site } });
    setBusy(false);
    return page.ok ? page.data.recipe : null;
  }

  async function takeLink(l: string, anyway = false) {
    clear();
    // The same link again won't bring the words.
    if (needsWords && link && linkKey(l) === linkKey(link)) return setMsg({ text: "That’s still the link. Take a screenshot of the caption in the post, then tap Choose a screenshot." });
    heard.current = [];
    keepLink(null);
    setSeen(false);
    setPicture(null);
    setNeedsWords(false);
    setLink(null);
    /** Only a link whose words are still to come is remembered. */
    const ask = () => (setLink(l), setNeedsWords(true));
    const known = savedFrom(l, k.extras.recipes);
    again.current = anyway ? known?.id ?? null : null;
    const same = anyway ? null : known;
    if (same) return setSaved({ recipe: same, sameLink: true, go: () => takeLink(l, true) });
    // Facebook doesn't let other apps read its pages, so don't ask it.
    if (postSite(l) === "Facebook") return ask();
    setBusy(true);
    const r = await api<{ recipe: ImportedRecipe }>("/api/recipe", { body: { url: l } });
    setBusy(false);
    if (r.ok) {
      const recipe = { ...r.data.recipe, notes: null };
      return anyway ? setDraft({ title: "Check the recipe", recipe }) : check(recipe);
    }
    setPicture(r.images?.length ? { url: l, images: r.images } : null);
    if (r.caption) {
      setLink(l);
      setText(r.caption);
      setTyping(true);
      return setMsg({ text: "The recipe isn’t laid out clearly in that caption. Here it is, so you can tidy it up." });
    }
    if (r.code && r.code !== "bad_url" && r.code !== "not_found") {
      ask();
      return postSite(l) ? undefined : setMsg({ text: r.error });
    }
    setMsg({ text: r.error });
  }

  /** Words someone copied or typed. */
  async function takeWords(t: string, typed = false) {
    const only = onlyLink(t);
    if (only) return takeLink(only);
    clear();
    const from = postLinkIn(t) ?? link;
    const r = recipeFromCaptionText(t);
    if (r && (r.ingredients.length >= 2 || r.steps.length)) {
      if (!r.steps.length && cutShort(t)) return setLink(from), setHalf(r);
      return checkWords(r, from);
    }
    const site = recipeSiteIn(t);
    const page = site && (await fromSite(site));
    if (page) return check({ ...page, notes: null });
    if (typed) return setMsg({ text: "I couldn’t find ingredients in that. Make sure the ingredient list is in there, or write the recipe yourself." });
    if (t.trim().length < 25) return setMsg({ text: nothing });
    setNone({ words: t.trim(), creator: null });
  }

  async function takeScreens(files: Blob[]) {
    if (!files.length || reading !== null) return;
    // Only "Add the next screenshot" joins on to what was read before.
    const first = half;
    if (!first) heard.current = [];
    clear();
    setReading(0);
    try {
      const { readPhotos } = await import("@/lib/ocr");
      const { texts } = await readPhotos(files, setReading);
      const all = [...heard.current, ...texts];
      const words = captionFromScreens(all);
      const creator = creatorIn(all);
      const found = recipeFromCaptionText(words);
      if (found && found.ingredients.length >= 2) {
        // The new picture held none of the recipe: say so, and keep what was there.
        if (first && !found.steps.length && found.ingredients.length <= first.ingredients.length) {
          setHalf(first);
          return setMsg({ text: "I couldn’t find the rest of the recipe in that picture. Scroll down to the steps in the post and take another screenshot." });
        }
        heard.current = all;
        const r = { ...found, credit: creator };
        return r.steps.length ? checkWords(r, link) : setHalf(r);
      }
      // No recipe in the caption, but it may say where the full one is.
      const site = recipeSiteIn(words);
      const page = site && (await fromSite(site));
      if (page) return check({ ...page, credit: creator, notes: null });
      if ((words.match(/\p{L}/gu) ?? []).length < 12) return setHalf(first), setMsg({ text: "I couldn’t read any words in that picture. Open the full caption and take another screenshot." });
      setNone({ words, creator });
    } catch {
      setHalf(first);
      setMsg({ text: "The screenshot reader didn’t start. Check your connection and try again." });
    } finally {
      setReading(null);
    }
  }

  const nothing = "There’s no recipe to paste yet. On Facebook, open the full caption and take a screenshot. Then tap Choose a screenshot.";
  async function paste() {
    if (busy || reading !== null) return;
    if (!canPaste()) {
      setTyping(true);
      setTimeout(() => box.current?.focus(), 50);
      return;
    }
    // Straight from the tap: the iPhone refuses if anything comes before it.
    const p = await readPaste();
    if (p.kind === "text") return takeWords(p.text);
    if (p.kind === "image") return takeScreens([p.image]);
    clear();
    setMsg(p.kind === "nothing" ? { text: nothing } : { text: "Nothing pasted. When you’re ready, tap Paste recipe, then Paste in the small bubble.", calm: true });
  }

  const site = postSite(link);
  const choose = () => screens.current?.click();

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
          const id = await createRecipe(householdId, recipe, cookbookIds, user?.id ?? null, k.extras.planReady, k.extras.creditReady);
          keepLink(null);
          await k.reload();
          k.toast("Recipe saved");
          router.replace(`/recipes/${id}`);
        }}
      />
    );

  const header = (
    <header className="flex items-center justify-between px-4 pb-2 pt-3.5">
      <button type="button" onClick={() => (keepLink(null), router.back())} className="btn-ghost h-11 px-3.5 text-[15px]">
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
            {link && needsWords && !saved && (
              // The link has done its job: the caption is what's needed next.
              <div className="flex min-h-[52px] items-center gap-2.5 rounded-2xl bg-primary-tint pl-4 pr-1.5">
                <Check size={19} strokeWidth={2.8} className="flex-none text-primary" aria-hidden />
                <span className="flex-1 text-[15px] font-bold">{site ? `${site} link saved` : "Link saved"}</span>
                <button type="button" aria-label="Change the link" onClick={dropLink} className="h-11 px-3 text-[15px] font-bold text-primary-press">
                  Change
                </button>
              </div>
            )}

            {msg && (
              <p role={msg.calm ? "status" : "alert"} className={`m-0 rounded-2xl px-4 py-3 text-sm leading-snug ${msg.calm ? "bg-surface text-ink" : "bg-warn-tint font-semibold text-warn-ink"}`}>
                {msg.text}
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
                  <button type="button" onClick={saved.go} className="btn-outline h-12 text-[15px]">
                    Add it anyway
                  </button>
                </div>
              </div>
            )}

            {reading !== null || busy ? (
              <div role="status" className="card flex flex-col items-center gap-3 p-6 text-center">
                <span className="d text-lg font-extrabold">{reading !== null ? "Reading your screenshot…" : "Reading the page…"}</span>
                {reading !== null && (
                  <>
                    <span className="block h-2.5 w-full max-w-[280px] overflow-hidden rounded-full bg-track">
                      <span className="block h-full rounded-full bg-bar transition-[width] duration-300" style={{ width: `${Math.max(6, Math.round(reading * 100))}%` }} />
                    </span>
                    <span className="text-[13px] leading-snug text-muted">This happens on your phone. The first time takes a little longer.</span>
                  </>
                )}
              </div>
            ) : half ? (
              <div role="status" className="card flex flex-col gap-3 p-[18px]">
                <h2 className="d m-0 text-lg font-extrabold">Found {half.ingredients.length} ingredients, but no steps</h2>
                <p className="m-0 text-[13px] leading-snug text-muted">If the caption goes on, scroll down in the post, take another screenshot and add it here.</p>
                <button type="button" onClick={choose} className="btn-primary h-[52px] gap-2 rounded-2xl text-base font-bold">
                  <Images size={20} aria-hidden />
                  Add the next screenshot
                </button>
                <button type="button" onClick={() => (setHalf(null), checkWords(half, link))} className="btn-outline h-[52px] rounded-2xl text-base font-bold">
                  Carry on without steps
                </button>
              </div>
            ) : none ? (
              <div role="status" className="card flex flex-col gap-3 p-[18px]">
                <h2 className="d m-0 text-lg font-extrabold">No recipe in that caption</h2>
                <p className="m-0 line-clamp-4 whitespace-pre-line rounded-2xl bg-soft px-3.5 py-3 text-sm leading-snug [overflow-wrap:anywhere]">{none.words}</p>
                <p className="m-0 text-[13px] leading-snug text-muted">If it was cut short, tap See more in the post and take another screenshot. Some creators keep the recipe on their own site.</p>
                <button type="button" onClick={choose} className="btn-primary h-[52px] gap-2 rounded-2xl text-base font-bold">
                  <Images size={20} aria-hidden />
                  Choose another screenshot
                </button>
                <a href={searchFor(none.words, none.creator)} target="_blank" rel="noopener noreferrer" className="btn-outline h-[52px] rounded-2xl text-base font-bold">
                  Search for the full recipe
                </a>
                <button type="button" onClick={() => (setText(none.words), clear(), setTyping(true))} className="h-11 text-[15px] font-bold text-primary-press">
                  Edit these words myself
                </button>
              </div>
            ) : needsWords && link && !saved ? (
              <div className="card flex flex-col gap-3 p-[18px]">
                <h2 className="d m-0 text-lg font-extrabold">{site ? "Now the caption" : "Now the recipe"}</h2>
                <p className="m-0 text-[13px] leading-snug text-muted">
                  {site ? `${site}’s link doesn’t include the recipe. In the post, tap See more, take a screenshot, then come back here.` : "Open the page, take a screenshot of the recipe, then come back here."}
                </p>
                <a href={link} target="_blank" rel="noopener noreferrer" onClick={() => (keepLink(link), setSeen(true))} className={`${seen ? "btn-outline" : "btn-primary"} h-[52px] rounded-2xl text-base font-bold`}>
                  {site ? (seen ? "Open the post again" : "Open the post") : seen ? "Open the page again" : "Open the page"}
                </a>
                <button type="button" onClick={choose} className={`${seen ? "btn-primary" : "btn-outline"} h-[52px] gap-2 rounded-2xl text-base font-bold`}>
                  <Images size={20} aria-hidden />
                  Choose a screenshot
                </button>
                <button type="button" onClick={paste} className="h-11 text-[15px] font-bold text-primary-press">
                  Paste recipe
                </button>
              </div>
            ) : (
              <section className="flex flex-col gap-3 rounded-[26px] bg-primary-tint p-[18px]">
                <h2 className="d m-0 text-lg font-extrabold">Bring in a recipe</h2>
                <button type="button" onClick={paste} className={`${saved ? "btn-outline font-bold" : "btn-primary"} h-16 gap-2.5 rounded-[18px] text-[19px]`}>
                  <ClipboardPaste size={23} aria-hidden />
                  Paste recipe
                </button>
                <button type="button" onClick={choose} className="btn-outline h-[52px] gap-2 rounded-2xl text-base font-bold">
                  <Images size={20} aria-hidden />
                  Choose a screenshot
                </button>
                <p className="m-0 text-[13px] leading-snug text-[#2E4A3B]">Paste a link or anything you copied. On Facebook, open the full caption and take a screenshot.</p>
              </section>
            )}
            <input ref={screens} type="file" accept="image/*" multiple className="hidden" aria-label="Recipe screenshots" onChange={(e) => (takeScreens(Array.from(e.target.files ?? [])), (e.target.value = ""))} />

            {reading === null && !busy && !half && !none && (!needsWords || typing || saved) && (
              <>
                <h2 className="lbl m-0 mt-1 px-1">Other ways</h2>
                {typing ? (
                  <form
                    className="card flex flex-col gap-3 p-[18px]"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (text.trim()) takeWords(text, true);
                    }}
                  >
                    <label className="flex flex-col gap-2">
                      <span className="d text-lg font-extrabold">Type or paste it in</span>
                      <span className="text-[13px] leading-snug text-muted">A link, or the recipe’s words with the ingredients and steps together.</span>
                      <textarea ref={box} autoFocus rows={7} className="w-full rounded-2xl border-[1.5px] border-line bg-surface px-3.5 py-3 text-base leading-snug outline-none focus:border-primary" value={text} onChange={(e) => setText(e.target.value)} />
                    </label>
                    <button type="submit" disabled={!text.trim()} className={`${text.trim() ? "btn-primary" : "btn-outline"} h-[52px] rounded-2xl text-base font-bold`}>
                      Get recipe
                    </button>
                  </form>
                ) : (
                  <button type="button" onClick={() => setTyping(true)} className="card flex min-h-[64px] items-center gap-3 px-4 text-left">
                    <Keyboard size={22} className="flex-none text-primary" aria-hidden />
                    <span className="flex flex-col">
                      <span className="font-bold">Type or paste it in</span>
                      <span className="text-[13px] text-muted">A link, or the recipe’s words</span>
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
