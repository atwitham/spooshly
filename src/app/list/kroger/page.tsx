"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, ExternalLink, MapPin, Search, SlidersHorizontal, Sparkles } from "lucide-react";
import { useKitchen } from "@/lib/KitchenProvider";
import { api } from "@/lib/api";
import { shopLabel } from "@/lib/howIShop";
import { useHowIShop } from "@/lib/useHowIShop";
import { type KrogerPick, krogerKey, useKrogerPicks } from "@/lib/krogerPicks";
import { type KrogerStore, findStoresBy, findStoresHere, locationAllowed, storeLabel } from "@/lib/nearestStore";
import type { ShoppingListItem } from "@/lib/types";
import { showFractions } from "@/lib/ingredients";
import { showRow } from "@/lib/shopName";
import { unitPrice } from "@/lib/unitPrice";
import { useMeasures } from "@/lib/useMeasures";
import { pickForMe, wantsOrganic } from "@/lib/pickForMe";
import { FullScreen, Segmented, Spinner } from "@/components/ui";
import DatabaseStep from "@/components/DatabaseStep";
import HowIShopFields from "@/components/HowIShop";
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

  const { measures } = useMeasures();
  // Plain names find the right products; amounts and the rest are small print.
  const items = useMemo(
    () =>
      k.list
        .filter((l) => !l.checked)
        .map((l) => {
          const r = showRow(l, measures);
          return { ...l, item_name: r.title, quantity_text: r.small || null };
        }),
    [k.list, measures]
  );
  const pickFor = (l: ShoppingListItem): KrogerPick | undefined => kept.picks[krogerKey(l.item_name)];
  // Things already sent start unticked, since Kroger's cart can't be read back.
  const get = (l: ShoppingListItem) => state[l.id] ?? { on: !kept.sent.includes(l.id), qty: 1 };
  const change = (l: ShoppingListItem, p: Partial<{ on: boolean; qty: number }>) => setState((s) => ({ ...s, [l.id]: { ...get(l), ...p } }));
  const ready = items.filter((l) => get(l).on && pickFor(l));
  // Two rows with the same name share one product, so it's asked for once.
  const unpicked = items.filter((l) => get(l).on && !pickFor(l)).filter((l, i, all) => all.findIndex((o) => krogerKey(o.item_name) === krogerKey(l.item_name)) === i);

  // Select all leaves out what's already in the cart, so nothing goes in twice by accident.
  const isSent = (l: ShoppingListItem) => kept.sent.includes(l.id);
  const selected = items.filter((l) => get(l).on);
  const fresh = items.filter((l) => !isSent(l));
  const selectable = fresh.length ? fresh : items;
  const allOn = selectable.every((l) => get(l).on);
  const leftOff = fresh.length ? items.filter((l) => isSent(l) && !get(l).on).length : 0;
  const selectAll = () => setState(Object.fromEntries(items.map((l) => [l.id, { ...get(l), on: !allOn && (selectable.includes(l) || get(l).on) }])));

  // Going through every item that needs a product. The items are fixed when it starts, so Back works.
  const finder = useFinder(kept.store?.id ?? "");
  const [order, setOrder] = useState<Order>("match");
  const [walk, setWalk] = useState<{ ids: string[]; at: number } | null>(null);
  const steps = walk ? walk.ids.flatMap((id) => items.find((l) => l.id === id) ?? []) : [];
  const step = walk ? steps[walk.at] : undefined;
  const move = (by: 1 | -1) => setWalk(walk && walk.at + by < steps.length ? { ...walk, at: Math.max(0, walk.at + by) } : null);
  function startWalk() {
    setWalk({ ids: unpicked.map((l) => l.id), at: 0 });
    if (!kept.store && !noStore) setStore(true);
  }
  const closeWalk = useCallback(() => setWalk(null), []);
  // The next two items load ahead, so a tap brings the next one in at once.
  const ahead = walk && !store ? steps.slice(walk.at + 1, walk.at + 3).map((l) => l.item_name).join("\n") : "";
  useEffect(() => {
    for (const name of ahead ? ahead.split("\n") : [])
      finder.find(name).then((f) => {
        for (const p of f.list.slice(0, 6)) if (p.image_url) new Image().src = p.image_url;
      });
  }, [ahead, finder]);

  // One tap that picks a product for everything still open, by the choices in How I shop. "store" waits for a store, since prices need one.
  const [best, setBest] = useState<"store" | { done: number; total: number } | null>(null);
  const [bestDone, setBestDone] = useState<{ picked: number; unclear: string[]; failed: number } | null>(null);
  const running = best !== null && best !== "store";
  // Asking again for these would find the same, so they're left to choose by hand.
  const tryable = unpicked.filter((l) => !bestDone?.unclear.includes(krogerKey(l.item_name)));
  const how = useHowIShop();
  // Opens by itself once, right after connecting, for someone who hasn't chosen yet.
  const [asking, setAsking] = useState(params.get("connected") === "1" && !how.chosen);
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  function startBest() {
    setBestDone(null);
    setBest("store");
    if (!kept.store && !noStore) setStore(true);
  }
  async function runBest() {
    const names = tryable.map((l) => l.item_name);
    const { shop } = how;
    const out = { picked: 0, unclear: [] as string[], failed: 0 };
    let done = 0;
    setBest({ done, total: names.length });
    const queue = [...names];
    // A few at a time, so a long list is quick without flooding Kroger.
    await Promise.all(
      [0, 1, 2, 3].map(async () => {
        for (let name = queue.shift(); name !== undefined && !gone.current; name = queue.shift()) {
          const f = await finder.find(name);
          // Organic ones can sit far down Kroger's list, so they get a search of their own.
          const more = !f.err && wantsOrganic(name, shop, f.list) ? (await finder.find(`organic ${name}`)).list : [];
          const p = pickForMe(name, [...f.list, ...more.filter((m) => !f.list.some((x) => x.upc === m.upc))], shop);
          if (p) {
            kept.pickIfNone(name, { upc: p.upc, description: p.description, size: p.size, price: p.price, auto: JSON.stringify(shop) });
            out.picked++;
          } else if (f.err) out.failed++;
          else out.unclear = [...out.unclear, krogerKey(name)];
          if (!gone.current) setBest({ done: ++done, total: names.length });
        }
      })
    );
    if (gone.current) return;
    setBest(null);
    setBestDone(out);
  }
  const run = useRef(runBest);
  run.current = runBest;
  const canRun = best === "store" && !store && (!!kept.store || noStore);
  useEffect(() => {
    if (canRun) run.current();
  }, [canRun]);

  const doneAsking = useCallback(() => setAsking(false), []);
  // Picks made by other choices are made again. The shopper's own picks and what's already in the cart stay.
  const now = JSON.stringify(how.shop);
  const outdated = !asking && best === null && sent === null && items.some((l) => !isSent(l) && (pickFor(l)?.auto ?? now) !== now);
  const again = useRef(() => {});
  again.current = () => {
    kept.dropAuto(items.filter(isSent).map((l) => krogerKey(l.item_name)));
    startBest();
  };
  useEffect(() => {
    if (outdated) again.current();
  }, [outdated]);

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
  // Closed without choosing: with prices still undecided, going through the items stops too.
  const undecided = !kept.store && !noStore;
  const cancelStore = useCallback(() => {
    closeStore();
    setBest((b) => (b === "store" ? null : b));
    if (undecided) setWalk(null);
  }, [closeStore, undecided]);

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
    running ? (
      <button type="button" disabled className="btn-primary h-[54px] w-full rounded-[18px] text-base shadow-glow">
        Picking {Math.min(best.done + 1, best.total)} of {best.total}…
      </button>
    ) : ready.length === 0 && unpicked.length > 0 ? (
      <button type="button" onClick={startWalk} className="btn-primary h-[54px] w-full rounded-[18px] text-base shadow-glow">
        Choose {unpicked.length} product{unpicked.length === 1 ? "" : "s"}
      </button>
    ) : (
      <button type="button" onClick={send} disabled={busy || ready.length === 0} className="btn-primary h-[54px] w-full rounded-[18px] text-base shadow-glow">
        {busy ? "Sending…" : ready.length ? `Add ${ready.length} to my Kroger cart` : "Select an item first"}
      </button>
    )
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
            <button type="button" onClick={() => setStore(true)} disabled={running} className="flex min-h-[44px] items-center gap-2 text-left text-sm font-semibold text-muted">
              <MapPin size={17} className="flex-none text-primary" aria-hidden />
              {kept.store ? (
                <span>
                  {kept.store.name} · <span className="font-bold text-primary">Change</span>
                </span>
              ) : (
                <span className="font-bold text-primary">{finding ? "Finding your nearest store…" : "Choose your store to see its items and prices"}</span>
              )}
            </button>
            {bestDone && !running && (
              <p role="status" className="m-0 flex items-start gap-2.5 rounded-[20px] bg-primary-tint px-4 py-3 text-sm font-semibold leading-snug">
                {bestDone.picked > 0 && <Check size={18} strokeWidth={3} className="flex-none text-primary" aria-hidden />}
                <span>
                  {bestDone.picked > 0 && `Picked ${bestDone.picked} for you. Give ${bestDone.picked === 1 ? "it" : "them"} a look below, and tap Change to swap one. `}
                  {bestDone.unclear.length > 0 && `${bestDone.unclear.length} had no clear match, so ${bestDone.unclear.length === 1 ? "that one is" : "those are"} yours to choose. `}
                  {bestDone.failed > 0 && `Kroger didn’t answer for ${bestDone.failed}. Try again in a moment.`}
                </span>
              </p>
            )}
            {!running && (unpicked.length > 0 || bestDone) && (
              <button type="button" onClick={() => setAsking(true)} className="flex min-h-[44px] items-center gap-2 text-left text-sm font-semibold text-muted">
                <SlidersHorizontal size={17} className="flex-none text-primary" aria-hidden />
                <span>
                  How I shop: {shopLabel(how.shop).toLowerCase()} · <span className="font-bold text-primary">Change</span>
                </span>
              </button>
            )}
            {unpicked.length > 0 && !running && (
              <>
                <div className="flex flex-col gap-2.5 rounded-[20px] bg-primary-tint p-3">
                  <span className="px-1 pt-0.5 text-[15px] font-bold leading-snug">{unpicked.length === 1 ? "1 item needs a product" : `${unpicked.length} items need a product`}</span>
                  <div className="flex gap-2">
                    {tryable.length > 0 && (
                      <button type="button" onClick={startBest} className="btn-primary h-12 flex-1 gap-1.5 px-3 text-[15px]">
                        <Sparkles size={17} className="flex-none" aria-hidden />
                        Pick for me
                      </button>
                    )}
                    <button type="button" onClick={startWalk} className={`${tryable.length ? "btn-ghost" : "btn-primary"} h-12 flex-1 gap-1 px-3 text-[15px]`}>
                      {unpicked.length === 1 ? "Choose it" : "One by one"}
                      <ChevronRight size={18} className="flex-none" aria-hidden />
                    </button>
                  </div>
                </div>
                <p className="m-0 text-[13px] leading-snug text-muted">Splooshly forgets your picks when you close it, because Kroger asks apps not to keep them.</p>
              </>
            )}
            <label className="flex min-h-[44px] items-center gap-3 px-3">
              <input
                type="checkbox"
                checked={allOn}
                ref={(el) => {
                  if (el) el.indeterminate = !allOn && selected.length > 0;
                }}
                onChange={selectAll}
                className="m-0 h-6 w-6 flex-none accent-primary"
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-[15px] font-bold leading-tight">Select all</span>
                {leftOff > 0 && <span className="text-xs text-muted">Leaves off {leftOff} already in your cart</span>}
              </span>
              <span className="flex-none text-[13px] text-muted">
                {selected.length} of {items.length}
              </span>
            </label>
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
                        {[l.quantity_text && showFractions(l.quantity_text), kept.sent.includes(l.id) ? "Already in your cart" : null].filter(Boolean).join(" · ")}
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
                          {pick.auto && <span className="block text-xs text-muted">Picked for you</span>}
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
      {asking && active && !store && (
        <Sheet
          title="How I shop"
          onClose={doneAsking}
          footer={
            <button type="button" onClick={doneAsking} className="btn-primary h-[52px] w-full text-base">
              Done
            </button>
          }
        >
          <p className="m-0 mb-3 text-sm leading-snug text-muted">Pick for me goes by this. It’s yours alone, and you can change it here or in Settings anytime.</p>
          <HowIShopFields {...how} />
        </Sheet>
      )}
      {picking && (
        <PickSheet
          item={picking}
          store={kept.store}
          finder={finder}
          order={order}
          onOrder={setOrder}
          chosen={pickFor(picking)?.upc}
          onPick={(p) => kept.pick(picking.item_name, p)}
          onStore={() => askStore(picking)}
          onClose={closePicker}
        />
      )}
      {walk && step && !store && (
        <WalkSheet
          item={step}
          at={walk.at}
          total={steps.length}
          store={kept.store}
          finder={finder}
          order={order}
          onOrder={setOrder}
          chosen={pickFor(step)?.upc}
          onPick={(p) => kept.pick(step.item_name, p)}
          onStore={() => setStore(true)}
          onMove={move}
          onClose={closeWalk}
        />
      )}
      {store && (
        <StoreSheet
          chosen={!!kept.store}
          onChoose={(s) => {
            kept.chooseStore(s);
            if (next) setPicking(next);
            closeStore();
          }}
          onSkip={
            (next || walk || best) && undecided
              ? () => {
                  setNoStore(true);
                  if (next) setPicking(next);
                  closeStore();
                }
              : undefined
          }
          onClose={cancelStore}
        />
      )}
    </FullScreen>
  );
}

