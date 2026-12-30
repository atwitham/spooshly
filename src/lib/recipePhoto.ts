/** Recipe photos live in Splooshly's own storage, because links to photos on other sites can stop working. */
import { removePlayButton } from "./playButton";
import { supabase } from "./supabaseClient";

const BUCKET = "item-photos";
/** Already in Splooshly's own storage. */
export const isOurs = (url: string) => url.includes(`/storage/v1/object/public/${BUCKET}/`);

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

/** Saves an already shrunk photo and returns its address. */
export async function savePhoto(photo: Blob, householdId: string): Promise<string> {
  const path = `${householdId}/recipe-${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, photo, { cacheControl: "31536000", contentType: "image/jpeg", upsert: false });
  if (error) throw new Error("The photo didn’t save. Try again.");
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Reads a photo from another site, or null when the site won't allow it. */
async function fetchPhoto(url: string): Promise<Blob | null> {
  const { data } = await supabase.auth.getSession();
  const res = await fetch("/api/recipe/photo", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
    body: JSON.stringify({ url }),
  });
  return res.ok ? await res.blob() : null;
}

/** Copies a photo from another site. When the site won't allow it, the original address is kept. */
export async function keepOwnCopy(url: string | null, householdId: string): Promise<string | null> {
  if (!url || isOurs(url) || !/^https?:/i.test(url)) return url;
  try {
    const photo = await fetchPhoto(url);
    return photo ? await savePhoto(await shrinkPhoto(photo), householdId) : url;
  } catch {
    return url;
  }
}

/** The picture from a video link without the play button on it, or null when there isn't one to take off. */
export async function cleanCover(url: string): Promise<Blob | null> {
  try {
    const photo = await fetchPhoto(url);
    if (!photo) return null;
    const { img, w, h, done } = await open(photo);
    try {
      const scale = Math.min(1, 1200 / Math.max(w, h));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const px = ctx.getImageData(0, 0, canvas.width, canvas.height);
      if (!removePlayButton(px)) return null;
      ctx.putImageData(px, 0, 0);
      return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
    } finally {
      done();
    }
  } catch {
    return null;
  }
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
