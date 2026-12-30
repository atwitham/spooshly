/**
 * "How I shop": what "Pick for me" goes by. Each person has their own, kept
 * with their Splooshly sign-in, so it follows them to a new phone. It says
 * nothing about a product, a store or a place.
 */
export interface HowIShop {
  by: "match" | "price" | "value";
  /** "close": only when it costs at most `extra` dollars more. */
  organic: "any" | "close" | "always";
  extra: number;
}

export const DEFAULT_SHOP: HowIShop = { by: "match", organic: "any", extra: 1 };
export const BY: { value: HowIShop["by"]; label: string; about: string }[] = [
  { value: "match", label: "Closest match", about: "The first product Kroger finds that fits." },
  { value: "price", label: "Lowest price", about: "The smallest price tag, even on a small pack." },
  { value: "value", label: "Best value", about: "The lowest price per ounce or count, so it can be a big pack." },
];
export const ORGANIC: { value: HowIShop["organic"]; label: string }[] = [
  { value: "any", label: "No preference" },
  { value: "close", label: "If close in price" },
  { value: "always", label: "If there is one" },
];
export const EXTRA = [0.5, 1, 2, 3];
export const extraLabel = (n: number) => (n < 1 ? `${Math.round(n * 100)}¢` : `$${n}`);

/** Whatever was saved, made safe to use. */
export function readShop(v: unknown): HowIShop {
  const s = (v && typeof v === "object" ? v : {}) as Partial<HowIShop>;
  return {
    by: BY.some((o) => o.value === s.by) ? s.by! : DEFAULT_SHOP.by,
    organic: ORGANIC.some((o) => o.value === s.organic) ? s.organic! : DEFAULT_SHOP.organic,
    extra: EXTRA.includes(s.extra as number) ? s.extra! : DEFAULT_SHOP.extra,
  };
}

/** "Best value, organic if it’s up to $1 more" */
export function shopLabel(s: HowIShop) {
  const by = BY.find((o) => o.value === s.by)!.label;
  return s.organic === "any" ? by : s.organic === "always" ? `${by}, organic when there is one` : `${by}, organic if it’s up to ${extraLabel(s.extra)} more`;
}
