"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { addDays, format } from "date-fns";
import { AlertTriangle, Camera, ChevronDown, ClipboardPaste, Images } from "lucide-react";
import { useAuth } from "@/lib/AuthProvider";
import { useKitchen } from "@/lib/KitchenProvider";
import { addPackages, ensureProduct, saveSettings } from "@/lib/db";
import { saveMatches, takeOffList } from "@/lib/extras";
import { guessCategory, matchProduct } from "@/lib/match";
import { findExact, normalizedKey } from "@/lib/normalize";
import { parseReceipt, type ReceiptLine } from "@/lib/receipt";
import { CATEGORIES, type Category, type Product, type Unit, UNITS, categoryMeta } from "@/lib/types";
import { fmtNum, fromBase, unitKind } from "@/lib/units";
import { todayISO } from "@/lib/dates";
import { CategoryTile, FullScreen, Spinner } from "@/components/ui";
import DatabaseStep from "@/components/DatabaseStep";
import ProductCombobox from "@/components/ProductCombobox";

interface Row {
  id: number;
  raw: string;
  include: boolean;
  product: Product | null;
  /** Name for a new product, or what's typed while changing the match. */
  name: string;
  category: Category;
  size: string;
  unit: Unit;
  count: number;
  /** False when the match is a guess worth a look. */
  sure: boolean;
  done: boolean;
}

function amounts(line: Pick<ReceiptLine, "size" | "unit" | "count">, product: Product | null, category: Category): Pick<Row, "size" | "unit" | "count"> {
  const count = line.count;
  if (product) {
    if (line.size && line.unit && unitKind(line.unit) === product.unit_kind) return { size: fmtNum2(line.size), unit: line.unit, count };
    if (product.unit_kind === "count") return { size: product.default_package_size ? fmtNum(product.default_package_size) : "1", unit: "count", count };
    if (product.default_package_size) return { size: fmtNum(fromBase(product.default_package_size, product.display_unit)), unit: product.display_unit, count };
    return { size: "", unit: product.display_unit, count };
  }
  if (line.size && line.unit) return { size: fmtNum2(line.size), unit: line.unit, count };
  // Meat is tracked by weight; receipts often leave it off, so ask.
  if (category === "meat") return { size: "", unit: "lb", count };
  return { size: "1", unit: "count", count };
}
const fmtNum2 = (n: number) => String(Math.round(n * 100) / 100);
const sizeOf = (r: Row) => Number(r.size.replace(",", "."));

