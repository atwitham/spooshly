import { useCallback, useEffect, useState } from "react";
import { useAuth } from "./AuthProvider";
import { type HowIShop, readShop } from "./howIShop";
import { supabase } from "./supabaseClient";

/** This person's "How I shop", and how to change it. */
export function useHowIShop() {
  const { user } = useAuth();
  const saved = JSON.stringify(readShop(user?.user_metadata?.how_i_shop));
  const [shop, setShop] = useState<HowIShop>(() => JSON.parse(saved) as HowIShop);
  const [problem, setProblem] = useState(false);
  useEffect(() => setShop(JSON.parse(saved) as HowIShop), [saved]);
  const change = useCallback(
    async (p: Partial<HowIShop>) => {
      const next = { ...shop, ...p };
      setShop(next);
      const { error } = await supabase.auth.updateUser({ data: { how_i_shop: next } });
      // It still counts until the app closes, so say it wasn't kept.
      setProblem(!!error);
    },
    [shop]
  );
  return { shop, change, problem, /** False until they choose for the first time. */ chosen: !!user?.user_metadata?.how_i_shop };
}