type Found = { list: Pick[]; err: string | null };
/** Searches made while this screen is open. In memory only, so nothing from Kroger is kept. */
interface Finder {
  peek: (term: string) => Found | undefined;
  find: (term: string) => Promise<Found>;
}

function useFinder(storeId: string): Finder {
  const done = useRef(new Map<string, Found>());
  const asked = useRef(new Map<string, Promise<Found>>());
  return useMemo(() => {
    const key = (term: string) => `${storeId}|${term.trim().toLowerCase()}`;
    return {
      peek: (term) => done.current.get(key(term)),
      find: (term) => {
        const id = key(term);
        const before = asked.current.get(id);
        if (before) return before;
        const now = (async (): Promise<Found> => {
          const r = await api<{ products: Pick[] }>(`/api/kroger/products?${new URLSearchParams({ term, location: storeId })}`);
          // A failed search is asked again next time.
          if (!r.ok) {
            asked.current.delete(id);
            return { list: [], err: r.error };
          }
          const found = { list: r.data.products, err: null };
          done.current.set(id, found);
          return found;
        })();
        asked.current.set(id, now);
        return now;
      },
    };
  }, [storeId]);
}

type Order = "match" | "price";
interface PickProps {
  item: ShoppingListItem;
  store: { id: string; name: string } | null;
  finder: Finder;
  order: Order;
  onOrder: (o: Order) => void;
  /** The product chosen for this item so far. */
  chosen?: string;
  onPick: (p: KrogerPick) => void;
  onStore: () => void;
}