export default function ReceiptPage() {
  const router = useRouter();
  const { householdId, user } = useAuth();
  const k = useKitchen();
  const cameraRef = useRef<HTMLInputElement>(null);
  const libraryRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [showText, setShowText] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [blurry, setBlurry] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);

  function build(source: string) {
    const lines = parseReceipt(source);
    if (lines.length === 0) return false;
    setRows(
      lines.map((l, id) => {
        const m = matchProduct(l.raw, k.products, k.extras.matches, "receipt");
        const category = m.product?.category ?? guessCategory(l.name);
        return { id, raw: l.raw, include: !(m.confirmed && !m.product), product: m.product, name: m.product?.name ?? l.name, category, ...amounts(l, m.product, category), sure: m.confirmed || m.score >= 0.75, done: false };
      })
    );
    setErr(null);
    return true;
  }

  async function onPhotos(files: FileList | null) {
    const list = Array.from(files ?? []);
    if (!list.length) return;
    setErr(null);
    setProgress(0);
    try {
      const { readReceiptPhotos } = await import("@/lib/ocr");
      const r = await readReceiptPhotos(list, setProgress);
      setBlurry(!r.clear);
      if (!build(r.text)) setErr("I couldn’t find any items in that photo. Try again in brighter light with the receipt flat and filling the frame, or paste the text instead.");
    } catch {
      setErr("The photo reader didn’t start. Check your connection and try again, or paste the text instead.");
    } finally {
      setProgress(null);
    }
  }

  const included = rows?.filter((r) => r.include && !r.done) ?? [];
  const needsSize = included.filter((r) => !(sizeOf(r) > 0));
  const set = (id: number, patch: Partial<Row>) => setRows((p) => p!.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  const offList = useMemo(() => {
    const added = rows?.filter((r) => r.include) ?? [];
    return k.list.filter((l) => added.some((r) => (r.product ? l.product_id === r.product.id : false) || normalizedKey(l.item_name) === normalizedKey(r.product?.name ?? r.name)));
  }, [rows, k.list]);

  async function save() {
    if (!householdId || !rows || saving || included.length === 0) return;
    if (needsSize.length) {
      setOpen(needsSize[0].id);
      setErr(`Add a size for ${needsSize[0].name}, or untick it.`);
      document.getElementById(`row-${needsSize[0].id}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    setErr(null);
    const undos: (() => Promise<void>)[] = [];
    const learned: { raw: string; productId: string }[] = [];
    let done = rows.filter((r) => r.done).length;
    const total = done + included.length;
    setSaving(`Adding ${done} of ${total}…`);
    const queue = [...included];
    let failed = false;
    const one = async (r: Row) => {
      const product = r.product ?? findExact(r.name, k.products) ?? (await ensureProduct(householdId, r.name, r.category, r.unit));
      const meta = categoryMeta(product.category);
      const shelf = meta.dateKind === "expires" ? product.default_shelf_life_days ?? meta.shelfLifeDays : null;
      const res = await addPackages({
        householdId,
        userId: user?.id ?? null,
        product,
        typedName: product.name,
        category: product.category,
        size: sizeOf(r),
        unit: r.unit,
        count: r.count,
        expires: shelf ? format(addDays(new Date(), shelf), "yyyy-MM-dd") : null,
        addedAt: todayISO(),
        source: "receipt",
      });
      undos.push(res.undo);
      learned.push({ raw: r.raw, productId: product.id });
      set(r.id, { done: true, product });
      setSaving(`Adding ${++done} of ${total}…`);
    };
    // A few at a time: quick for a big shop, gentle on the connection.
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        for (let r = queue.shift(); r && !failed; r = queue.shift()) {
          try {
            await one(r);
          } catch {
            failed = true;
          }
        }
      })
    );
    try {
      await saveMatches(householdId, "receipt", learned);
      if (!failed) {
        undos.push(await takeOffList(offList));
        await saveSettings({ ...k.settings, household_id: householdId, last_trip_at: todayISO() });
      }
    } catch {
      /* the items are in; remembering and tidying the list can wait */
    }
    await k.reload();
    setSaving(null);
    if (failed) {
      setErr(`${done} of ${total} went in. The rest didn’t save, so tap Add again to finish.`);
      return;
    }
    k.toast(`Added ${total} item${total === 1 ? "" : "s"} to your kitchen`, async () => {
      for (const u of undos) await u();
    });
    router.replace("/kitchen");
  }

  const header = (
    <header className="flex items-center justify-between px-4 pb-2 pt-3.5">
      <button type="button" onClick={() => (rows && !saving ? setRows(null) : router.back())} className="btn-ghost h-11 px-3.5 text-[15px]">
        {rows ? "Start over" : "Cancel"}
      </button>
      <h1 className="d m-0 text-[19px] font-extrabold">{rows ? "Check the items" : "Import a receipt"}</h1>
      <span className="w-[76px]" />
    </header>
  );

  const footer = rows ? (
    <>
      {err && (
        <p role="alert" className="mb-2 text-center text-sm font-semibold text-danger-ink">
          {err}
        </p>
      )}
      <button type="button" onClick={save} disabled={!!saving || included.length === 0} className="btn-primary h-[54px] w-full rounded-[18px] text-base shadow-glow">
        {saving ?? `Add ${included.length} item${included.length === 1 ? "" : "s"} to kitchen`}
      </button>
    </>
  ) : undefined;

  return (
    <FullScreen header={header} footer={footer}>
      <div className="flex flex-col gap-3.5 px-5 pb-8 pt-3">
        {!k.ready ? (
          <Spinner />
        ) : !k.extras.ready ? (
          <DatabaseStep what="Receipt import" />
        ) : rows ? (
          <>
            {blurry && (
              <p role="status" className="m-0 flex items-start gap-2.5 rounded-2xl bg-warn-tint px-4 py-3 text-sm leading-snug text-warn-ink">
                <AlertTriangle size={19} className="mt-px flex-none" aria-hidden />
                That photo was hard to read, so some items may be wrong or missing. A flat receipt in bright light works best.
              </p>
            )}
            <p className="m-0 text-sm leading-snug text-muted">
              Untick anything you don’t track, and tap an item to change it. Splooshly remembers your fixes for next time.
              {offList.length > 0 && ` ${offList.length} item${offList.length === 1 ? "" : "s"} will come off your shopping list.`}
            </p>
            {rows.map((r) => (
              <ReceiptRow key={r.id} row={r} open={open === r.id} onOpen={() => setOpen(open === r.id ? null : r.id)} onChange={(patch) => set(r.id, patch)} />
            ))}
          </>
        ) : progress !== null ? (
          <div className="flex flex-col items-center gap-4 pt-16 text-center" role="status">
            <div className="d text-xl font-extrabold">Reading your receipt…</div>
            <div className="h-2.5 w-full max-w-[280px] overflow-hidden rounded-full bg-track">
              <div className="h-full rounded-full bg-bar transition-[width] duration-300" style={{ width: `${Math.max(6, Math.round(progress * 100))}%` }} />
            </div>
            <p className="m-0 max-w-[290px] text-sm leading-relaxed text-muted">This happens on your phone, so the photo stays private. The first time takes a little longer.</p>
          </div>
        ) : (
          <>
            {err && (
              <p role="alert" className="m-0 rounded-2xl bg-warn-tint px-4 py-3 text-sm font-semibold leading-snug text-warn-ink">
                {err}
              </p>
            )}
            <div className="flex flex-col gap-3 rounded-[26px] bg-primary-tint p-[18px]">
              <button type="button" onClick={() => cameraRef.current?.click()} className="btn-primary h-[56px] text-base">
                <Camera size={21} aria-hidden />
                Take a photo
              </button>
              <button type="button" onClick={() => libraryRef.current?.click()} className="btn-ghost h-[56px] gap-2 rounded-2xl text-base font-bold">
                <Images size={21} aria-hidden />
                Choose photos or screenshots
              </button>
              <p className="m-0 text-[13px] leading-snug text-[#2E4A3B]">Ordered online? Open the receipt in the store’s app, take a screenshot and choose it here. For a long receipt, choose several, top to bottom.</p>
            </div>
            <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" aria-label="Receipt photo" onChange={(e) => (onPhotos(e.target.files), (e.target.value = ""))} />
            <input ref={libraryRef} type="file" accept="image/*" multiple className="hidden" aria-label="Receipt images" onChange={(e) => (onPhotos(e.target.files), (e.target.value = ""))} />
            {showText ? (
              <div className="card flex flex-col gap-3 p-[18px]">
                <label className="flex flex-col gap-2">
                  <span className="d text-lg font-extrabold">Paste the receipt text</span>
                  <textarea rows={9} className="w-full rounded-2xl border-[1.5px] border-line bg-surface px-3.5 py-3 text-base leading-snug outline-none focus:border-primary" value={text} onChange={(e) => setText(e.target.value)} />
                </label>
                <button
                  type="button"
                  disabled={!text.trim()}
                  onClick={() => {
                    setBlurry(false);
                    if (!build(text)) setErr("I couldn’t find any items in that text.");
                  }}
                  className="btn-primary h-[52px] text-base"
                >
                  Find the items
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setShowText(true)} className="card flex min-h-[64px] items-center gap-3 px-4 text-left">
                <ClipboardPaste size={22} className="flex-none text-primary" aria-hidden />
                <span className="flex flex-col">
                  <span className="font-bold">Paste receipt text</span>
                  <span className="text-[13px] text-muted">From an email or an order page</span>
                </span>
              </button>
            )}
          </>
        )}
      </div>
    </FullScreen>
  );
}

function ReceiptRow({ row: r, open, onOpen, onChange }: { row: Row; open: boolean; onOpen: () => void; onChange: (p: Partial<Row>) => void }) {
  const isNew = !r.product;
  const missing = r.include && !(sizeOf(r) > 0);
  const label = r.product?.name ?? r.name;
  return (
    <div id={`row-${r.id}`} className={`card flex flex-col p-3 ${r.include && !r.done ? "" : "opacity-60"}`}>
      <div className="flex items-center gap-3">
        <input type="checkbox" aria-label={`Add ${label}`} disabled={r.done} checked={r.include} onChange={(e) => onChange({ include: e.target.checked })} className="m-0 h-6 w-6 flex-none accent-primary" />
        <button type="button" disabled={r.done} onClick={onOpen} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <CategoryTile category={r.product?.category ?? r.category} size={38} radius={12} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-[15px] font-bold leading-tight">{label}</span>
            <span className="mt-0.5 truncate text-xs text-muted">{r.raw}</span>
          </span>
          <span className="flex flex-none flex-col items-end gap-1">
            <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[13px] font-bold ${missing ? "bg-warn-tint text-warn-ink" : "bg-chip"}`}>
              {r.done ? "Added" : missing ? "Add size" : r.unit === "count" ? `${fmtNum(sizeOf(r) * r.count)}` : `${r.count > 1 ? `${r.count} × ` : ""}${r.size} ${r.unit}`}
            </span>
            {r.include && !r.done && (isNew || !r.sure) && <span className={`text-[11px] font-bold ${isNew ? "text-primary" : "text-warn-ink"}`}>{isNew ? "New item" : "Is this right?"}</span>}
          </span>
          <ChevronDown size={18} className={`flex-none text-muted transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
      </div>
      {open && !r.done && (
        <div className="mt-3 flex flex-col gap-2.5 border-t border-divider pt-3">
          <ProductCombobox
            id={`rc-${r.id}`}
            value={r.name}
            onChange={(name) => onChange({ name, product: null, sure: true })}
            onPick={(p) => onChange({ product: p, name: p.name, category: p.category, sure: true, include: true, ...(unitKind(r.unit) === p.unit_kind && sizeOf(r) > 0 ? {} : amounts({ size: null, unit: null, count: r.count }, p, p.category)) })}
            chosenId={r.product?.id ?? null}
            compact
          />
          {isNew && (
            <select aria-label="Category" className="fld !h-12" value={r.category} onChange={(e) => onChange({ category: e.target.value as Category })}>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          )}
          <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
            <input aria-label="Size" placeholder="Size" inputMode="decimal" className="fld !h-12" value={r.size} onChange={(e) => onChange({ size: e.target.value.replace(/[^0-9.,]/g, "") })} />
            <select aria-label="Unit" className="fld !h-12" value={r.unit} onChange={(e) => onChange({ unit: e.target.value as Unit })}>
              {UNITS.filter((u) => !r.product || unitKind(u) === r.product.unit_kind).map((u) => (
                <option key={u}>{u}</option>
              ))}
            </select>
            <div className="flex h-12 items-center rounded-2xl bg-ink px-1 text-white" role="group" aria-label="Packages">
              <button type="button" aria-label="Fewer packages" onClick={() => onChange({ count: Math.max(1, r.count - 1) })} className="h-11 w-8 text-xl text-accent">
                −
              </button>
              <span className="d w-6 text-center font-extrabold">{r.count}</span>
              <button type="button" aria-label="More packages" onClick={() => onChange({ count: Math.min(50, r.count + 1) })} className="h-11 w-8 text-xl text-accent">
                +
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
