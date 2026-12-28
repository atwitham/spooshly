"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ExternalLink, MapPin, Search } from "lucide-react";
import { useKitchen } from "@/lib/KitchenProvider";
import { api } from "@/lib/api";
import { type KrogerPick, krogerKey, useKrogerPicks } from "@/lib/krogerPicks";
import { type KrogerStore, findStoresBy, findStoresHere, locationAllowed, storeLabel } from "@/lib/nearestStore";
import type { ShoppingListItem } from "@/lib/types";
import { unitPrice } from "@/lib/unitPrice";
import { FullScreen, Segmented, Spinner } from "@/components/ui";
import DatabaseStep from "@/components/DatabaseStep";
import Sheet from "@/components/Sheet";

type Status = { configured: boolean; connected: boolean };
type Pick = { upc: string; description: string; size: string | null; image_url: string | null; price: number | null; was: number | null };
const money = (n: number) => `$${n.toFixed(2)}`;

function KrogerSend() {
  const router = useRouter();
  const params = useSearchParams();
  const k = useKitchen();
  const kept = useKrogerPicks();
  const [status, setStatus] = useState<Status | null>(null);
  const [state, setState] = useState<Record<string, { on: boolean; qty: number }>>({});
  const [modality, setModality] = useState<"DELIVERY" | "PICKUP">("DELIVERY");
  const [picking, setPicking] = useState<ShoppingListItem | null>(null);
  const [store, setStore] = useState(false);
  // Prices need a store, so the first pick asks for one, then goes on to this item.
  const [next, setNext] = useState<ShoppingListItem | null>(null);
  const [noStore, setNoStore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(params.get("problem") === "signin" ? "Kroger didn’t finish signing you in. Try connecting again." : null);
  const [sent, setSent] = useState<number | null>(null);

  const check = useCallback(async () => {
    const r = await api<Status>("/api/kroger/status");
    setStatus(r.ok ? r.data : { configured: false, connected: false });
  }, []);
  useEffect(() => {
    check();
  }, [check]);

  const items = useMemo(() => k.list.filter((l) => !l.checked), [k.list]);
  const pickFor = (l: ShoppingListItem): KrogerPick | undefined => kept.picks[krogerKey(l.item_name)];
  // Things already sent start unticked, since Kroger's cart can't be read back.
  const get = (l: ShoppingListItem) => state[l.id] ?? { on: !kept.sent.includes(l.id), qty: 1 };
  const change = (l: ShoppingListItem, p: Partial<{ on: boolean; qty: number }>) => setState((s) => ({ ...s, [l.id]: { ...get(l), ...p } }));
  const ready = items.filter((l) => get(l).on && pickFor(l));
  const unpicked = items.filter((l) => get(l).on && !pickFor(l));

  function askStore(then: ShoppingListItem | null) {
    setPicking(null);
    setNext(then);
    setStore(true);
  }

  async function send() {
    if (busy || ready.length === 0) return;
    setBusy(true);
    setErr(null);
    const r = await api<{ ok: true }>("/api/kroger/cart", { body: { modality, items: ready.map((l) => ({ upc: pickFor(l)!.upc, quantity: get(l).qty })) } });
    if (!r.ok) {
      setErr(r.error);
      if (r.code === "reconnect") await check();
      setBusy(false);
      return;
    }
    setSent(ready.length);
    kept.markSent(ready.map((l) => l.id));
    setState({});
    setBusy(false);
  }

  const closePicker = useCallback(() => setPicking(null), []);
  const closeStore = useCallback(() => {
    setStore(false);
    setNext(null);
  }, []);

  const active = k.ready && k.extras.ready && status?.configured && status.connected && sent === null;

  // The store can't be saved, but a phone that already allows its location can find it again.
  const { suggestStore } = kept;
  const wantsStore = !!active && items.length > 0 && !kept.store;
  const [finding, setFinding] = useState(false);
  const looked = useRef(false);
  useEffect(() => {
    if (!wantsStore || looked.current) return;
    looked.current = true;
    (async () => {
      if (!(await locationAllowed())) return;
      setFinding(true);
      const r = await findStoresHere();
      if (r.ok && r.stores[0]) suggestStore(storeLabel(r.stores[0]));
      setFinding(false);
    })();
  }, [wantsStore, suggestStore]);
  const header = (
    <header className="flex items-center justify-between px-4 pb-2 pt-3.5">
      <button type="button" onClick={() => router.replace("/list")} className="btn-ghost h-11 px-3.5 text-[15px]">
        {sent === null ? "Cancel" : "Done"}
      </button>
      <h1 className="d m-0 text-[19px] font-extrabold">Send to Kroger</h1>
      <span className="w-[76px]" />
    </header>
  );
  const footer = active ? (
    <button type="button" onClick={send} disabled={busy || ready.length === 0} className="btn-primary h-[54px] w-full rounded-[18px] text-base shadow-glow">
      {busy ? "Sending…" : ready.length ? `Add ${ready.length} to my Kroger cart` : "Choose a Kroger item first"}
    </button>
  ) : undefined;

  return (
    <FullScreen header={header} footer={footer}>
      <div className="flex flex-col gap-3.5 px-5 pb-8 pt-3">
        {err && (
          <p role="alert" className="m-0 rounded-2xl bg-warn-tint px-4 py-3 text-sm font-semibold leading-snug text-warn-ink">
            {err}
          </p>
        )}
        {!k.ready || !status ? (
          <Spinner />
        ) : !k.extras.ready ? (
          <DatabaseStep what="Send to Kroger" />
        ) : !status.configured ? (
          <div className="card p-5">
            <h2 className="d m-0 text-lg font-extrabold">Kroger isn’t set up yet</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">Splooshly needs a free Kroger developer app before it can fill your cart. The steps are in the project’s README under “Send to Kroger”.</p>
          </div>
        ) : sent !== null ? (
          <div className="flex flex-col items-center gap-4 pt-12 text-center" role="status">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-primary text-white">
              <Check size={32} strokeWidth={3} aria-hidden />
            </span>
            <div className="d text-2xl font-extrabold">
              {sent} item{sent === 1 ? "" : "s"} in your Kroger cart
            </div>
            <p className="m-0 max-w-[300px] text-[15px] leading-relaxed text-muted">Review the cart and check out with Kroger. Nothing is ordered until you do.</p>
            <a href="https://www.kroger.com/cart" target="_blank" rel="noopener noreferrer" className="btn-primary h-[52px] px-6 text-base">
              Open my Kroger cart
              <ExternalLink size={18} aria-hidden />
            </a>
          </div>
        ) : !status.connected ? (
          <div className="flex flex-col gap-3 rounded-[26px] bg-primary-tint p-5">
            <h2 className="d m-0 text-xl font-extrabold">Connect Kroger</h2>
            <p className="m-0 text-[15px] leading-relaxed text-[#2E4A3B]">Sign in on Kroger’s own page once on this phone. Splooshly can then add to your cart. It can’t see your cart, place an order or see your card.</p>
            <a href="/api/kroger/connect" className="btn-primary h-[52px] text-base">
              Sign in to Kroger
            </a>
          </div>
        ) : items.length === 0 ? (
          <p className="pt-8 text-center text-[15px] text-muted">Your shopping list is empty.</p>
        ) : (
          <>
            <Segmented
              label="How you’ll get it"
              value={modality}
              onChange={setModality}
              options={[
                { value: "DELIVERY", label: "Delivery" },
                { value: "PICKUP", label: "Pickup" },
              ]}
            />
            <button type="button" onClick={() => setStore(true)} className="flex min-h-[44px] items-center gap-2 text-left text-sm font-semibold text-muted">
              <MapPin size={17} className="flex-none text-primary" aria-hidden />
              {kept.store ? (
                <span>
                  {kept.store.name} · <span className="font-bold text-primary">Change</span>
                </span>
              ) : (
                <span className="font-bold text-primary">{finding ? "Finding your nearest store…" : "Choose your store to see its items and prices"}</span>
              )}
            </button>
            {unpicked.length > 0 && <p className="m-0 text-sm leading-snug text-muted">Choose the Kroger item for each thing. Splooshly forgets your picks when you close it, because Kroger asks apps not to keep them.</p>}
            {items.map((l) => {
              const pick = pickFor(l);
              const s = get(l);
              return (
                <div key={l.id} className={`card flex flex-col gap-2 p-3 ${s.on ? "" : "opacity-60"}`}>
                  <div className="flex items-center gap-3">
                    <input type="checkbox" aria-label={`Send ${l.item_name}`} checked={s.on} onChange={(e) => change(l, { on: e.target.checked })} className="m-0 h-6 w-6 flex-none accent-primary" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-[15px] font-bold leading-tight">{l.item_name}</span>
                      <span className="text-xs text-muted">
                        {[l.quantity_text, kept.sent.includes(l.id) ? "Already in your cart" : null].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    {pick && s.on && (
                      <div className="flex h-10 flex-none items-center rounded-2xl bg-ink px-1 text-white" role="group" aria-label={`${l.item_name} quantity`}>
                        <button type="button" aria-label="Fewer" onClick={() => change(l, { qty: Math.max(1, s.qty - 1) })} className="h-10 w-8 text-xl text-accent">
                          −
                        </button>
                        <span className="d w-6 text-center font-extrabold">{s.qty}</span>
                        <button type="button" aria-label="More" onClick={() => change(l, { qty: Math.min(50, s.qty + 1) })} className="h-10 w-8 text-xl text-accent">
                          +
                        </button>
                      </div>
                    )}
                  </div>
                  <button type="button" onClick={() => (kept.store || noStore ? setPicking(l) : askStore(l))} className="flex min-h-[44px] items-center gap-2.5 rounded-xl bg-chip px-3 py-1.5 text-left">
                    {pick ? (
                      <>
                        <span className="min-w-0 flex-1 text-[13px] leading-snug">
                          {pick.description}
                          {pick.size ? ` · ${pick.size}` : ""}
                        </span>
                        {pick.price ? <span className="flex-none text-[15px] font-bold">{money(pick.price)}</span> : null}
                        <span className="flex-none text-[13px] font-bold text-primary">Change</span>
                      </>
                    ) : (
                      <span className="text-sm font-bold text-primary">Choose Kroger item</span>
                    )}
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              className="h-11 text-sm font-bold text-muted"
              onClick={async () => {
                await api("/api/kroger/disconnect", { method: "POST" });
                kept.forget();
                await check();
              }}
            >
              Disconnect Kroger on this phone
            </button>
          </>
        )}
      </div>
      {picking && <PickSheet item={picking} store={kept.store} onPick={(p) => kept.pick(picking.item_name, p)} onStore={() => askStore(picking)} onClose={closePicker} />}
      {store && (
        <StoreSheet
          chosen={!!kept.store}
          onChoose={(s) => {
            kept.chooseStore(s);
            if (next) setPicking(next);
          }}
          onSkip={
            next && !noStore
              ? () => {
                  setNoStore(true);
                  setPicking(next);
                  closeStore();
                }
              : undefined
          }
          onClose={closeStore}
        />
      )}
    </FullScreen>
  );
}

function PickSheet({ item, store, onPick, onStore, onClose }: { item: ShoppingListItem; store: { id: string; name: string } | null; onPick: (p: KrogerPick) => void; onStore: () => void; onClose: () => void }) {
  const storeId = store?.id ?? "";
  const [q, setQ] = useState(item.item_name);
  const [list, setList] = useState<Pick[] | null>(null);
  const [order, setOrder] = useState<"match" | "price">("match");
  const priced = list?.some((p) => p.price !== null);
  const shown = order === "price" && priced ? [...list!].sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity)) : list;
  const [err, setErr] = useState<string | null>(null);
  const search = useCallback(
    async (term: string) => {
      setList(null);
      setErr(null);
      const r = await api<{ products: Pick[] }>(`/api/kroger/products?${new URLSearchParams({ term, location: storeId })}`);
      if (r.ok) setList(r.data.products);
      else {
        setList([]);
        setErr(r.error);
      }
    },
    [storeId]
  );
  useEffect(() => {
    search(item.item_name);
  }, [search, item.item_name]);
  return (
    <Sheet title={item.item_name} onClose={onClose}>
      <form
        className="mb-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          search(q);
        }}
      >
        <input type="search" aria-label="Search Kroger" className="fld !h-12" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="submit" aria-label="Search" className="btn-primary h-12 w-12 flex-none">
          <Search size={20} aria-hidden />
        </button>
      </form>
      {!store && (
        <button type="button" onClick={onStore} className="mb-3 flex min-h-[44px] w-full items-center gap-2 rounded-2xl bg-primary-tint px-4 py-2 text-left text-sm font-bold text-primary">
          <MapPin size={17} className="flex-none" aria-hidden />
          Choose your store to see prices
        </button>
      )}
      {store && (
        <button type="button" onClick={onStore} className="mb-2 flex min-h-[44px] w-full items-center gap-2 text-left text-sm font-semibold text-muted">
          <MapPin size={17} className="flex-none text-primary" aria-hidden />
          <span>
            Prices at {store.name} · <span className="font-bold text-primary">Change</span>
          </span>
        </button>
      )}
      {priced && (
        <div className="mb-3">
          <Segmented
            label="Order"
            value={order}
            onChange={setOrder}
            options={[
              { value: "match", label: "Best match" },
              { value: "price", label: "Lowest price" },
            ]}
          />
        </div>
      )}
      {store && list && list.length > 0 && !priced && (
        <p className="m-0 mb-3 text-sm text-muted">
          Kroger sent no prices for these at your store.{" "}
          <button type="button" onClick={onStore} className="font-bold text-primary">
            Try another store
          </button>
        </p>
      )}
      {shown === null ? (
        <p className="py-6 text-center text-sm text-muted">Searching Kroger…</p>
      ) : shown.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">{err ?? "Nothing found. Try fewer words."}</p>
      ) : (
        <div className="card overflow-hidden py-1">
          {shown.map((p) => (
            <button
              key={p.upc}
              type="button"
              className="flex min-h-[64px] w-full items-center gap-3 border-t border-divider px-3 py-2 text-left first:border-t-0"
              onClick={() => {
                onPick({ upc: p.upc, description: p.description, size: p.size, price: p.price });
                onClose();
              }}
            >
              {p.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.image_url} alt="" className="h-12 w-12 flex-none object-contain" />
              ) : (
                <span className="h-12 w-12 flex-none rounded-xl bg-soft" aria-hidden />
              )}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-[15px] font-semibold leading-snug">{p.description}</span>
                <span className="text-[13px] text-muted">{p.size}</span>
              </span>
              {p.price !== null ? (
                <span className="flex flex-none flex-col items-end text-right">
                  <span className={`text-base font-extrabold ${p.was ? "text-danger-ink" : ""}`}>
                    {p.was && <span className="sr-only">Sale price </span>}
                    {money(p.price)}
                  </span>
                  {p.was && <span className="text-xs text-muted">Sale, was {money(p.was)}</span>}
                  {unitPrice(p.price, p.size) && <span className="text-xs text-muted">{unitPrice(p.price, p.size)}</span>}
                </span>
              ) : (
                priced && <span className="flex-none text-[13px] text-muted">No price</span>
              )}
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}

function StoreSheet({ chosen, onChoose, onSkip, onClose }: { chosen: boolean; onChoose: (s: { id: string; name: string }) => void; onSkip?: () => void; onClose: () => void }) {
  const [zip, setZip] = useState("");
  const [list, setList] = useState<KrogerStore[] | null>(null);
  const [looking, setLooking] = useState<"here" | "zip" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const choose = (s: KrogerStore) => {
    onChoose(storeLabel(s));
    onClose();
  };
  async function look(where: "here" | "zip", code = zip) {
    if (looking) return;
    setLooking(where);
    setErr(null);
    setList(null);
    const r = where === "here" ? await findStoresHere() : await findStoresBy({ zip: code });
    setLooking(null);
    if (!r.ok) setErr(r.error);
    // The nearest store goes straight in. Someone changing stores gets the list.
    else if (where === "here" && !chosen && r.stores[0]) choose(r.stores[0]);
    else setList(r.stores);
  }
  return (
    <Sheet title="Your Kroger store" onClose={onClose}>
      <p className="m-0 mb-3 text-sm leading-snug text-muted">Kroger’s prices come from one store, for delivery too. Splooshly forgets it when you close the app, because Kroger asks apps not to keep it.</p>
      <button type="button" onClick={() => look("here")} disabled={looking !== null} className="btn-primary mb-3 h-12 w-full gap-2 text-[15px]">
        <MapPin size={18} aria-hidden />
        {looking === "here" ? "Looking nearby…" : "Use my location"}
      </button>
      <form
        className="mb-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          look("zip");
        }}
      >
        <input
          inputMode="numeric"
          name="postal-code"
          autoComplete="postal-code"
          aria-label="ZIP code"
          placeholder="Or a ZIP code"
          className="fld !h-12"
          value={zip}
          onChange={(e) => {
            // The phone can fill in a longer ZIP. All five digits are enough to look.
            const z = e.target.value.replace(/\D/g, "").slice(0, 5);
            setZip(z);
            if (z.length === 5 && z !== zip) look("zip", z);
          }}
        />
        <button type="submit" disabled={looking !== null} className="btn-ghost h-12 flex-none px-5">
          Find
        </button>
      </form>
      {looking === "zip" && <p className="py-4 text-center text-sm text-muted">Looking for stores…</p>}
      {err && (
        <p role="alert" className="text-sm font-semibold text-danger-ink">
          {err}
        </p>
      )}
      {list?.length === 0 && <p className="py-4 text-center text-sm text-muted">No Kroger stores nearby. Try another ZIP code.</p>}
      {list && list.length > 0 && (
        <div className="card overflow-hidden py-1">
          {list.map((s) => (
            <button
              key={s.id}
              type="button"
              className="flex min-h-[58px] w-full flex-col justify-center border-t border-divider px-4 py-2 text-left first:border-t-0"
              onClick={() => choose(s)}
            >
              <span className="text-[15px] font-bold">{s.name}</span>
              <span className="text-[13px] text-muted">{s.address}</span>
            </button>
          ))}
        </div>
      )}
      {onSkip && (
        <button type="button" onClick={onSkip} className="mt-2 h-11 w-full text-sm font-bold text-muted">
          Go on without prices
        </button>
      )}
    </Sheet>
  );
}

export default function KrogerPage() {
  return (
    <Suspense>
      <KrogerSend />
    </Suspense>
  );
}
