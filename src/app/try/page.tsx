"use client";
import { useEffect, useState } from "react";
import { readReceiptPhotos } from "@/lib/ocr";
import { parseReceipt } from "@/lib/receipt";
const FILES = ["1-clean.png", "2-good-photo.jpg", "3-shadow-tilt.jpg", "4-faded.jpg", "5-poor.jpg", "6-app-screenshot.png"];
export default function Try() {
  const [log, setLog] = useState<string[]>([]);
  useEffect(() => {
    let off = false;
    (async () => {
      for (const f of FILES) {
        const t = performance.now();
        try {
          const blob = await (await fetch("/screens/" + f)).blob();
          const r = await readReceiptPhotos([blob], () => {});
          const l = parseReceipt(r.text);
          if (off) return;
          setLog((x) => [...x, `${f}: ${l.length} items, clear=${r.clear}, ${Math.round(performance.now() - t)} ms: ${l.map((i) => i.raw).join(" | ")}`]);
        } catch (e) { setLog((x) => [...x, `${f}: ERROR ${String(e)}`]); }
      }
      setLog((x) => [...x, "DONE"]);
    })();
    return () => { off = true; };
  }, []);
  return <main style={{ padding: 20 }}>{log.map((l, i) => <p key={i}>{l}</p>)}</main>;
}
