"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Camera, ClipboardPaste, ExternalLink, Plus, X } from "lucide-react";
import { type Ingredient, looksRunTogether, parseIngredientLine, showFractions, splitRows } from "@/lib/ingredients";
import type { RecipeInput } from "@/lib/extras";
import { FullScreen, centerOnFocus } from "./ui";
import { useAuth } from "@/lib/AuthProvider";
import { useKitchen } from "@/lib/KitchenProvider";
import { findPhoto, isOurs, keepOwnCopy, pastedPhoto, savePhoto } from "@/lib/recipePhoto";
import { isInstagram } from "@/lib/recipeImport";
import PhotoCropper from "./PhotoCropper";
import { CookbookPicker, RanTogether, RecipePhoto, TagPicker } from "./recipes";

export interface EditorDraft {
  recipe: RecipeInput;
  cookbookIds: string[];
}

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "the original";
  }
};

type Line = { id: number; text: string; group: string | null; from: Ingredient[] };
let nextId = 1;

/** Ingredient rows show the recipe's own wording; a line that made two ingredients ("salt and pepper") is one row. */
function toLines(list: Ingredient[]): Line[] {
  const out: Line[] = [];
  for (const i of list) {
    const last = out[out.length - 1];
    if (last && last.text === i.text && last.group === (i.group ?? null) && !last.from.some((x) => x.name === i.name)) last.from.push(i);
    else out.push({ id: nextId++, text: i.text, group: i.group ?? null, from: [i] });
  }
  return out;
}

