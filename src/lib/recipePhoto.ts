/** Recipe photos live in Splooshly's own storage, because links to photos on other sites can stop working. */
import { PHOTO_BUCKET as BUCKET, isOurs } from "./links";
import { api } from "./api";
import { looksBlank, removePlayButton } from "./playButton";
import { type ImportedRecipe, isInstagram } from "./recipeImport";
import { supabase } from "./supabaseClient";

export { isOurs };

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function open(blob: Blob): Promise<{ img: CanvasImageSource; w: number; h: number; done: () => void }> {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Photo couldn’t be opened."));
      img.src = url;
    });
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
  return { img, w: img.naturalWidth, h: img.naturalHeight, done: () => URL.revokeObjectURL(url) };
}

/** At most 1200 dots on the long side, as a JPEG, so pages stay quick and storage stays small. */
export async function shrinkPhoto(blob: Blob, max = 1200): Promise<Blob> {
  const { img, w, h, done } = await open(blob);
  try {
    const scale = Math.min(1, max / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Photo couldn’t be opened.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Photo couldn’t be saved."))), "image/jpeg", 0.85));
  } finally {
    done();
  }
}

/** The middle of a photo as a small square, for a person's picture. */
export async function squarePhoto(blob: Blob, side = 400): Promise<Blob> {
  const { img, w, h, done } = await open(blob);
  try {
    const cut = Math.min(w, h);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = side;
    const ctx = canvas.getContext("2d");
    if (!ctx || !cut) throw new Error("Photo couldn’t be opened.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, side, side);
    // Faces sit a little above the middle of a tall photo.
    ctx.drawImage(img, (w - cut) / 2, (h - cut) * (h > w ? 0.35 : 0.5), cut, cut, 0, 0, side, side);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Photo couldn’t be opened."))), "image/jpeg", 0.88));
  } finally {
    done();
  }
}

/** Saves an already shrunk photo and returns its address. Tries three times, so one bad moment online doesn't lose it. */
export async function savePhoto(photo: Blob, householdId: string, kind: "recipe" | "profile" = "recipe"): Promise<string> {
  for (let n = 0; n < 3; n++) {
    if (n) await wait(n * 1200);
    const path = `${householdId}/${kind}-${crypto.randomUUID()}.jpg`;
    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(path, photo, { cacheControl: "31536000", contentType: "image/jpeg", upsert: false })
      .catch((error: unknown) => ({ error }));
    if (!error) return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  }
  throw new Error("The photo didn’t save. Check your internet and try again.");
}

/** Reads a photo from another site, or null when the site won't allow it. A dropped connection is tried once more. */
async function fetchPhoto(url: string): Promise<Blob | null> {
  const { data } = await supabase.auth.getSession();
  for (let n = 0; n < 2; n++) {
    if (n) await wait(1000);
    try {
      const res = await fetch("/api/recipe/photo", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
        body: JSON.stringify({ url }),
      });
      if (res.ok) return await res.blob();
      if (res.status < 500) return null;
    } catch {
      /* try again */
    }
  }
  return null;
}

/** Copies a photo from another site. When the site won't allow it, the original address is kept. */
export async function keepOwnCopy(url: string | null, householdId: string): Promise<string | null> {
  if (!url || isOurs(url) || !/^https?:/i.test(url)) return url;
  const found = await findPhoto([url], false);
  return found ? savePhoto(found.photo, householdId) : url;
}

export interface FoundPhoto {
  photo: Blob;
  /** A play button was found and taken off. */
  cleaned: boolean;
}

/** A photo ready to save, or null when it's an icon, a banner or a plain color. */
async function prepare(blob: Blob, clean: boolean): Promise<FoundPhoto | null> {
  const { img, w, h, done } = await open(blob);
  try {
    if (Math.min(w, h) < 200 || Math.max(w, h) / Math.min(w, h) > 3) return null;
    const scale = Math.min(1, 1200 / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const px = ctx.getImageData(0, 0, canvas.width, canvas.height);
    if (looksBlank(px)) return null;
    const cleaned = clean && removePlayButton(px);
    if (cleaned) ctx.putImageData(px, 0, 0);
    const photo = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.87));
    return photo && { photo, cleaned };
  } finally {
    done();
  }
}

/** Goes through a page's pictures, best first, and returns the first one that works. */
export async function findPhoto(urls: string[], fromInstagram: boolean): Promise<FoundPhoto | null> {
  for (const url of urls.slice(0, 6)) {
    try {
      const blob = await fetchPhoto(url);
      const found = blob && (await prepare(blob, fromInstagram));
      if (found) return found;
    } catch {
      /* on to the next one */
    }
  }
  return null;
}

/** Opens a saved recipe's original page and looks for a photo there. */
export async function photoFromLink(link: string): Promise<FoundPhoto | null> {
  const r = await api<{ recipe: ImportedRecipe }>("/api/recipe", { body: { url: link } });
  const urls = r.ok ? r.data.recipe.images ?? [] : r.images ?? [];
  return findPhoto(urls, isInstagram(link));
}

/** A photo or screenshot on the clipboard, if there is one. */
export async function pastedPhoto(): Promise<Blob | null> {
  try {
    for (const item of await navigator.clipboard.read()) {
      const type = item.types.find((t) => t.startsWith("image/"));
      if (type) return await item.getType(type);
    }
  } catch {
    /* nothing copied, or not allowed */
  }
  return null;
}
