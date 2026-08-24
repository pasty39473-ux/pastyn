import { NextResponse } from "next/server";
import { executeAction, listActions } from "@/lib/business/actions";
import type { ActionKind } from "@/lib/business/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VALID_KINDS: ActionKind[] = [
  "create_campaign",
  "contact_customers",
  "create_followup",
  "generate_proposal",
  "assign_employee",
  "create_task",
  "fix_inventory",
  "view_affected_sales",
  "restore_budget",
  "view_graph",
];

/** POST /api/pulse/action — executes a button press into a real artifact. */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      kind?: string;
      payload?: Record<string, string | number>;
      insightId?: string;
    };
    if (!body.kind || !VALID_KINDS.includes(body.kind as ActionKind)) {
      return NextResponse.json({ error: "Unknown action kind" }, { status: 400 });
    }
    const result = await executeAction(
      body.kind as ActionKind,
      body.payload ?? {},
      body.insightId
    );
    return NextResponse.json({ ...result, actions: await listActions() });
  } catch (err) {
    console.error("[pulse/action] failed:", err);
    return NextResponse.json({ error: "Action failed" }, { status: 500 });
  }
}
