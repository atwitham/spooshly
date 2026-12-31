/**
 * Gets a receipt photo ready for reading: evens out shadows and creases by
 * comparing each dot with its neighbourhood, then leaves dark text on white.
 * Pure, works on plain grayscale arrays.
 */
export function toGray(rgba: Uint8ClampedArray, n: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) out[i] = (rgba[j] * 299 + rgba[j + 1] * 587 + rgba[j + 2] * 114) / 1000;
  return out;
}

/** Divides out the local background, so gray paper in shadow becomes white. Keeps soft edges, which the reader likes. */
export function flattenLight(gray: Uint8ClampedArray, w: number, h: number): Uint8ClampedArray {
  const W = w + 1;
  const sum = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += gray[y * w + x];
      sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row;
    }
  }
  const r = Math.max(12, Math.round(w / 40));
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const mean = (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / ((y1 - y0) * (x1 - x0));
      const v = gray[y * w + x] / Math.max(1, mean);
      // At or above the local average = paper; well below = ink.
      out[y * w + x] = ((v - 0.55) / 0.4) * 255;
    }
  }
  return out;
}

/** Working size: wide enough to read small print, small enough for a phone's memory. */
export function targetSize(w: number, h: number) {
  let scale = 1400 / w;
  if (h > w * 1.2) scale = Math.max(1000, Math.min(1500, w)) / w;
  scale = Math.min(scale, Math.sqrt(9_000_000 / (w * h)));
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}

/** Screenshots are often light words on a dark screen; the reader wants dark on light. Changes the array it's given. */
export function darkOnLight(gray: Uint8ClampedArray): Uint8ClampedArray {
  let sum = 0;
  for (let i = 0; i < gray.length; i++) sum += gray[i];
  if (gray.length && sum / gray.length < 110) for (let i = 0; i < gray.length; i++) gray[i] = 255 - gray[i];
  return gray;
}
