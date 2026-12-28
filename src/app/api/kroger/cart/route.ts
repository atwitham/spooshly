import { NextRequest, NextResponse } from "next/server";
import { memberFromRequest } from "@/lib/server/auth";
import { COOKIE, addToCart, cookieOptions, krogerConfigured, saveSession, userTokens } from "@/lib/server/kroger";

export const runtime = "nodejs";

/** Adds items to the signed-in shopper's Kroger cart. Never checks out. */
export async function POST(req: NextRequest) {
  if (!krogerConfigured()) return NextResponse.json({ error: "Kroger isn’t set up yet." }, { status: 501 });
  if (!(await memberFromRequest(req))) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { items?: unknown; modality?: unknown } | null;
  const modality = body?.modality === "PICKUP" ? "PICKUP" : "DELIVERY";
  const items = (Array.isArray(body?.items) ? body!.items : [])
    .map((i: { upc?: unknown; quantity?: unknown }) => ({ upc: String(i?.upc ?? ""), quantity: Math.floor(Number(i?.quantity)), modality }) as const)
    .filter((i) => /^\d{8,14}$/.test(i.upc) && i.quantity >= 1 && i.quantity <= 50)
    .slice(0, 100);
  if (!items.length) return NextResponse.json({ error: "Nothing to send." }, { status: 400 });

  const reconnect = () => {
    const res = NextResponse.json({ error: "Kroger signed you out. Connect again to send your list.", code: "reconnect" }, { status: 401 });
    res.cookies.set(COOKIE, "", cookieOptions(0));
    return res;
  };
  let session = await userTokens(req);
  if (!session) return reconnect();
  let status = await addToCart(session.tokens.access, items);
  if (status === 401 && !session.renewed) {
    session = await userTokens(req, true);
    if (!session) return reconnect();
    status = await addToCart(session.tokens.access, items);
  }
  const ok = status >= 200 && status < 300;
  const res = ok
    ? NextResponse.json({ ok: true, count: items.length })
    : NextResponse.json({ error: status === 429 ? "Kroger’s daily limit was reached. Try again tomorrow." : "Kroger didn’t accept the list. Nothing was marked as sent.", code: "rejected" }, { status: 502 });
  if (session.renewed) saveSession(res, session.tokens);
  return res;
}
