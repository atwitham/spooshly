"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "./supabaseClient";

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  loading: boolean;
  householdId: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  /** True once we've looked up (and if needed, accepted) the household. */
  membershipChecked: boolean;
  /** The lookup didn't get through, so it isn't known whether there's a kitchen. */
  membershipProblem: boolean;
  /** Looks again, after a change of name or photo, or another try at joining. */
  refreshMember: () => void;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  session: null,
  loading: true,
  householdId: null,
  displayName: null,
  avatarUrl: null,
  membershipChecked: false,
  membershipProblem: false,
  refreshMember: () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [householdId, setHouseholdId] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [membershipChecked, setMembershipChecked] = useState(false);
  const [membershipProblem, setMembershipProblem] = useState(false);
  const [again, setAgain] = useState(0);
  const refreshMember = useCallback(() => setAgain((n) => n + 1), []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session?.user) {
      setHouseholdId(null);
      setDisplayName(null);
      setAvatarUrl(null);
      setMembershipChecked(false);
      setMembershipProblem(false);
      return;
    }
    const user = session.user;
    let cancelled = false;
    (async () => {
      const lookup = () => supabase.from("household_members").select("*").eq("user_id", user.id).maybeSingle();
      let { data, error } = await lookup();
      if (!data && !error) {
        // Invited? Join the household that invited this email.
        const joined = await supabase.rpc("accept_household_invite");
        if (joined.data) ({ data, error } = await lookup());
        else error = joined.error as typeof error;
      }
      if (cancelled) return;
      // A dropped connection isn't a reason to lose the kitchen that's open.
      if (data || !error) {
        setHouseholdId(data?.household_id ?? null);
        setDisplayName(data?.display_name ?? user.email ?? null);
        setAvatarUrl(data?.avatar_url ?? null);
      }
      setMembershipProblem(!data && !!error);
      setMembershipChecked(true);
    })();
    return () => {
      cancelled = true;
    };
    // Only re-check when the signed-in person changes, not on token refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id, again]);

  return (
    <AuthContext.Provider
      value={{ user: session?.user ?? null, session, loading, householdId, displayName, avatarUrl, membershipChecked, membershipProblem, refreshMember }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
