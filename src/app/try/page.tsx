"use client";
/* TEST VERSION ONLY: reads the made-up screenshots with the app's own reader. */
import { useEffect, useState } from "react";
import { readPhotos, readReceiptPhotos } from "@/lib/ocr";
import { captionFromScreens, recipeFromCaptionText } from "@/lib/sharedRecipe";
export default function Try() {
  const [log, setLog] = useState<string[]>([]);
  useEffect(() => {
    (async () => {
      const get = async (n: number) => (await fetch(`/test-screens/${n}.png`)).blob();
      for (const set of [[1], [2], [3, 4], [5]]) {
        const t = performance.now();
        try {
          const r = await readPhotos(await Promise.all(set.map(get)), () => {});
          const x = recipeFromCaptionText(captionFromScreens(r.texts));
          setLog((l) => [...l, `${set.join("+")} (${Math.round(performance.now() - t)} ms): ${x ? `${x.title} | ${Array.from(new Set(x.ingredients.map((i) => i.text))).join(" ; ")} | ${x.steps.join(" / ")}` : "no recipe"}`]);
        } catch (e) { setLog((l) => [...l, `${set}: ERROR ${String(e)}`]); }
      }
      const rec = await readReceiptPhotos([await get(1)], () => {});
      setLog((l) => [...l, `receipt reader still gives one text: ${typeof rec.text}, ${rec.text.length} letters`, "DONE"]);
    })();
  }, []);
  return <main style={{ padding: 20, fontSize: 13 }}>{log.map((l, i) => <p key={i}>{l}</p>)}</main>;
}
