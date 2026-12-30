/**
 * Instagram draws a play button on the picture it hands out for a video link:
 * a see-through black circle in the middle with a white triangle on it. The
 * circle only darkens what's under it, so it can be undone exactly; the small
 * triangle is filled in from the food around it. Pure: works on raw pixels.
 */
export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** True for a picture that's all one color, like the empty image some sites send first. */
export function looksBlank({ data, width: w, height: h }: Pixels): boolean {
  let min = 255;
  let max = 0;
  for (let y = 0; y < 24; y++)
    for (let x = 0; x < 24; x++) {
      const i = (Math.floor(((y + 0.5) * h) / 24) * w + Math.floor(((x + 0.5) * w) / 24)) * 4;
      const v = data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
  return max - min < 12;
}

/** How much light the circle lets through. */
const THROUGH = 0.6;
/** The circle's radius as a share of the picture's width. */
const USUAL_RADIUS = 0.1392;
const ANGLES = 180;

/** The circle's radius, or null when there's no play button here. */
export function findPlayButton({ data, width: w, height: h }: Pixels): number | null {
  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  const small = Math.min(w, h);
  if (small < 120) return null;
  const at = (x: number, y: number) => (Math.round(y) * w + Math.round(x)) * 4;

  // The middle of the triangle is plain white.
  const m = Math.max(2, Math.round(w * 0.008));
  for (let y = -m; y <= m; y++)
    for (let x = -m; x <= m; x++) {
      const i = at(cx + x, cy + y);
      if (data[i] < 232 || data[i + 1] < 232 || data[i + 2] < 232) return null;
    }

  // On a dark picture the circle's edge hardly shows, but its triangle and size are always the same.
  if (hasUsualButton({ data, width: w, height: h })) return w * USUAL_RADIUS;

  // Brightness along rings: the circle's edge is where it drops to about 0.6.
  const maxR = Math.floor(small / 2) - 6;
  const light: Float64Array[] = [];
  for (let r = 0; r <= maxR; r++) {
    const ring = new Float64Array(ANGLES);
    for (let a = 0; a < ANGLES; a++) {
      const t = (a / ANGLES) * Math.PI * 2;
      const i = at(cx + r * Math.cos(t), cy + r * Math.sin(t));
      ring[a] = data[i] + data[i + 1] + data[i + 2] + 3;
    }
    light.push(ring);
  }
  let best: { r: number; score: number } | null = null;
  for (let r = Math.round(small * 0.07); r <= maxR - 6; r++) {
    const steps: number[] = [];
    for (let a = 0; a < ANGLES; a++) {
      const inside = light[r - 3][a] + light[r - 4][a] + light[r - 5][a];
      const outside = light[r + 3][a] + light[r + 4][a] + light[r + 5][a];
      steps.push(Math.log(inside / outside));
    }
    steps.sort((x, y) => x - y);
    const middle = steps[ANGLES >> 1];
    const spread = steps[Math.floor(ANGLES * 0.75)] - steps[Math.floor(ANGLES * 0.25)];
    const score = -middle - spread * 0.35;
    if (middle < Math.log(0.74) && middle > Math.log(0.46) && (!best || score > best.score)) best = { r, score };
  }
  return best && best.score > 0.2 ? best.r : null;
}

/** A white triangle pointing right, of the usual size, on a circle where nothing is brighter than the shade allows. */
function hasUsualButton({ data, width: w, height: h }: Pixels): boolean {
  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  const radius = w * USUAL_RADIUS;
  if (radius + 2 > Math.min(cx, cy)) return false;
  const white = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    return Math.min(data[i], data[i + 1], data[i + 2]) > 205;
  };
  const reach = Math.ceil(radius * 0.7);
  const mx = Math.round(cx);
  const my = Math.round(cy);
  const seen = new Set<number>([my * w + mx]);
  const queue = [my * w + mx];
  let left = mx, right = mx, top = my, bottom = my;
  const rows = new Map<number, number>();
  while (queue.length) {
    const p = queue.pop()!;
    const x = p % w;
    const y = (p - x) / w;
    if (Math.abs(x - mx) > reach || Math.abs(y - my) > reach) return false;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
    rows.set(x, (rows.get(x) ?? 0) + 1);
    for (const q of [p + 1, p - 1, p + w, p - w]) if (!seen.has(q) && white(q % w, Math.floor(q / w))) {
      seen.add(q);
      queue.push(q);
    }
  }
  const wide = right - left + 1;
  const tall = bottom - top + 1;
  if (Math.abs(wide / w - 0.093) > 0.012 || Math.abs(tall / w - 0.103) > 0.014 || Math.abs((left + right) / 2 - cx - w * 0.009) > w * 0.012 || Math.abs((top + bottom) / 2 - cy) > w * 0.01) return false;
  const tallAt = (share: number) => rows.get(Math.round(left + wide * share)) ?? 0;
  if (seen.size < wide * tall * 0.45 || seen.size > wide * tall * 0.75 || tallAt(0.2) < tall * 0.65 || tallAt(0.8) > tall * 0.45) return false;
  // Everything else on the circle is behind the shade, so at most 0.6 of white.
  let over = 0;
  let all = 0;
  for (let y = Math.ceil(cy - radius); y <= cy + radius; y++) for (let x = Math.ceil(cx - radius); x <= cx + radius; x++) {
    if (Math.hypot(x - cx, y - cy) > radius - 2 || (x > left - 5 && x < right + 5 && y > top - 5 && y < bottom + 5)) continue;
    const i = (y * w + x) * 4;
    all++;
    if (Math.max(data[i], data[i + 1], data[i + 2]) > 166) over++;
  }
  return over < all * 0.01;
}

