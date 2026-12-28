import { NextRequest, NextResponse } from "next/server";
import { COOKIE, krogerConfigured, unseal } from "@/lib/server/kroger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const configured = krogerConfigured();
  return NextResponse.json({ configured, connected: configured && !!unseal(req.cookies.get(COOKIE)?.value) });
}
