/**
 * Kroger stores near this phone. Kroger's rules don't allow storing where a
 * shopper is, so the store is found again each time instead of being saved.
 */
import { api } from "./api";

export interface KrogerStore {
  id: string;
  name: string;
  address: string;
}
type Found = { ok: true; stores: KrogerStore[] } | { ok: false; error: string };

export async function findStoresBy(from: { zip: string } | { near: { lat: number; lon: number } }): Promise<Found> {
  const r = await api<{ locations: KrogerStore[] }>("/api/kroger/locations", { body: from });
  return r.ok ? { ok: true, stores: r.data.locations } : { ok: false, error: r.error };
}

/** About half a mile: enough to find a store, without sending an exact spot. */
const rough = (n: number) => Math.round(n * 100) / 100;

export async function findStoresHere(): Promise<Found> {
  if (!navigator.geolocation) return { ok: false, error: "This phone can’t share its location here. Enter your ZIP code." };
  const at = await new Promise<GeolocationPosition | GeolocationPositionError>((done) =>
    navigator.geolocation.getCurrentPosition(done, done, { timeout: 10_000, maximumAge: 600_000 })
  );
  if (!("coords" in at))
    return { ok: false, error: at.code === 1 ? "Your location is switched off for Splooshly. Enter your ZIP code." : "Your phone couldn’t find its location. Enter your ZIP code." };
  return findStoresBy({ near: { lat: rough(at.coords.latitude), lon: rough(at.coords.longitude) } });
}

/** True only when the phone already allows it, so looking never brings up a question. */
export async function locationAllowed() {
  try {
    return (await navigator.permissions.query({ name: "geolocation" })).state === "granted";
  } catch {
    return false;
  }
}

/** The street says which Kroger it is better than the store's own name does. */
export const storeLabel = (s: KrogerStore) => ({ id: s.id, name: s.address || s.name });