/** Review an import, write one by hand, or edit a saved recipe. */
export default function RecipeEditor({
  title,
  initial,
  saveLabel,
  askForPhoto,
  onCancel,
  onSave,
}: {
  title: string;
  initial: EditorDraft;
  saveLabel: string;
  /** For a new recipe: ask once before saving it with no photo. */
  askForPhoto?: boolean;
  onCancel: () => void;
  onSave: (d: EditorDraft) => Promise<void>;
}) {
  const r0 = initial.recipe;
  const [name, setName] = useState(r0.title);
  const [servings, setServings] = useState(r0.servings ?? "");
  const [minutes, setMinutes] = useState(r0.total_minutes ? String(r0.total_minutes) : "");
  const [lines, setLines] = useState<Line[]>(() => (r0.ingredients.length ? toLines(r0.ingredients) : [{ id: nextId++, text: "", group: null, from: [] }]));
  const [steps, setSteps] = useState<{ id: number; text: string }[]>(() => (r0.steps.length ? r0.steps : [""]).map((text) => ({ id: nextId++, text })));
  /** The lines before and after "Split them up", so it can be undone. */
  const [unsplit, setUnsplit] = useState<{ before: Line[]; after: Line[] } | null>(null);
  const split = (before: Line[], after: Line[]) => (setLines(after), setUnsplit({ before, after }));
  /** The ingredient or step being typed in. */
  const [typing, setTyping] = useState<number | null>(null);
  const [notes, setNotes] = useState(r0.notes ?? "");
  const [books, setBooks] = useState(initial.cookbookIds);
  const [tags, setTags] = useState(r0.tags ?? []);
  const { planReady } = useKitchen().extras;
  const { householdId } = useAuth();
  const [link, setLink] = useState(r0.source_url ?? "");
  const [photo, setPhoto] = useState(r0.image_url);
  const [picked, setPicked] = useState<Blob | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const preview = photo?.startsWith("blob:") ? photo : null;
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const [cropping, setCropping] = useState<Blob | null>(null);
  const [canPaste, setCanPaste] = useState(false);
  useEffect(() => setCanPaste(!!navigator.clipboard?.read), []);
  // Get the page's photo right away, trying its other pictures when the first won't do. Instagram's loses its play button.
  const [finding, setFinding] = useState(false);
  const [found, setFound] = useState<"clean" | "as is" | "none" | null>(null);
  const [asking, setAsking] = useState(false);
  /** The photo's address is there, but nothing shows. */
  const [unseen, setUnseen] = useState(false);
  const shown = useRef(photo);
  shown.current = photo;
  useEffect(() => {
    const first = r0.image_url;
    const urls = (r0.images?.length ? r0.images : [first]).filter((u): u is string => !!u && /^https?:/i.test(u) && !isOurs(u));
    if (!urls.length || (first && isOurs(first))) return;
    let gone = false;
    const finish = (p: Awaited<ReturnType<typeof findPhoto>>) => {
      if (gone) return;
      gone = true;
      setFinding(false);
      // Unless another photo was chosen meanwhile.
      if (shown.current !== first) return;
      setFound(!p ? "none" : p.cleaned ? "clean" : "as is");
      if (!p) return;
      setPicked(p.photo);
      setPhoto(URL.createObjectURL(p.photo));
    };
    setFinding(true);
    findPhoto(urls, isInstagram(r0.source_url)).then(finish);
    // A slow site shouldn't keep anyone from saving.
    const timer = setTimeout(() => finish(null), 25_000);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [r0.image_url, r0.images, r0.source_url]);
  const insta = isInstagram(link);
  const hint = finding
    ? insta
      ? "Taking the play button off…"
      : "Getting the photo…"
    : found === "none" && !picked
      ? photo && !unseen
        ? "Splooshly couldn’t save its own copy of this photo, so it may disappear. Add your own to keep one."
        : "I couldn’t get a photo from that page. Add your own, or a screenshot."
      : insta && found === "as is"
        ? "If there’s a play button on it, pause the video on the dish, take a screenshot and add that instead."
        : insta && !photo
          ? "For a photo, pause the video on the dish, take a screenshot and add it here. A saved video works too."
          : null;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    if (busy) return;
    if (!name.trim()) return setErr("Give the recipe a name.");
    let source: string | null = null;
    if (link.trim()) {
      try {
        const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(link.trim()) ? link.trim() : `https://${link.trim()}`);
        if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) throw new Error();
        source = u.toString();
      } catch {
        return setErr("The original link doesn’t look like a web address.");
      }
    }
    if (askForPhoto && !asking && !picked && (!photo || unseen)) {
      setErr(null);
      return setAsking(true);
    }
    setBusy(true);
    setErr(null);
    try {
      const ingredients = lines.flatMap((l) => {
        const t = l.text.trim();
        if (!t) return [];
        return l.from.length && l.from[0].text === t ? l.from : parseIngredientLine(t, l.group);
      });
      // A photo that doesn't show isn't worth keeping on a new recipe.
      let image_url = askForPhoto && unseen && !picked ? null : photo;
      if (householdId && (picked || image_url)) image_url = picked ? await savePhoto(picked, householdId) : await keepOwnCopy(image_url, householdId);
      await onSave({
        recipe: { ...r0, image_url, title: name, servings: servings.trim() || null, total_minutes: Number(minutes) > 0 ? Math.round(Number(minutes)) : null, ingredients, steps: steps.map((s) => s.text.trim()).filter(Boolean), notes, source_url: source, tags },
        cookbookIds: books,
      });
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : "Couldn’t save. Try again.");
      setBusy(false);
    }
  }

  const header = (
    <header className="flex items-center justify-between gap-2 px-4 pb-2 pt-3.5">
      <button type="button" onClick={onCancel} className="btn-ghost h-11 px-3.5 text-[15px]">
        Cancel
      </button>
      <h1 className="d m-0 truncate text-[19px] font-extrabold">{title}</h1>
      <button type="button" onClick={save} disabled={busy || finding} className="btn-primary h-11 rounded-[14px] px-[18px] text-[15px]">
        Save
      </button>
    </header>
  );
  const footer = (
    <>
      {err && (
        <p role="alert" className="mb-2 text-center text-sm font-semibold text-danger-ink">
          {err}
        </p>
      )}
      {asking && !busy ? (
        <div role="alert" className="flex flex-col gap-2">
          <p className="m-0 text-center text-[15px] font-bold">This recipe has no photo yet.</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => picker.current?.click()} className="btn-primary h-[54px] rounded-[18px] text-base">
              Add photo
            </button>
            <button type="button" onClick={save} className="btn-ghost h-[54px] rounded-[18px] text-base">
              Save without
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={save} disabled={busy || finding} className="btn-primary h-[54px] w-full rounded-[18px] text-base shadow-glow">
          {busy ? "Saving…" : saveLabel}
        </button>
      )}
    </>
  );
  const area = "w-full resize-none rounded-2xl border-[1.5px] border-line bg-surface px-3.5 py-3 text-base leading-snug text-ink outline-none focus:border-primary";
  const rows = (t: string, per: number) => Math.max(1, t.split("\n").reduce((s, l) => s + Math.max(1, Math.ceil(l.length / per)), 0));

  return (
    <FullScreen header={header} footer={footer}>
      {cropping && (
        <PhotoCropper
          file={cropping}
          onCancel={() => setCropping(null)}
          onDone={(b) => {
            setPicked(b);
            setPhoto(URL.createObjectURL(b));
            setCropping(null);
            setAsking(false);
            setErr(null);
          }}
        />
      )}
      <div className="flex flex-col gap-5 px-5 pb-6 pt-2">
        <div className="flex flex-col gap-2">
          {(photo || finding || askForPhoto) && <RecipePhoto key={photo ?? "none"} recipe={{ title: name, image_url: photo }} onMissing={setUnseen} className="h-44 w-full rounded-[22px]" />}
          <input ref={picker} type="file" accept="image/*,video/*" className="hidden" aria-label="Recipe photo" onChange={(e) => (setCropping(e.target.files?.[0] ?? null), (e.target.value = ""))} />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => picker.current?.click()} className="btn-ghost h-11 gap-2 rounded-[14px] px-4 text-[15px]">
              <Camera size={18} aria-hidden />
              {photo ? "Change photo" : "Add photo"}
            </button>
            {canPaste && (
              <button
                type="button"
                className="btn-ghost h-11 gap-2 rounded-[14px] px-4 text-[15px]"
                onClick={async () => {
                  const p = await pastedPhoto();
                  if (p) {
                    setErr(null);
                    setCropping(p);
                  } else setErr("There’s no photo to paste. Copy one first, or tap Add photo.");
                }}
              >
                <ClipboardPaste size={18} aria-hidden />
                Paste
              </button>
            )}
            {photo && (
              <button type="button" onClick={() => (setPicked(null), setPhoto(null))} className="h-11 px-3 text-[15px] font-bold text-muted">
                Remove
              </button>
            )}
          </div>
          {hint && <p className="m-0 text-[13px] leading-snug text-muted">{hint}</p>}
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="lbl">Recipe name</span>
          <input className="fld" value={name} onChange={(e) => setName(e.target.value)} onFocus={centerOnFocus} placeholder="Sheet-pan chicken" />
        </label>
        <div className="grid grid-cols-2 gap-2.5">
          <label className="flex flex-col gap-1.5">
            <span className="lbl">Servings</span>
            <input className="fld" value={servings} onChange={(e) => setServings(e.target.value)} onFocus={centerOnFocus} placeholder="4" />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="lbl">Total minutes</span>
            <input className="fld" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ""))} onFocus={centerOnFocus} placeholder="35" />
          </label>
        </div>

        <div className="flex flex-col gap-2">
          <span className="lbl">Cookbooks</span>
          <CookbookPicker selected={books} onChange={setBooks} />
        </div>
        {planReady && (
          <div className="flex flex-col gap-2">
            <span className="lbl">Tags</span>
            <TagPicker selected={tags} onChange={setTags} />
          </div>
        )}

        <section className="flex flex-col gap-2">
          <h2 className="lbl m-0">Ingredients · one per line</h2>
          {lines.some((l) => looksRunTogether(l.text)) ? (
            <RanTogether onSplit={() => split(lines, splitRows(lines, (text, group) => ({ id: nextId++, text, group, from: [] })))} />
          ) : (
            // Until a line is changed: undoing after that would lose the change.
            unsplit?.after === lines && (
              <div role="status" className="flex min-h-[52px] items-center gap-3 rounded-2xl bg-primary-tint pl-4 pr-1.5">
                <span className="flex-1 text-sm font-semibold">Now {lines.length} separate ingredients</span>
                <button type="button" onClick={() => (setLines(unsplit.before), setUnsplit(null))} className="h-11 px-3 text-[15px] font-bold text-primary-press">
                  Undo
                </button>
              </div>
            )
          )}
          {lines.map((l, i) => (
            <div key={l.id} className="flex flex-col gap-2">
              {l.group && l.group !== lines[i - 1]?.group && <span className="mt-1 text-sm font-bold">{l.group}</span>}
              <div className="flex items-start gap-1.5">
                <textarea
                  aria-label={`Ingredient ${i + 1}`}
                  rows={rows(l.text, 34)}
                  className={area}
                  // Shown as "1½", saved as written. The box being typed in is left exactly as typed.
                  value={typing === l.id ? l.text : showFractions(l.text)}
                  onBlur={() => setTyping(null)}
                  placeholder="1 lb chicken breast"
                  onChange={(e) => {
                    setTyping(l.id);
                    // Pasting several lines makes several ingredients.
                    const parts = e.target.value.split("\n");
                    setLines((prev) => prev.flatMap((x) => (x.id !== l.id ? [x] : parts.map((text, j) => (j === 0 ? { ...x, text } : { id: nextId++, text, group: x.group, from: [] })))));
                  }}
                />
                <button type="button" aria-label={`Remove ingredient ${i + 1}`} onClick={() => setLines((p) => p.filter((x) => x.id !== l.id))} className="flex h-12 w-10 flex-none items-center justify-center text-muted">
                  <X size={18} aria-hidden />
                </button>
              </div>
            </div>
          ))}
          <button type="button" onClick={() => setLines((p) => [...p, { id: nextId++, text: "", group: p[p.length - 1]?.group ?? null, from: [] }])} className="flex h-11 items-center gap-1.5 self-start text-[15px] font-bold text-primary">
            <Plus size={18} strokeWidth={2.4} aria-hidden />
            Add ingredient
          </button>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="lbl m-0">Steps</h2>
          {steps.map((s, i) => (
            <div key={s.id} className="flex items-start gap-2">
              <span className="d mt-3 w-5 flex-none text-center text-base font-extrabold text-primary">{i + 1}</span>
              <textarea aria-label={`Step ${i + 1}`} rows={Math.max(2, rows(s.text, 32))} className={area} value={typing === s.id ? s.text : showFractions(s.text)} placeholder="What to do" onBlur={() => setTyping(null)} onChange={(e) => (setTyping(s.id), setSteps((p) => p.map((x) => (x.id === s.id ? { ...x, text: e.target.value } : x))))} />
              <span className="flex flex-none flex-col">
                <button type="button" aria-label={`Remove step ${i + 1}`} onClick={() => setSteps((p) => p.filter((x) => x.id !== s.id))} className="flex h-10 w-9 items-center justify-center text-muted">
                  <X size={18} aria-hidden />
                </button>
                {i > 0 && (
                  <button type="button" aria-label={`Move step ${i + 1} up`} onClick={() => setSteps((p) => swap(p, i, i - 1))} className="flex h-9 w-9 items-center justify-center text-muted">
                    <ArrowUp size={17} aria-hidden />
                  </button>
                )}
                {i === 0 && steps.length > 1 && (
                  <button type="button" aria-label="Move step 1 down" onClick={() => setSteps((p) => swap(p, 0, 1))} className="flex h-9 w-9 items-center justify-center text-muted">
                    <ArrowDown size={17} aria-hidden />
                  </button>
                )}
              </span>
            </div>
          ))}
          <button type="button" onClick={() => setSteps((p) => [...p, { id: nextId++, text: "" }])} className="flex h-11 items-center gap-1.5 self-start text-[15px] font-bold text-primary">
            <Plus size={18} strokeWidth={2.4} aria-hidden />
            Add step
          </button>
        </section>

        <label className="flex flex-col gap-1.5">
          <span className="lbl">Your notes</span>
          <textarea className={area} rows={Math.max(2, rows(notes, 38))} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Double the garlic next time" />
        </label>
        <div className="flex flex-col gap-1.5">
          <label className="flex flex-col gap-1.5">
            <span className="lbl">Original link</span>
            <input className="fld !text-[15px]" type="url" inputMode="url" autoCapitalize="none" value={link} onChange={(e) => setLink(e.target.value)} onFocus={centerOnFocus} placeholder="https://" />
          </label>
          {r0.source_url && link === r0.source_url && (
            <a href={r0.source_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 self-start py-1 text-sm font-bold text-primary">
              Open on {hostOf(r0.source_url)}
              <ExternalLink size={14} aria-hidden />
            </a>
          )}
        </div>
      </div>
    </FullScreen>
  );
}

function swap<T>(a: T[], i: number, j: number) {
  const b = [...a];
  [b[i], b[j]] = [b[j], b[i]];
  return b;
}
