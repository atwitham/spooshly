"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/AuthProvider";
import { supabase } from "@/lib/supabaseClient";
import { Wordmark } from "@/components/ui";

interface Details {
  status: "open" | "used" | "expired";
  email: string;
  name: string | null;
  invited_by: string | null;
  has_login: boolean;
}

/** The page an invite link opens: a name and a password, and you're in the kitchen. */
export default function JoinPage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const { user, loading, householdId, membershipChecked, membershipProblem, refreshMember } = useAuth();
  const [invite, setInvite] = useState<Details | null | undefined>(undefined);
  const [offline, setOffline] = useState(false);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setOffline(false);
    const { data, error } = await supabase.rpc("invite_details", { invite_token: token });
    if (error) return setOffline(true);
    const d = (data as Details[] | null)?.[0] ?? null;
    setInvite(d);
    setName((n) => n || d?.name || "");
  }, [token]);
  useEffect(() => {
    load();
  }, [load]);

  const isThem = !!user && !!invite && user.email?.toLowerCase() === invite.email.toLowerCase();
  // Signing in joins the kitchen by itself, so all that's left is to open it.
  useEffect(() => {
    if (isThem && householdId) router.replace("/");
  }, [isThem, householdId, router]);

  async function join(e: React.FormEvent) {
    e.preventDefault();
    if (!invite || busy) return;
    setBusy(true);
    setErr(null);
    const { email } = invite;
    if (invite.has_login) {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setErr(/invalid/i.test(error.message) ? "That password doesn’t match. It’s the one you chose for Splooshly before." : "That didn’t go through. Check your connection and try again.");
    } else {
      // A sign-up that was started once and never finished would get in the way. Fine if there was none.
      await supabase.rpc("clear_unfinished_signup", { invite_token: token });
      const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { invite_token: token, display_name: name.trim() } } });
      if (error) setErr(/password/i.test(error.message) ? error.message : "That didn’t go through. Check your connection and try again, or ask for a new invite.");
      else if (!data.session) {
        // Someone made a login with this email in the meantime.
        setInvite({ ...invite, has_login: true });
        setPassword("");
        setErr("This email already has a Splooshly login. Sign in with its password to join.");
      }
    }
    setBusy(false);
  }

  const card = (title: string, text: string, action: React.ReactNode) => (
    <div className="card flex flex-col gap-3 p-5 text-center">
      <h1 className="d m-0 text-xl font-extrabold">{title}</h1>
      <p className="m-0 text-[15px] leading-relaxed text-muted">{text}</p>
      {action}
    </div>
  );
  const signIn = (
    <Link href="/login" className="btn-primary h-12 text-[15px]">
      Go to sign in
    </Link>
  );
  const button = (label: string, onClick: () => void) => (
    <button type="button" onClick={onClick} className="btn-primary h-12 text-[15px]">
      {label}
    </button>
  );

  let body: React.ReactNode;
  if (offline) body = card("Your invite didn’t load", "Check your connection, then try again.", button("Try again", load));
  else if (invite === undefined || loading) body = <p className="text-center text-muted">Opening your invite…</p>;
  else if (!invite) body = card("This invite link doesn’t work", "It may have been cancelled, or part of the link got cut off. Ask the person who invited you to send a new one.", signIn);
  else if (isThem && membershipChecked && !householdId)
    body = membershipProblem
      ? card("Almost there", "You’re signed in, but the kitchen didn’t open. Check your connection, then try again.", button("Try again", refreshMember))
      : card("This invite isn’t open any more", "Ask the person who invited you to send a new one.", button("Sign out", () => supabase.auth.signOut()));
  else if (isThem) body = <p className="text-center text-muted">Opening the kitchen…</p>;
  else if (user) body = card("You’re signed in as someone else", `This invite is for ${invite.email}, and this phone is signed in as ${user.email}. Sign out to join.`, button("Sign out", () => supabase.auth.signOut()));
  else if (invite.status === "used") body = card("This invite was already used", "If that was you, sign in with your email and password.", signIn);
  else if (invite.status === "expired") body = card("This invite has expired", "Links work for 30 days. Ask the person who invited you to send a new one.", signIn);
  else
    body = (
      <>
        <div className="mb-5 rounded-[22px] bg-ink p-5 text-center text-white">
          <h1 className="d m-0 text-2xl font-extrabold text-accent">{invite.invited_by ? `Join ${invite.invited_by}’s kitchen` : "Join the kitchen"}</h1>
          <p className="m-0 mt-2 text-sm leading-relaxed text-on-dark-muted">You’ll share the same kitchen, shopping list and recipes.</p>
        </div>
        <form onSubmit={join} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="lbl">Email</span>
            <input className="fld text-muted" type="email" autoComplete="username" readOnly value={invite.email} />
          </label>
          {!invite.has_login && (
            <label className="flex flex-col gap-1">
              <span className="lbl">Your name</span>
              <input className="fld" value={name} maxLength={40} required onChange={(e) => setName(e.target.value)} autoComplete="given-name" />
            </label>
          )}
          <label className="flex flex-col gap-1">
            <span className="lbl">{invite.has_login ? "Your Splooshly password" : "Choose a password"}</span>
            <input
              className="fld"
              type={show ? "text" : "password"}
              autoComplete={invite.has_login ? "current-password" : "new-password"}
              required
              minLength={invite.has_login ? undefined : 8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={invite.has_login ? "" : "At least 8 characters"}
            />
          </label>
          <label className="flex min-h-[44px] items-center gap-2.5 text-sm font-semibold text-muted">
            <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="m-0 h-5 w-5 accent-primary" />
            Show password
          </label>
          {err && (
            <p role="alert" className="m-0 text-sm font-semibold text-danger-ink">
              {err}
            </p>
          )}
          <button type="submit" disabled={busy || !password} className="btn-primary h-[54px] rounded-[18px] text-base shadow-glow">
            {busy ? "Joining…" : invite.has_login ? "Sign in and join" : "Join the kitchen"}
          </button>
        </form>
      </>
    );

  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center px-6 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex justify-center">
          <Wordmark size={34} />
        </div>
        {body}
      </div>
    </div>
  );
}
