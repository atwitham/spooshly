import { useCallback, useEffect, useState } from "react";
import { useAuth } from "./AuthProvider";
import type { Measures } from "./measures";
import { supabase } from "./supabaseClient";

export const MEASURES: { value: Measures; label: string }[] = [
  { value: "original", label: "As written" },
  { value: "us", label: "US" },
  { value: "metric", label: "Metric" },
];
const KEY = "splooshly:measures";
const read = (v: unknown): Measures | null => (v === "us" || v === "metric" || v === "original" ? v : null);

/**
 * US or metric, for recipes, cook mode and the shopping list. Kept with the
 * person's login, so it follows them to a new phone and leaves others in the
 * kitchen their own choice.
 */
export function useMeasures() {
  const { user } = useAuth();
  const saved = read(user?.user_metadata?.measures);
  const [measures, setMeasures] = useState<Measures | null>(saved);
  const [problem, setProblem] = useState(false);
  useEffect(() => {
    let here: Measures | null = null;
    try {
      // Chosen on this phone before it was kept with the login.
      here = read(localStorage.getItem(KEY));
    } catch {
      /* private mode etc. */
    }
    setMeasures(saved ?? here);
  }, [saved]);
  const change = useCallback(async (next: Measures) => {
    setMeasures(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* ignore */
    }
    const { error } = await supabase.auth.updateUser({ data: { measures: next } });
    setProblem(!!error);
  }, []);
  return { measures: measures ?? "original", change, problem, /** False until they choose for the first time. */ chosen: measures !== null };
}