/** Takes the play button off, in place. False when there isn't one. */
export function removePlayButton(px: Pixels): boolean {
  const found = findPlayButton(px);
  if (found === null) return false;
  const { data, width: w, height: h } = px;
  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  // Instagram always draws it the same size; trust that over a busy picture.
  const usual = w * USUAL_RADIUS;
  const radius = Math.abs(found - usual) < w * 0.012 ? Math.min(usual + 1, Math.max(usual - 1, edge(px, usual))) : edge(px, found);
  const reach = Math.ceil(radius) + 4;
  const x0 = Math.max(0, Math.floor(cx - reach));
  const x1 = Math.min(w - 1, Math.ceil(cx + reach));
  const y0 = Math.max(0, Math.floor(cy - reach));
  const y1 = Math.min(h - 1, Math.ceil(cy + reach));

  // The triangle: white, joined to the middle, plus its soft edge.
  const hole = new Uint8Array(w * h);
  const queue = [Math.round(cy) * w + Math.round(cx)];
  hole[queue[0]] = 1;
  while (queue.length) {
    const p = queue.pop()!;
    const x = p % w;
    const y = (p - x) / w;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      const q = ny * w + nx;
      if (hole[q] || Math.hypot(nx - cx, ny - cy) > radius * 0.5) continue;
      // Nothing under the circle can be brighter than 0.6 white.
      if (Math.min(data[q * 4], data[q * 4 + 1], data[q * 4 + 2]) > 168) {
        hole[q] = 1;
        queue.push(q);
      }
    }
  }
  const soft = Math.max(2, Math.round(w / 220));
  for (let i = 0; i < soft; i++) {
    const grown: number[] = [];
    for (let y = y0 + 1; y < y1; y++) for (let x = x0 + 1; x < x1; x++) {
      const p = y * w + x;
      if (!hole[p] && (hole[p - 1] || hole[p + 1] || hole[p - w] || hole[p + w])) grown.push(p);
    }
    for (const p of grown) hole[p] = 1;
  }

  // Undo the darkening.
  const band = Math.max(2, w / 210);
  const src = data.slice();
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const d = Math.hypot(x - cx, y - cy);
    const p = y * w + x;
    if (d <= radius - band && !hole[p]) for (let c = 0; c < 3; c++) data[p * 4 + c] = src[p * 4 + c] / THROUGH;
  }
  // The circle's own soft edge: blend across it from both sides.
  const read = (x: number, y: number, c: number) => {
    const ix = Math.min(w - 2, Math.max(0, Math.floor(x)));
    const iy = Math.min(h - 2, Math.max(0, Math.floor(y)));
    const fx = x - ix;
    const fy = y - iy;
    const v = (a: number, b: number) => data[((iy + b) * w + ix + a) * 4 + c];
    return (v(0, 0) * (1 - fx) + v(1, 0) * fx) * (1 - fy) + (v(0, 1) * (1 - fx) + v(1, 1) * fx) * fy;
  };
  const rim: [number, number[]][] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const d = Math.hypot(x - cx, y - cy);
    if (Math.abs(d - radius) >= band) continue;
    const ux = (x - cx) / d;
    const uy = (y - cy) / d;
    const t = (d - (radius - band)) / (2 * band);
    const a = radius - band - 1.5;
    const b = radius + band + 1.5;
    rim.push([y * w + x, [0, 1, 2].map((c) => read(cx + ux * a, cy + uy * a, c) * (1 - t) + read(cx + ux * b, cy + uy * b, c) * t)]);
  }
  for (const [p, v] of rim) for (let c = 0; c < 3; c++) data[p * 4 + c] = v[c];

  fill(px, hole, x0, y0, x1, y1);
  return true;
}

/** The radius to a fraction of a pixel, from where the darkening is half done. */
function edge({ data, width: w, height: h }: Pixels, near: number): number {
  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  const mean = (r: number) => {
    let s = 0;
    for (let a = 0; a < 720; a++) {
      const t = (a / 720) * Math.PI * 2;
      const i = (Math.round(cy + r * Math.sin(t)) * w + Math.round(cx + r * Math.cos(t))) * 4;
      s += data[i] + data[i + 1] + data[i + 2];
    }
    return s;
  };
  const inside = mean(near - 5);
  const outside = mean(near + 5);
  const half = (inside + outside) / 2;
  for (let r = near - 4; r < near + 4; r += 0.25) if (mean(r) >= half) return r;
  return near;
}

