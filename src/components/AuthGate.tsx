"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/lib/AuthProvider";
import { hasShared, keepShared } from "@/lib/sharedRecipe";
import { KitchenProvider, useKitchen } from "@/lib/KitchenProvider";
import NavBar from "./NavBar";
import PullToRefresh from "./PullToRefresh";

// Full-screen routes: forms with a pinned action bar, no floating nav.
const FULL_SCREEN = [/^\/add/, /^\/package\//, /^\/product\//, /^\/settings\/reset/, /^\/receipt/, /^\/recipes\/(?:new|import|from-facebook)/, /^\/recipes\/[^/]+\/(?:edit|cook)$/, /^\/list\/kroger/];

function NeedsMigration() {
  return (
    <div className="mx-auto max-w-md px-5 pt-16">
      <h1 className="d text-2xl font-extrabold">One database step first</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-muted">
        This version of Splooshly needs a small database update before it can open. Your items and history are safe and
        unchanged. In Supabase, open the SQL Editor, paste in <code>supabase/migrations/2026-10-25_redesign.sql</code>{" "}
        from the project, and run it. Then reload this page.
      </p>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { needsMigration, error, ready, reload } = useKitchen();
  const full = FULL_SCREEN.some((r) => r.test(pathname));
  if (needsMigration) return <NeedsMigration />;
  return (
    <div className="min-h-[100dvh]" style={{ paddingBottom: full ? 0 : "calc(env(safe-area-inset-bottom) + 104px)" }}>
      {error && ready && (
        <div role="alert" className="mx-5 mt-4 rounded-2xl bg-danger-tint p-3 text-sm text-danger-ink">
          {error}
        </div>
      )}
      {!full && <PullToRefresh onRefresh={reload} />}
      {children}
      {!full && <NavBar />}
    </div>
  );
}

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const { user, loading, householdId } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const isLoginPage = pathname === "/login";
  // Opened from a "reset your password" email: works signed in or not.
  const isResetPage = pathname === "/reset-password";
  // Anyone may read this one.
  const isOpenPage = pathname === "/shots" || isResetPage || pathname === "/privacy" || pathname.startsWith("/join/");

  useEffect(() => {
    if (loading || isOpenPage) return;
    if (!user && !isLoginPage) {
      // A recipe shared from another app waits here until they're in.
      if (pathname === "/recipes/new") keepShared(window.location.hash);
      router.replace("/login");
    }
    if (user && isLoginPage) router.replace(hasShared() ? "/recipes/new" : "/");
  }, [user, loading, isLoginPage, isOpenPage, pathname, router]);

  if (isOpenPage) return <>{children}</>;

  const loadingScreen = <div className="flex h-[100dvh] items-center justify-center text-primary">Loading…</div>;
  if (loading) return loadingScreen;
  // Signed out: only the sign-in page can render. Anything else needs the
  // kitchen, so show Loading while the redirect to /login happens.
  if (!user) return isLoginPage ? <>{children}</> : loadingScreen;

  return (
    <KitchenProvider key={householdId ?? "none"}>
      <Shell>{children}</Shell>
    </KitchenProvider>
  );
}
