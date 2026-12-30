"use client";

import { useEffect, useState } from "react";

/** A person's photo, or the first letter of their name. */
export default function Avatar({ name, url, className }: { name: string; url?: string | null; className: string }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [url]);
  // eslint-disable-next-line @next/next/no-img-element
  if (url && !broken) return <img src={url} alt="" onError={() => setBroken(true)} className={`${className} flex-none object-cover`} />;
  return (
    <span aria-hidden className={`${className} flex flex-none items-center justify-center font-extrabold`}>
      {(name.trim() || "?").charAt(0).toUpperCase()}
    </span>
  );
}
