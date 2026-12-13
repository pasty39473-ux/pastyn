import { NextResponse } from "next/server";
import { GOALS, handleSubGoal } from "@/lib/business/assistant";
import { computeMetrics } from "@/lib/business/metrics";
import { getDataset } from "@/lib/business/seed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/assistant — AI Business Manager.
 * body: {}                       → goal list
 * body: { subGoal: "inactive_customers" } → personalised result
 * body: { freeText: "..." }      → routes into the PASTYN problem pipeline hint
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      subGoal?: string;
      freeText?: string;
    };

    if (body.freeText && body.freeText.trim().length >= 10) {
      return NextResponse.json({
        mode: "solve",
        message:
          "Routing your question into the PASTYN problem-processing pipeline — opening the Solve tab.",
        problem: body.freeText.trim(),
      });
    }

    if (body.subGoal) {
      const ds = await getDataset();
      const m = computeMetrics(ds);
      return NextResponse.json({ mode: "result", result: handleSubGoal(body.subGoal, m, ds) });
    }

    return NextResponse.json({ mode: "goals", goals: GOALS });
  } catch (err) {
    console.error("[assistant] failed:", err);
    return NextResponse.json({ error: "Assistant failed" }, { status: 500 });
  }
}
