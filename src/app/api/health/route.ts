import { NextResponse } from "next/server";

// Liveness probe for the uptime monitor (and anything else). Public (listed in
// PUBLIC_PATHS) so it returns 200 without auth. Deliberately does NOT touch the
// database — this checks that the app is serving, so a transient DB blip doesn't
// flap the uptime alert.
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(
    { status: "ok", time: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } }
  );
}
