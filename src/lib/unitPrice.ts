/**
 * "$3.49 for 1 gal" → "2.7¢ per fl oz", so different package sizes can be
 * compared. Only plain sizes such as "16 oz" or "12 ct" are used: a size like
 * "12 ct / 12 fl oz" can mean each or all of them, so it gets no unit price.
 */
const UNITS: Record<string, [number, "oz" | "fl oz" | "each"]> = {
  oz: [1, "oz"],
  lb: [16, "oz"],
  lbs: [16, "oz"],
  g: [1 / 28.3495, "oz"],
  kg: [35.274, "oz"],
  "fl oz": [1, "fl oz"],
  pt: [16, "fl oz"],
  qt: [32, "fl oz"],
  gal: [128, "fl oz"],
  ml: [1 / 29.5735, "fl oz"],
  l: [33.814, "fl oz"],
  ltr: [33.814, "fl oz"],
  ct: [1, "each"],
  each: [1, "each"],
  ea: [1, "each"],
};

/** Price per ounce, fluid ounce or piece, as a number. */
export function perUnit(price: number | null, size: string | null): { each: number; unit: "oz" | "fl oz" | "each"; amount: number } | null {
  const m = size?.trim().toLowerCase().match(/^(\d+(?:\.\d+)?|\d*\.\d+|\d+\/\d+)\s*(fl\.?\s*oz|[a-z]+)\.?$/);
  if (!price || !m) return null;
  const [a, b] = m[1].split("/").map(Number);
  const unit = UNITS[m[2].replace(/^fl\.?\s*oz$/, "fl oz")];
  const amount = (b ? a / b : a) * (unit?.[0] ?? 0);
  return unit && amount ? { each: price / amount, unit: unit[1], amount } : null;
}

export function unitPrice(price: number | null, size: string | null): string | null {
  const u = perUnit(price, size);
  // One of something: the unit price is just the price.
  if (!u || (u.unit === "each" && u.amount === 1)) return null;
  const money = u.each < 1 ? `${(u.each * 100).toFixed(1).replace(/\.0$/, "")}¢` : `$${u.each.toFixed(2)}`;
  return u.unit === "each" ? `${money} each` : `${money} per ${u.unit}`;
}
