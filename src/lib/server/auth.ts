import { createClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";

/**
 * Only people in a household can use the server routes. The browser sends its
 * Supabase session token; row-level security means each person can only see
 * their own membership row.
 */
export async function memberFromRequest(req: NextRequest): Promise<{ userId: string } | null> {
  const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!token || !url || !key) return null;
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data } = await client.auth.getUser(token);
  if (!data.user) return null;
  const { data: row } = await client.from("household_members").select("household_id").eq("user_id", data.user.id).maybeSingle();
  return row ? { userId: data.user.id } : null;
}
