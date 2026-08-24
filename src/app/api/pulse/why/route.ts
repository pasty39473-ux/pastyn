import { NextResponse } from "next/server";
import { investigate } from "@/lib/business/investigate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/pulse/why — AI Investigation for one insight. */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { insightId?: string };
    if (!body.insightId) {
      return NextResponse.json({ error: "insightId required" }, { status: 400 });
    }
    const pack = await investigate(body.insightId);
    if (!pack) return NextResponse.json({ error: "No investigation available" }, { status: 404 });
    return NextResponse.json(pack);
  } catch (err) {
    console.error("[pulse/why] failed:", err);
    return NextResponse.json({ error: "Investigation failed" }, { status: 500 });
  }
}
