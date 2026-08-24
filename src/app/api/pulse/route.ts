import { NextResponse } from "next/server";
import { listActions } from "@/lib/business/actions";
import { scanPulse } from "@/lib/business/detectors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/pulse — Data Monitoring Engine scan: insights + metrics + taken actions. */
export async function GET() {
  try {
    const { insights, metrics, months } = await scanPulse();
    const actions = await listActions();
    return NextResponse.json({ insights, metrics, months, actions });
  } catch (err) {
    console.error("[pulse] scan failed:", err);
    return NextResponse.json({ error: "Pulse scan failed" }, { status: 500 });
  }
}
