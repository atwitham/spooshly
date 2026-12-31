"use client";

import { useRef, useState } from "react";
import { Camera, Search } from "lucide-react";
import { useKitchen } from "@/lib/KitchenProvider";
import { setRecipePhoto } from "@/lib/extras";
import { photoFromLink, savePhoto } from "@/lib/recipePhoto";
import { isFacebook } from "@/lib/sharedRecipe";
import type { Recipe } from "@/lib/recipes";
import PhotoCropper from "./PhotoCropper";

/** Two ways to give a saved recipe its photo: from its original link, or your own. */
export default function PhotoHelp({ recipe }: { recipe: Recipe }) {
  const k = useKitchen();
  const picker = useRef<HTMLInputElement>(null);
  const [cropping, setCropping] = useState<Blob | null>(null);
  const [busy, setBusy] = useState<"link" | "save" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // Facebook doesn't let other apps read its pages, so there's no photo to get there.
  const link = recipe.source_url && /^https?:/i.test(recipe.source_url) && !isFacebook(recipe.source_url) ? recipe.source_url : null;

  async function keep(photo: Blob) {
    setBusy("save");
    setErr(null);
    try {
      await setRecipePhoto(recipe.id, await savePhoto(photo, recipe.household_id));
      await k.reload();
      k.toast("Photo added");
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : "The photo didn’t save. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function look() {
    if (!link || busy) return;
    setBusy("link");
    setErr(null);
    const found = await photoFromLink(link).catch(() => null);
    if (found) return keep(found.photo);
    setBusy(null);
    setErr("I couldn’t get a photo from that page. A screenshot or your own photo works too.");
  }

  const btn = "btn-ghost h-11 gap-2 rounded-[14px] px-3.5 text-[15px]";
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {link && (
          <button type="button" onClick={look} disabled={!!busy} className={btn}>
            <Search size={18} aria-hidden />
            {busy === "link" ? "Looking…" : "Get it from the link"}
          </button>
        )}
        <button type="button" onClick={() => picker.current?.click()} disabled={!!busy} className={btn}>
          <Camera size={18} aria-hidden />
          {busy === "save" ? "Saving…" : "Add photo"}
        </button>
      </div>
      {err && (
        <p role="alert" className="m-0 text-[13px] font-semibold leading-snug text-warn-ink">
          {err}
        </p>
      )}
      <input ref={picker} type="file" accept="image/*,video/*" className="hidden" aria-label={`Photo for ${recipe.title}`} onChange={(e) => (setCropping(e.target.files?.[0] ?? null), (e.target.value = ""))} />
      {cropping && <PhotoCropper file={cropping} onCancel={() => setCropping(null)} onDone={(b) => (setCropping(null), void keep(b))} />}
    </div>
  );
}