/** One item, opened from its own row. */
function PickSheet({ onClose, ...p }: PickProps & { onClose: () => void }) {
  return (
    <Sheet title={p.item.item_name} onClose={onClose}>
      <Products
        {...p}
        searchOpen
        onPick={(x) => {
          p.onPick(x);
          onClose();
        }}
      />
    </Sheet>
  );
}

/** Every item that still needs a product, one after another. A tap chooses and moves on. */
function WalkSheet({ at, total, onMove, onClose, ...p }: PickProps & { at: number; total: number; onMove: (by: 1 | -1) => void; onClose: () => void }) {
  const [searching, setSearching] = useState<string | null>(null);
  const footer = (
    <div className="grid grid-cols-3 gap-2">
      <button type="button" onClick={() => onMove(-1)} disabled={at === 0} className="btn-ghost h-[52px] gap-1 text-[15px] disabled:opacity-40">
        <ChevronLeft size={18} aria-hidden />
        Back
      </button>
      <button type="button" onClick={() => setSearching(searching === p.item.id ? null : p.item.id)} aria-expanded={searching === p.item.id} className="btn-ghost h-[52px] gap-1.5 text-[15px]">
        <Search size={17} aria-hidden />
        Search
      </button>
      <button type="button" onClick={() => onMove(1)} className="btn-ghost h-[52px] gap-1 text-[15px]">
        {p.chosen ? (at + 1 === total ? "Done" : "Next") : "Skip"}
        <ChevronRight size={18} aria-hidden />
      </button>
    </div>
  );
  return (
    <Sheet title={p.item.item_name} onClose={onClose} footer={footer} tall step={p.item.id}>
      <div className="mb-3 flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-track" aria-hidden>
          <div className="h-full rounded-full bg-primary" style={{ width: `${((at + 1) / total) * 100}%` }} />
        </div>
        <p role="status" className="m-0 flex-none text-[13px] font-semibold text-muted">
          <span className="sr-only">{p.item.item_name}, </span>
          {at + 1} of {total}
        </p>
      </div>
      {p.item.quantity_text && <p className="m-0 mb-3 text-sm text-muted">On your list: {showFractions(p.item.quantity_text)}</p>}
      <Products {...p} searchOpen={searching === p.item.id} onPicked={() => onMove(1)} />
    </Sheet>
  );
}

