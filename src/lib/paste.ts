/**
 * What's on the clipboard, for a Paste button. The iPhone shows its own small
 * "Paste" bubble first, and only hands anything over once that's tapped.
 */
export type Pasted = { kind: "text"; text: string } | { kind: "image"; image: Blob } | { kind: "nothing" } | { kind: "dismissed" };

export const canPaste = () => typeof navigator !== "undefined" && !!(navigator.clipboard?.read || navigator.clipboard?.readText);

/** Words copied with their styling only: the text, with its line breaks. */
function plainFrom(html: string): string {
  const doc = new DOMParser().parseFromString(html.replace(/<br\b[^>]*>|<\/(?:p|div|li|h[1-6]|tr)>/gi, "$&\n"), "text/html");
  return (doc.body.textContent ?? "").replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").trim();
}

/** Call this straight from the tap, before anything else, or the iPhone refuses. */
export async function readPaste(): Promise<Pasted> {
  try {
    if (!navigator.clipboard.read) {
      const text = (await navigator.clipboard.readText()).trim();
      return text ? { kind: "text", text } : { kind: "nothing" };
    }
    const items = await navigator.clipboard.read();
    const get = async (type: string) => {
      for (const i of items) if (i.types.includes(type)) return (await (await i.getType(type)).text()).trim();
      return "";
    };
    // Words first: a copied piece of a page can bring a picture along.
    const text = (await get("text/plain")) || (await get("text/uri-list")).split("\n").filter((l) => !l.startsWith("#")).join("\n") || plainFrom(await get("text/html"));
    if (text) return { kind: "text", text };
    for (const i of items) {
      const type = i.types.find((t) => t.startsWith("image/"));
      if (type) return { kind: "image", image: await i.getType(type) };
    }
    return { kind: "nothing" };
  } catch {
    // Tapped away from the bubble, or not allowed.
    return { kind: "dismissed" };
  }
}
