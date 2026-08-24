import { NextResponse } from "next/server";
import { getSession, saveSession } from "@/lib/memory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface Body {
  answers?: { id: string; question?: string; text?: string }[];
}

/** POST /api/sessions/[id]/answers — merge user clarifications into the Problem Object. */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const problem = await getSession(id);
  if (!problem) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  const body = (await req.json().catch(() => ({}))) as Body;
  const incoming = Array.isArray(body.answers) ? body.answers : [];

  problem.answers = incoming
    .filter((a) => typeof a.text === "string" && a.text.trim().length > 0)
    .map((a) => {
      const q = problem.audit?.missing.find((m) => m.id === a.id);
      return {
        id: a.id,
        question: q?.question ?? a.question ?? a.id,
        text: String(a.text).trim().slice(0, 2000),
      };
    });

  if (problem.audit) {
    problem.audit.sufficient =
      problem.audit.sufficient || problem.answers.length > 0;
  }

  await saveSession(problem);
  return NextResponse.json({ ok: true, answered: problem.answers.length });
}
