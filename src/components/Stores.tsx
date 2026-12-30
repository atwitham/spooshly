"use client";

import { useCallback, useEffect, useState } from "react";
import { Store } from "lucide-react";
import { api } from "@/lib/api";
import { useHowIShop } from "@/lib/useHowIShop";
import { forgetKroger } from "@/lib/krogerPicks";
import HowIShopFields from "./HowIShop";

/** Settings › Stores: connect a store, and say what to pick there. How I shop counts for every store. */
export default function Stores() {
  const how = useHowIShop();
  const [status, setStatus] = useState<{ configured: boolean; connected: boolean } | null>(null);
  const [problem, setProblem] = useState(false);
  const check = useCallback(async () => {
    const r = await api<{ configured: boolean; connected: boolean }>("/api/kroger/status");
    if (r.ok) setStatus(r.data);
  }, []);
  useEffect(() => {
    check();
    setProblem(new URLSearchParams(window.location.search).get("problem") === "signin");
  }, [check]);

  // Nothing to connect to yet, so there's nothing to set.
  if (!status?.configured) return null;
  return (
    <section id="stores" aria-labelledby="stores-h" className="flex scroll-mt-4 flex-col gap-2">
      <h2 id="stores-h" className="eyebrow">
        Stores
      </h2>
      <div className="card flex min-h-[60px] items-center gap-3 px-4 py-2.5">
        <span className="flex h-9 w-9 flex-none items-center justify-center rounded-xl bg-info-tint text-info-ink">
          <Store size={20} strokeWidth={1.9} aria-hidden />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-[15px] font-semibold">Kroger</span>
          <span className="text-xs text-muted">{status.connected ? "Connected on this phone" : "Fill your cart from your list"}</span>
        </span>
        {status.connected ? (
          <button
            type="button"
            aria-label="Disconnect Kroger"
            className="h-11 px-1 text-sm font-bold text-muted"
            onClick={async () => {
              await api("/api/kroger/disconnect", { method: "POST" });
              forgetKroger();
              await check();
            }}
          >
            Disconnect
          </button>
        ) : (
          <a href="/api/kroger/connect?from=settings" aria-label="Connect Kroger" className="btn-primary h-11 px-5 text-[15px]">
            Connect
          </a>
        )}
      </div>
      {problem && !status.connected && (
        <p role="alert" className="mx-1 my-0 text-[13px] font-semibold text-warn-ink">
          Kroger didn’t finish signing you in. Try connecting again.
        </p>
      )}
      <h3 className="mx-1 mb-0 mt-2 text-[15px] font-bold">How I shop</h3>
      <p className="mx-1 my-0 text-[13px] leading-snug text-muted">What Pick for me goes by. It’s yours alone, so others in your kitchen can choose their own.</p>
      <HowIShopFields {...how} />
    </section>
  );
}
