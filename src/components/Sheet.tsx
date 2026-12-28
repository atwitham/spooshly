"use client";

import { useEffect } from "react";
import { X } from "lucide-react";

/**
 * Bottom sheet with a title, a scrolling body and an optional pinned action.
 * For steps inside one sheet, `tall` keeps its height the same and a new `step`
 * starts the body again from the top.
 */
export default function Sheet({
  title,
  onClose,
  children,
  footer,
  tall,
  step,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  tall?: boolean;
  step?: string;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/45" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={`sheet-in flex ${tall ? "h-[86dvh]" : "max-h-[86dvh]"} w-full max-w-[560px] flex-col rounded-t-[28px] bg-bg shadow-sheet`}
        style={{ paddingBottom: "calc(14px + env(safe-area-inset-bottom))" }}
      >
        <div className="flex flex-none items-center justify-between px-5 pb-2 pt-4">
          <h2 className="d m-0 text-xl font-extrabold">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="btn-ghost h-11 w-11">
            <X size={20} aria-hidden />
          </button>
        </div>
        <div key={step} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-3">{children}</div>
        {footer && <div className="flex-none px-5 pt-2">{footer}</div>}
      </div>
    </div>
  );
}
