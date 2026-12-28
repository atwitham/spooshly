"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, ListChecks, Pause, Play, Timer, X } from "lucide-react";
import { useKitchen } from "@/lib/KitchenProvider";
import { clock, timersIn } from "@/lib/cook";
import { convertText, readYield, showIngredient, stepsNameAmounts, yieldLabel } from "@/lib/measures";
import { Spinner } from "@/components/ui";
import { useMeasures } from "@/components/recipes";
import CookedSheet from "@/components/CookedSheet";
import Sheet from "@/components/Sheet";

/** Keeps the screen on while this page is open. */
function useAwake() {
  const [awake, setAwake] = useState(true);
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const get = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const l = await navigator.wakeLock.request("screen");
        if (gone) l.release();
        else lock = l;
        setAwake(true);
      } catch {
        setAwake(false);
      }
    };
    get();
    // The phone lets go of it whenever the app is left; ask again on return.
    document.addEventListener("visibilitychange", get);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", get);
      lock?.release().catch(() => {});
    };
  }, []);
  return awake;
}

interface Running {
  id: number;
  label: string;
  step: number;
  /** When it rings, or what's left while paused. */
  ends: number | null;
  left: number;
  rang: boolean;
}

export default function CookPage() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const router = useRouter();
  const k = useKitchen();
  const awake = useAwake();
  const [measures] = useMeasures();
  const [at, setAt] = useState(0);
  const [timers, setTimers] = useState<Running[]>([]);
  const [, tick] = useState(0);
  const [showIng, setShowIng] = useState(false);
  const [done, setDone] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const nextId = useRef(1);
  const recipe = k.extras.recipes.find((r) => r.id === id);
  const asked = Number(params.get("times"));
  const times = asked > 0 && asked <= 100 ? asked : 1;
  const steps = useMemo(() => recipe?.steps ?? [], [recipe]);
  const here = useMemo(() => timersIn(steps[at] ?? ""), [steps, at]);

  const ring = () => {
    navigator.vibrate?.([300, 150, 300, 150, 300]);
    const a = audio.current;
    if (!a) return;
    for (let i = 0; i < 6; i++) {
      const o = a.createOscillator();
      const g = a.createGain();
      const t = a.currentTime + i * 0.45;
      o.frequency.value = i % 2 ? 880 : 660;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.5, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
      o.connect(g).connect(a.destination);
      o.start(t);
      o.stop(t + 0.4);
    }
  };
  const going = timers.some((t) => t.ends !== null && !t.rang);
  useEffect(() => {
    if (!going) return;
    const i = setInterval(() => {
      const now = Date.now();
      setTimers((list) => {
        const due = list.filter((t) => t.ends !== null && !t.rang && t.ends <= now);
        return due.length ? list.map((t) => (due.includes(t) ? { ...t, rang: true } : t)) : list;
      });
      tick((n) => n + 1);
    }, 250);
    return () => clearInterval(i);
  }, [going]);
  const rung = timers.filter((t) => t.rang).length;
  const rangBefore = useRef(0);
  useEffect(() => {
    if (rung > rangBefore.current) ring();
    rangBefore.current = rung;
  }, [rung]);

  if (!k.ready) return <Spinner />;
  if (!recipe || steps.length === 0) return <p className="p-6 text-center text-muted">{recipe ? "This recipe has no steps yet." : "That recipe isn’t here any more."}</p>;

  const start = (label: string, seconds: number) => {
    // Phones only allow sound that a tap set up.
    try {
      audio.current ??= new AudioContext();
      audio.current.resume();
    } catch {
      /* it still shows and vibrates */
    }
    setTimers((t) => [...t, { id: nextId.current++, label, step: at, ends: Date.now() + seconds * 1000, left: seconds, rang: false }]);
  };
  const left = (t: Running) => (t.ends === null ? t.left : (t.ends - Date.now()) / 1000);
  const last = at === steps.length - 1;
  const y = readYield(recipe.servings);
  const text = convertText(steps[at], measures);

  return (
    <div className="mx-auto flex h-[100dvh] max-w-[640px] flex-col" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "calc(12px + env(safe-area-inset-bottom))" }}>
      <header className="flex flex-none items-center justify-between gap-3 px-4 pb-2 pt-3">
        <button type="button" aria-label="Leave cook mode" onClick={() => router.back()} className="btn-ghost h-12 w-12 flex-none">
          <X size={22} aria-hidden />
        </button>
        <span className="min-w-0 text-center">
          <span className="block truncate text-[15px] font-bold">{recipe.title}</span>
          <span className="block text-[13px] text-muted">
            Step {at + 1} of {steps.length}
            {times !== 1 ? ` · ${yieldLabel(y, times)}` : ""}
          </span>
        </span>
        <button type="button" aria-label="Show ingredients" onClick={() => setShowIng(true)} className="btn-ghost h-12 w-12 flex-none">
          <ListChecks size={22} aria-hidden />
        </button>
      </header>
      <div aria-hidden className="mx-4 flex flex-none gap-1">
        {steps.map((_, i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= at ? "bg-primary" : "bg-track"}`} />
        ))}
      </div>

      <main className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-6" aria-live="polite">
        <p className="m-0 my-auto whitespace-pre-line font-semibold leading-[1.35]" style={{ fontSize: text.length > 420 ? 21 : text.length > 220 ? 25 : 30 }}>
          {text}
        </p>
        {here.length > 0 && (
          <div className="flex flex-none flex-wrap gap-2.5">
            {here.map((t) => (
              <button key={t.seconds} type="button" onClick={() => start(t.label, t.seconds)} className="flex h-14 items-center gap-2 rounded-2xl bg-warn-tint px-5 text-lg font-bold text-warn-ink">
                <Timer size={22} aria-hidden />
                Start {t.label}
              </button>
            ))}
          </div>
        )}
        {times !== 1 && stepsNameAmounts([steps[at]]) && <p className="m-0 flex-none text-sm font-semibold text-warn-ink">Amounts in this step are for {yieldLabel(y, 1)}. The ingredient list has yours.</p>}
        {!awake && at === 0 && <p className="m-0 flex-none text-sm text-muted">This phone won’t let the screen stay on by itself, so it may dim.</p>}
      </main>

      {timers.length > 0 && (
        <div className="flex max-h-[34dvh] flex-none flex-col gap-2 overflow-y-auto px-4 pb-3">
          {timers.map((t) => (
            <div key={t.id} role={t.rang ? "alert" : "timer"} className={`flex min-h-[56px] items-center gap-2 rounded-2xl pl-4 pr-1.5 ${t.rang ? "bg-danger text-white" : "bg-ink text-white"}`}>
              <button type="button" onClick={() => setAt(t.step)} className="flex min-w-0 flex-1 flex-col text-left">
                <span className="d text-[22px] font-extrabold leading-none">{t.rang ? "Time’s up" : clock(left(t))}</span>
                <span className="text-xs">
                  Step {t.step + 1} · {t.label}
                </span>
              </button>
              {!t.rang && (
                <button
                  type="button"
                  aria-label={t.ends === null ? `Resume ${t.label} timer` : `Pause ${t.label} timer`}
                  onClick={() => setTimers((l) => l.map((x) => (x.id !== t.id ? x : x.ends === null ? { ...x, ends: Date.now() + x.left * 1000 } : { ...x, ends: null, left: left(x) })))}
                  className="flex h-11 w-11 flex-none items-center justify-center"
                >
                  {t.ends === null ? <Play size={20} aria-hidden /> : <Pause size={20} aria-hidden />}
                </button>
              )}
              <button type="button" aria-label={t.rang ? "Dismiss timer" : `Cancel ${t.label} timer`} onClick={() => setTimers((l) => l.filter((x) => x.id !== t.id))} className="flex h-11 w-11 flex-none items-center justify-center">
                <X size={20} aria-hidden />
              </button>
            </div>
          ))}
          <p className="m-0 text-center text-xs text-muted">Timers ring while this screen is open.</p>
        </div>
      )}

      <footer className="grid flex-none grid-cols-[72px_1fr] gap-2.5 px-4">
        <button type="button" aria-label="Previous step" disabled={at === 0} onClick={() => setAt(at - 1)} className="btn-ghost h-16 rounded-[20px] disabled:opacity-40">
          <ArrowLeft size={24} aria-hidden />
        </button>
        {last ? (
          <button type="button" onClick={() => setDone(true)} className="btn-primary h-16 rounded-[20px] text-lg">
            <Check size={24} strokeWidth={2.6} aria-hidden />I cooked this
          </button>
        ) : (
          <button type="button" onClick={() => setAt(at + 1)} className="btn-primary h-16 rounded-[20px] text-lg">
            Next step
            <ArrowRight size={24} aria-hidden />
          </button>
        )}
      </footer>

      {showIng && (
        <Sheet title={`Ingredients · ${yieldLabel(y, times)}`} onClose={() => setShowIng(false)}>
          <ul className="card m-0 list-none overflow-hidden p-0">
            {recipe.ingredients
              .filter((x, i, a) => a.findIndex((o) => o.text === x.text && (o.group ?? null) === (x.group ?? null)) === i)
              .map((x, i) => (
                <li key={i} className={`px-4 py-3 text-[17px] font-semibold leading-snug ${i ? "border-t border-divider" : ""}`}>
                  {showIngredient(x.text, times, measures)}
                </li>
              ))}
          </ul>
        </Sheet>
      )}
      {done && <CookedSheet recipe={recipe} times={times} mealId={params.get("meal")} onClose={() => setDone(false)} onDone={() => router.replace(`/recipes/${id}`)} />}
    </div>
  );
}
