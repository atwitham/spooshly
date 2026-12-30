"use client";

import { Leaf, Tag } from "lucide-react";
import { BY, EXTRA, type HowIShop, ORGANIC, extraLabel } from "@/lib/howIShop";

const row = "flex min-h-[60px] items-center gap-3 border-t border-divider px-4 py-2.5 first:border-t-0";
const ico = "flex h-9 w-9 flex-none items-center justify-center rounded-xl";
const sel = "h-11 min-w-0 max-w-[60%] rounded-xl border-0 bg-chip pl-3 pr-2 text-[15px] font-bold text-ink";

/** The choices "Pick for me" follows, in Settings and on Send to Kroger. */
export default function HowIShopFields({ shop, change, problem }: { shop: HowIShop; change: (p: Partial<HowIShop>) => void; problem: boolean }) {
  return (
    <>
      <div className="card overflow-hidden">
        <label className={row}>
          <span className={`${ico} bg-primary-tint text-primary`}>
            <Tag size={20} strokeWidth={1.9} aria-hidden />
          </span>
          <span className="flex-1 text-[15px] font-semibold">Pick by</span>
          <select className={sel} value={shop.by} onChange={(e) => change({ by: e.target.value as HowIShop["by"] })}>
            {BY.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className={row}>
          <span className={`${ico} bg-primary-tint text-primary`}>
            <Leaf size={20} strokeWidth={1.9} aria-hidden />
          </span>
          <span className="flex-1 text-[15px] font-semibold">Organic</span>
          <select className={sel} value={shop.organic} onChange={(e) => change({ organic: e.target.value as HowIShop["organic"] })}>
            {ORGANIC.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        {shop.organic === "close" && (
          <label className={row}>
            <span className="w-9 flex-none" aria-hidden />
            <span className="flex-1 text-[15px] font-semibold">Up to</span>
            <select className={sel} value={shop.extra} onChange={(e) => change({ extra: Number(e.target.value) })}>
              {EXTRA.map((n) => (
                <option key={n} value={n}>
                  {extraLabel(n)} more
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <p className="mx-1 mb-0 mt-2 text-[13px] leading-snug text-muted">
        {BY.find((o) => o.value === shop.by)!.about}
        {shop.organic === "close" && " Organic is compared for the same amount when both packs show their size."}
      </p>
      {problem && (
        <p role="alert" className="mx-1 mb-0 mt-2 text-[13px] font-semibold leading-snug text-warn-ink">
          That wasn’t saved, so it lasts only until you close Splooshly. Check your connection and choose it again.
        </p>
      )}
    </>
  );
}