/** Fills a small hole with matching bits of the picture around it, outside in. */
function fill({ data, width: w, height: h }: Pixels, hole: Uint8Array, x0: number, y0: number, x1: number, y1: number) {
  const half = Math.max(3, Math.round(w / 130));
  const left = Math.max(half, x0 - half * 4);
  const right = Math.min(w - 1 - half, x1 + half * 4);
  const top = Math.max(half, y0 - half * 4);
  const bottom = Math.min(h - 1 - half, y1 + half * 4);
  const original = hole.slice();
  const usable: number[] = [];
  for (let y = top; y <= bottom; y += 2) for (let x = left; x <= right; x += 2) {
    let clean = true;
    for (let dy = -half; clean && dy <= half; dy += half) for (let dx = -half; dx <= half; dx += half) if (original[(y + dy) * w + x + dx]) { clean = false; break; }
    if (clean) usable.push(y * w + x);
  }
  if (!usable.length) return;
  const confidence = new Float32Array(w * h).fill(1);
  let left_ = 0;
  for (let p = 0; p < hole.length; p++) if (hole[p]) { confidence[p] = 0; left_++; }

  while (left_ > 0) {
    // Start where most is known around the spot and a strong line runs into it.
    let pick = -1;
    let bestScore = -1;
    for (let y = y0 + 1; y < y1; y++) for (let x = x0 + 1; x < x1; x++) {
      const p = y * w + x;
      if (!hole[p] || !(!hole[p - 1] || !hole[p + 1] || !hole[p - w] || !hole[p + w])) continue;
      let c = 0;
      let nx = 0;
      let ny = 0;
      let gx = 0;
      let gy = 0;
      let g = 0;
      for (let dy = -half; dy <= half; dy++) for (let dx = -half; dx <= half; dx++) {
        const q = (y + dy) * w + x + dx;
        c += confidence[q];
        if (hole[q]) { nx += dx; ny += dy; continue; }
        if (hole[q - 1] || hole[q + 1] || hole[q - w] || hole[q + w]) continue;
        const l = (k: number) => data[k * 4] * 0.3 + data[k * 4 + 1] * 0.59 + data[k * 4 + 2] * 0.11;
        const ax = l(q + 1) - l(q - 1);
        const ay = l(q + w) - l(q - w);
        const m = ax * ax + ay * ay;
        if (m > g) { g = m; gx = ax; gy = ay; }
      }
      const n = Math.hypot(nx, ny) || 1;
      const line = Math.abs((-gy * nx + gx * ny) / n) / 255;
      const score = (c / (2 * half + 1) ** 2) * (line + 0.05);
      if (score > bestScore) { bestScore = score; pick = p; }
    }
    if (pick < 0) return;

    const known: number[] = [];
    const missing: number[] = [];
    let conf = 0;
    for (let dy = -half; dy <= half; dy++) for (let dx = -half; dx <= half; dx++) {
      const o = dy * w + dx;
      if (hole[pick + o]) missing.push(o);
      else known.push(o);
      conf += confidence[pick + o];
    }
    conf /= (2 * half + 1) ** 2;
    let from = usable[0];
    let least = Infinity;
    const px = pick % w;
    const py = (pick - px) / w;
    for (const q of usable) {
      const qx = q % w;
      const qy = (q - qx) / w;
      // Slightly prefer food nearby.
      let sum = Math.hypot(qx - px, qy - py) * known.length * 0.6;
      for (const o of known) {
        const a = (pick + o) * 4;
        const b = (q + o) * 4;
        const d0 = data[a] - data[b];
        const d1 = data[a + 1] - data[b + 1];
        const d2 = data[a + 2] - data[b + 2];
        sum += d0 * d0 + d1 * d1 + d2 * d2;
        if (sum >= least) break;
      }
      if (sum < least) { least = sum; from = q; }
    }
    for (const o of missing) {
      for (let c = 0; c < 3; c++) data[(pick + o) * 4 + c] = data[(from + o) * 4 + c];
      hole[pick + o] = 0;
      confidence[pick + o] = conf;
      left_--;
    }
  }

  // Soften the seams a little.
  const done = data.slice();
  for (let y = y0 + 1; y < y1; y++) for (let x = x0 + 1; x < x1; x++) {
    const p = y * w + x;
    if (!original[p]) continue;
    for (let c = 0; c < 3; c++) {
      let s = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += done[(p + dy * w + dx) * 4 + c] * (dx ? 1 : 2) * (dy ? 1 : 2);
      data[p * 4 + c] = s / 16;
    }
  }
}
