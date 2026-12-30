import { supabase } from "./supabaseClient";

/** Calls one of Splooshly's own server routes as the signed-in person. */
export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<{ ok: true; data: T } | { ok: false; error: string; code?: string; image?: string | null; caption?: string | null }> {
  const { data } = await supabase.auth.getSession();
  try {
    const res = await fetch(path, {
      method: init.method ?? (init.body ? "POST" : "GET"),
      headers: { ...(init.body ? { "Content-Type": "application/json" } : {}), Authorization: `Bearer ${data.session?.access_token ?? ""}` },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    return res.ok ? { ok: true, data: json as T } : { ok: false, error: json.error ?? "Something went wrong. Try again.", code: json.code, image: json.image, caption: json.caption };
  } catch {
    return { ok: false, error: "No connection. Check your internet and try again." };
  }
}
