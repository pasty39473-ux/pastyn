import { NextResponse } from "next/server";
import { isLive } from "@/lib/llm";
import { runPhase1 } from "@/lib/orchestrator";
import type { ProblemObject } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/sessions — PROBLEM INTAKE + Phase 1 of the Orchestrator.
 * Runs: classify → plan → hypotheses → audit. If information is missing,
 * responds with clarifying questions and pauses; otherwise the client can
 * stream the solution workflow immediately.
 */
export async function POST(req: Request) {
  let body: { problem?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const raw = typeof body.problem === "string" ? body.problem.trim() : "";
  if (raw.length < 10) {
    return NextResponse.json(
      { error: "Describe the problem in at least a full sentence." },
      { status: 400 }
    );
  }

  try {
    const { problem, needsInput } = await runPhase1(raw);
    const payload: {
      session: ProblemObject;
      needsInput: boolean;
      mode: ProblemObject["mode"];
    } = { session: problem, needsInput, mode: isLive() ? "live" : "simulated" };
    return NextResponse.json(payload);
  } catch (err) {
    console.error("[sessions] phase 1 failed:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Phase 1 failed: ${err.message}`
            : "Phase 1 failed unexpectedly",
      },
      { status: 500 }
    );
  }
}
