"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Link2 } from "lucide-react";
import { canPaste, readPaste } from "@/lib/paste";
import { onlyLink, postSite } from "@/lib/sharedRecipe";
import { centerOnFocus } from "./ui";

/** Who made the recipe and where it's from. All optional; nothing here is ever guessed. */
export default function CreditCard({
  credit,
  onCredit,
  link,
  onLink,
  open,
  onOpen,
}: {
  /** Null while recipes can't keep a name yet. */
  credit: string | null;
  onCredit: (v: string) => void;
  link: string;
  onLink: (v: string) => void;
  /** The link is being typed or changed. */
  open: boolean;
  onOpen: (v: boolean) => void;
}) {
  const [pasteable, setPasteable] = useState(false);
  const [msg, setMsg] = useState<{ text: string; calm?: boolean } | null>(null);
  useEffect(() => setPasteable(canPaste()), []);
  // The Save bar would cover it: bring it to the middle.
  const showIt = useCallback((el: HTMLParagraphElement | null) => el?.scrollIntoView({ block: "center", behavior: "smooth" }), []);
  const post = postSite(link);

  async function paste() {
    const p = await readPaste();
    const found = p.kind === "text" ? onlyLink(p.text) : null;
    if (found) {
      onLink(found);
      onOpen(false);
      return setMsg(null);
    }
    onOpen(true);
    setMsg(p.kind === "dismissed" ? { text: "Nothing pasted. Tap the button again, or type the link.", calm: true } : { text: "That isn’t a link. In the post, tap Share, then Copy link." });
  }

  const linked = (onMint: boolean) => (
    <div className={`flex min-h-[52px] items-center gap-2.5 rounded-2xl pl-4 pr-1.5 ${onMint ? "bg-surface" : "bg-primary-tint"}`}>
      <Check size={19} strokeWidth={2.8} className="flex-none text-primary" aria-hidden />
      <span className="flex-1 text-[15px] font-bold">{post ? `${post} post linked` : "Website linked"}</span>
      <button type="button" aria-label="Change the link" onClick={() => onOpen(true)} className="h-11 px-3 text-[15px] font-bold text-primary-press">
        Change
      </button>
    </div>
  );
  // A recipe website already names itself.
  if (link && !post && !credit?.trim() && !open) return linked(false);

  return (
    <section aria-labelledby="credit-h" className="flex flex-col gap-3 rounded-[26px] bg-primary-tint p-[18px]">
      <h2 id="credit-h" className="d m-0 text-lg font-extrabold">
        Credit the creator
      </h2>
      {credit !== null && (
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-bold text-[#2E4A3B]">Recipe by</span>
          <input className="fld" value={credit} maxLength={120} autoCapitalize="words" autoCorrect="off" onChange={(e) => onCredit(e.target.value)} onFocus={centerOnFocus} placeholder="Creator’s name (optional)" />
        </label>
      )}
      {link && !open ? (
        linked(true)
      ) : (
        <>
          {(open || !pasteable) && (
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-bold text-[#2E4A3B]">Original link</span>
              <input className="fld !text-[15px]" type="url" inputMode="url" autoCapitalize="none" autoCorrect="off" value={link} onChange={(e) => (onOpen(true), setMsg(null), onLink(e.target.value))} onFocus={centerOnFocus} placeholder="https:// (optional)" />
            </label>
          )}
          {pasteable && (
            <button type="button" onClick={paste} className="btn-outline h-[52px] gap-2 rounded-2xl text-base font-bold">
              <Link2 size={19} aria-hidden />
              Paste the post’s link
            </button>
          )}
          {msg && !msg.calm ? (
            <p ref={showIt} role="alert" className="m-0 rounded-2xl bg-warn-tint px-4 py-3 text-sm font-semibold leading-snug text-warn-ink">
              {msg.text}
            </p>
          ) : (
            <p role={msg ? "status" : undefined} className="m-0 text-[13px] leading-snug text-[#2E4A3B]">
              {msg?.text ?? "In the post: Share, then Copy link."}
            </p>
          )}
        </>
      )}
    </section>
  );
}
