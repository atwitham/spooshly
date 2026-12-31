"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy } from "lucide-react";
import { FullScreen } from "@/components/ui";

/** Always the app's own address, wherever this page is open: a shortcut made on a test copy has to keep working. */
const address = "https://spooshly.vercel.app/recipes/new#text=";

/** One-time setup of the iPhone shortcut that puts Splooshly in Facebook's share button. The shortcut's address format is read by lib/sharedRecipe.ts. */
export default function FromFacebookPage() {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
      setErr(false);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setErr(true);
    }
  }

  const b = (t: string) => <strong className="font-bold text-ink">{t}</strong>;
  const setup: React.ReactNode[] = [
    <>Open Apple’s {b("Shortcuts")} app, tap {b("+")} and name it {b("Send to Splooshly")}.</>,
    <>Tap the info button, turn on {b("Show in Share Sheet")}, then tap {b("Done")}. At the top, set it to receive {b("URLs")} only.</>,
    <>Add {b("Get Latest Screenshots")}. Leave it at 1.</>,
    <>Add {b("Extract Text from Image")}. It picks up the screenshot by itself.</>,
    <>Add {b("URL Encode")}. It picks up the text by itself.</>,
    <>
      Add {b("Open URLs")}. Paste the address below, then add {b("URL Encoded Text")}, type {b("&link=")} and add {b("Shortcut Input")}.
    </>,
  ];
  const use: React.ReactNode[] = [
    <>In Facebook, open the full caption and take a screenshot.</>,
    <>Tap {b("Share")}, then {b("More")}, then {b("Send to Splooshly")}.</>,
    <>Check the recipe and save it.</>,
  ];
  const list = (items: React.ReactNode[]) => (
    <ol className="m-0 flex list-none flex-col gap-3 p-0">
      {items.map((t, i) => (
        <li key={i} className="flex gap-3 text-[15px] leading-snug text-muted">
          <span className="d w-5 flex-none text-center text-base font-extrabold text-primary">{i + 1}</span>
          <span>{t}</span>
        </li>
      ))}
    </ol>
  );

  return (
    <FullScreen
      header={
        <header className="flex items-center justify-between px-4 pb-2 pt-3.5">
          <button type="button" onClick={() => router.back()} className="btn-ghost h-11 px-3.5 text-[15px]">
            Back
          </button>
          <h1 className="d m-0 text-[19px] font-extrabold">Send from Facebook</h1>
          <span className="w-[64px]" />
        </header>
      }
    >
      <div className="flex flex-col gap-4 px-5 pb-8 pt-3">
        <section className="flex flex-col gap-3 rounded-[26px] bg-primary-tint p-[18px]">
          <h2 className="d m-0 text-lg font-extrabold">Each time</h2>
          {list(use)}
        </section>
        <section className="card flex flex-col gap-4 p-[18px]">
          <h2 className="d m-0 text-lg font-extrabold">Set it up once</h2>
          {list(setup)}
          <div className="flex flex-col gap-2">
            <code className="block select-all break-all rounded-2xl bg-soft px-3.5 py-3 text-[13px] leading-snug">{address}</code>
            <button type="button" onClick={copy} className="btn-primary h-[52px] gap-2 text-base">
              {copied ? <Check size={19} aria-hidden /> : <Copy size={19} aria-hidden />}
              {copied ? "Copied" : "Copy the address"}
            </button>
            {err && <p role="alert" className="m-0 text-[13px] font-semibold text-warn-ink">It didn’t copy. Touch and hold the address to copy it.</p>}
          </div>
        </section>
        <p className="m-0 text-[13px] leading-snug text-muted">
          Your iPhone reads the screenshot itself. Nothing is sent to Splooshly until you save. It opens in your browser, so sign in there the first time.
        </p>
      </div>
    </FullScreen>
  );
}