function Products({ item, store, finder, order, onOrder, chosen, onPick, onStore, searchOpen, onPicked }: PickProps & { searchOpen: boolean; onPicked?: () => void }) {
  const [term, setTerm] = useState(item.item_name);
  const [q, setQ] = useState(item.item_name);
  const [found, setFound] = useState<Found | null>(() => finder.peek(item.item_name) ?? null);
  const [tapped, setTapped] = useState<string | null>(null);
  const opened = useRef(Date.now());
  const list = found?.list.slice(0, 12);
  const priced = list?.some((p) => p.price !== null);
  const shown = order === "price" && priced ? [...list!].sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity)) : list;
  useEffect(() => {
    let current = true;
    setFound(finder.peek(term) ?? null);
    finder.find(term).then((f) => current && setFound(f));
    return () => {
      current = false;
    };
  }, [finder, term]);

  // The tick shows for a moment before the next item comes in.
  const picked = useRef(onPicked);
  picked.current = onPicked;
  useEffect(() => {
    if (!tapped) return;
    const t = setTimeout(() => picked.current?.(), 220);
    return () => clearTimeout(t);
  }, [tapped]);
  function tap(p: Pick) {
    // A double tap on one item must not also choose the next one.
    if (onPicked && (tapped || Date.now() - opened.current < 250)) return;
    onPick({ upc: p.upc, description: p.description, size: p.size, price: p.price });
    if (onPicked) setTapped(p.upc);
  }
  const nothing = list?.length === 0;
  return (
    <>
      {(searchOpen || nothing) && (
        <form
          className="mb-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            // The same words again are a second try after a failed search.
            if (q === term) finder.find(q).then(setFound);
            else setTerm(q);
          }}
        >
          <input type="search" aria-label="Search Kroger" autoFocus={!!onPicked && searchOpen} className="fld !h-12" value={q} onChange={(e) => setQ(e.target.value)} />
          <button type="submit" aria-label="Search" className="btn-primary h-12 w-12 flex-none">
            <Search size={20} aria-hidden />
          </button>
        </form>
      )}
      {!store && (
        <button type="button" onClick={onStore} className="mb-3 flex min-h-[44px] w-full items-center gap-2 rounded-2xl bg-primary-tint px-4 py-2 text-left text-sm font-bold text-primary">
          <MapPin size={17} className="flex-none" aria-hidden />
          Choose your store to see prices
        </button>
      )}
      {store && !onPicked && (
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
            onChange={onOrder}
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
      {!shown ? (
        <p className="py-6 text-center text-sm text-muted">Searching Kroger…</p>
      ) : nothing ? (
        <p className="py-6 text-center text-sm text-muted">{found?.err ?? "Nothing found. Try fewer words."}</p>
      ) : (
        <div className="card overflow-hidden py-1">
          {shown.map((p) => {
            const on = p.upc === (tapped ?? chosen);
            return (
              <button
                key={p.upc}
                type="button"
                aria-pressed={on}
                className={`flex min-h-[72px] w-full items-center gap-3 border-t border-divider px-3 py-2 text-left first:border-t-0 active:bg-primary-tint ${on ? "bg-primary-tint" : ""}`}
                onClick={() => tap(p)}
              >
                <span className="relative h-14 w-14 flex-none">
                  {p.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.image_url} alt="" className="h-14 w-14 rounded-xl object-contain" />
                  ) : (
                    <span className="block h-14 w-14 rounded-xl bg-soft" aria-hidden />
                  )}
                  {on && (
                    <span className="absolute -right-1 -top-1 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-white" aria-hidden>
                      <Check size={15} strokeWidth={3} />
                    </span>
                  )}
                </span>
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
            );
          })}
        </div>
      )}
    </>
  );
}

function StoreSheet({ chosen, onChoose, onSkip, onClose }: { chosen: boolean; onChoose: (s: { id: string; name: string }) => void; onSkip?: () => void; onClose: () => void }) {
  const [zip, setZip] = useState("");
  const [list, setList] = useState<KrogerStore[] | null>(null);
  const [looking, setLooking] = useState<"here" | "zip" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const choose = (s: KrogerStore) => onChoose(storeLabel(s));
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
