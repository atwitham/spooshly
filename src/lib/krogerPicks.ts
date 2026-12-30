/**
 * What's chosen from Kroger, kept only until the app is closed. Kroger's
 * acceptable-use rules don't allow storing product picks, what was added to
 * a cart, or a shopper's location, so none of it goes to the database.
 * Session storage keeps it through the trip to Kroger's sign-in page.
 */
import { useCallback, useEffect, useState } from "react";
import { normalizedKey } from "./normalize";

export interface KrogerPick {
  upc: string;
  description: string;
  size: string | null;
  /** At the chosen store, when it was picked. */
  price?: number | null;
  /** Picked by "Pick for me", not by the shopper: the How I shop choices it went by. */
  auto?: string;
}
interface Kept {
  picks: Record<string, KrogerPick>;
  /** Shopping-list rows already added to the cart, so they aren't sent twice. */
  sent: string[];
  store: { id: string; name: string } | null;
}

const KEY = "splooshly:kroger";
const NONE: Kept = { picks: {}, sent: [], store: null };

function read(): Kept {
  try {
    return { ...NONE, ...(JSON.parse(sessionStorage.getItem(KEY) ?? "{}") as Partial<Kept>) };
  } catch {
    return NONE;
  }
}

/** Disconnected from another screen: what was picked goes too. */
export function forgetKroger() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
}

export const krogerKey = (itemName: string) => normalizedKey(itemName);

export function useKrogerPicks() {
  const [kept, setKept] = useState<Kept>(NONE);
  useEffect(() => setKept(read()), []);
  const save = useCallback(
    (change: (k: Kept) => Kept) =>
      setKept((k) => {
        const next = change(k);
        try {
          sessionStorage.setItem(KEY, JSON.stringify(next));
        } catch {
          // Private mode: it still lasts while this screen is open.
        }
        return next;
      }),
    []
  );
  // The nearest store fills in only where none has been chosen.
  const suggestStore = useCallback((store: NonNullable<Kept["store"]>) => save((k) => (k.store ? k : { ...k, store })), [save]);
  return {
    ...kept,
    suggestStore,
    pick: (itemName: string, p: KrogerPick) => save((k) => ({ ...k, picks: { ...k.picks, [krogerKey(itemName)]: p } })),
    // Only where nothing is chosen yet, so it never replaces the shopper's own choice.
    pickIfNone: (itemName: string, p: KrogerPick) => save((k) => (k.picks[krogerKey(itemName)] ? k : { ...k, picks: { ...k.picks, [krogerKey(itemName)]: p } })),
    // New choices in How I shop: what was picked by the old ones is picked again.
    dropAuto: (keep: string[]) => save((k) => ({ ...k, picks: Object.fromEntries(Object.entries(k.picks).filter(([n, p]) => !p.auto || keep.includes(n))) })),
    markSent: (ids: string[]) => save((k) => ({ ...k, sent: Array.from(new Set([...k.sent, ...ids])) })),
    // Prices belong to the store they came from, so another store clears them.
    chooseStore: (store: Kept["store"]) =>
      save((k) => ({ ...k, store, picks: store?.id === k.store?.id ? k.picks : Object.fromEntries(Object.entries(k.picks).map(([n, p]) => [n, { ...p, price: null }])) })),
    forget: () => save(() => NONE),
  };
}
