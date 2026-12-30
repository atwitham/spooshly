"use client";

import { useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { useAuth } from "@/lib/AuthProvider";
import { updateMyProfile } from "@/lib/db";
import { savePhoto, squarePhoto } from "@/lib/recipePhoto";
import Avatar from "./Avatar";
import Sheet from "./Sheet";

/** Settings › your name and photo, shown to the people in your kitchen. */
export default function ProfileSheet({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { householdId, displayName, avatarUrl, refreshMember } = useAuth();
  const [name, setName] = useState(displayName && !displayName.includes("@") ? displayName : "");
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [removed, setRemoved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => () => void (photo && URL.revokeObjectURL(photo.url)), [photo]);
  const shown = photo?.url ?? (removed ? null : avatarUrl);

  async function choose(file: File | undefined) {
    if (!file) return;
    setErr(null);
    try {
      const blob = await squarePhoto(file);
      setPhoto({ blob, url: URL.createObjectURL(blob) });
      setRemoved(false);
    } catch {
      setErr("That photo couldn’t be opened. Try another one.");
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !householdId || !name.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      await updateMyProfile(name, photo ? await savePhoto(photo.blob, householdId, "profile") : removed ? null : avatarUrl);
      refreshMember();
      onSaved();
      onClose();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "That didn’t save. Try again.");
      setBusy(false);
    }
  }

  return (
    <Sheet
      title="Your profile"
      onClose={onClose}
      footer={
        <button type="submit" form="profile" disabled={busy || !name.trim()} className="btn-primary h-[52px] w-full text-base">
          {busy ? "Saving…" : "Save"}
        </button>
      }
    >
      <form id="profile" onSubmit={save} className="flex flex-col gap-4">
        <div className="flex flex-col items-center gap-2.5">
          <button type="button" onClick={() => input.current?.click()} aria-label={shown ? "Change photo" : "Add a photo"} className="relative">
            <Avatar name={name} url={shown} className="d h-24 w-24 rounded-[30px] bg-accent text-[38px] text-ink" />
            <span className="absolute -bottom-1.5 -right-1.5 flex h-9 w-9 items-center justify-center rounded-full bg-primary text-white ring-4 ring-surface">
              <Camera size={17} strokeWidth={2.2} aria-hidden />
            </span>
          </button>
          <input ref={input} type="file" accept="image/*" aria-label="Profile photo" className="sr-only" tabIndex={-1} onChange={(e) => (choose(e.target.files?.[0]), (e.target.value = ""))} />
          {shown && (
            <button type="button" onClick={() => (setPhoto(null), setRemoved(true))} className="h-11 px-3 text-sm font-bold text-muted">
              Remove photo
            </button>
          )}
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="lbl">Your name</span>
          <input className="fld" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoComplete="given-name" placeholder="What people at home call you" />
        </label>
        <p className="m-0 text-[13px] leading-snug text-muted">The people in your kitchen see your name and photo.</p>
        {err && (
          <p role="alert" className="m-0 text-sm font-semibold text-danger-ink">
            {err}
          </p>
        )}
      </form>
    </Sheet>
  );
}
