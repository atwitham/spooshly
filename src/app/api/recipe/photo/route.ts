import { NextRequest, NextResponse } from "next/server";
import { memberFromRequest } from "@/lib/server/auth";
import { PageError, fetchImage } from "@/lib/server/fetchPage";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Hands back a recipe's photo so the browser can save Splooshly's own copy. */
export async function POST(req: NextRequest) {
  if (!(await memberFromRequest(req))) return NextResponse.json({ error: "Sign in again to save photos." }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { url?: unknown } | null;
  const url = typeof body?.url === "string" ? body.url.trim().slice(0, 4000) : "";
  if (!url) return NextResponse.json({ error: "No photo to copy." }, { status: 400 });
  try {
    const { type, bytes } = await fetchImage(url);
    return new NextResponse(new Uint8Array(bytes), {
      headers: { "Content-Type": type, "Content-Disposition": "attachment", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" },
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof PageError ? e.message : "That photo didn’t load." }, { status: 422 });
  }
}
