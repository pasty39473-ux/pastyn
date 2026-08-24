import {
  analyzeAgent,
  auditAgent,
  classifyAgent,
  generateAgent,
  hypothesesAgent,
  planAgent,
  researchAgent,
  simulateAgent,
  verifyAgent,
} from "./agents";
import { isLive } from "./llm";
import { getSession, newId, saveSession } from "./memory";
import { topHypothesis } from "./simulated-solver";
import type { AgentId, Emit, FinalResult, ProblemObject, StreamEvent } from "./types";

/* ── SOLVEX BRAIN · ORCHESTRATOR ────────────────────────────────────────
 * The Orchestrator never solves anything itself. It decides what the
 * problem is, how complex it is, which agents work and in what order,
 * whether information suffices, when to pause for user input, and when
 * to stop. Every decision mutates the single Problem Object and emits
 * traceable events.
 * ──────────────────────────────────────────────────────────────────────── */

const MAX_GENERATION_ATTEMPTS = 3;

function emitSafe(emit: Emit | undefined, event: StreamEvent) {
  try {
    emit?.(event);
  } catch {
    /* client disconnected mid-run — pipeline continues */
  }
}

async function agentSpan(
  emit: Emit | undefined,
  agent: AgentId,
  note: string,
  fn: () => Promise<void>
) {
  emitSafe(emit, { t: "agent", agent, status: "running", note });
  await fn();
  emitSafe(emit, { t: "agent", agent, status: "done" });
}

/* ── PHASE 1: intake → understanding → hypotheses → audit ──────────────
 * Runs on session creation. Ends by deciding: do we have enough
 * information, or must we pause and ask the user?
 * ──────────────────────────────────────────────────────────────────────── */
export async function runPhase1(rawProblem: string): Promise<{
  problem: ProblemObject;
  needsInput: boolean;
}> {
  const mode = isLive() ? "live" : "simulated";
  const problem: ProblemObject = {
    id: newId(),
    createdAt: new Date().toISOString(),
    rawProblem: rawProblem.trim(),
    stage: "created",
    mode,
  };
  await saveSession(problem);

  /* UNDERSTANDING */
  problem.stage = "understanding";
  problem.classification = await classifyAgent(problem);
  await saveSession(problem);

  problem.plan = await planAgent(problem);
  await saveSession(problem);

  /* HYPOTHESIS GENERATION */
  problem.stage = "hypothesis_generation";
  problem.hypotheses = await hypothesesAgent(problem);
  await saveSession(problem);

  /* INFORMATION GATHERING (first half: audit) */
  problem.stage = "information_gathering";
  problem.audit = await auditAgent(problem, problem.hypotheses);
  await saveSession(problem);

  const needsInput = !problem.audit.sufficient && problem.audit.missing.length > 0;
  return { problem, needsInput };
}

/* ── PHASE 2: gather → analyze → simulate → generate ⇄ verify → final ── */

export async function runPhase2(sessionId: string, emit?: Emit): Promise<void> {
  const problem = await getSession(sessionId);
  if (!problem) throw new Error(`Session ${sessionId} not found`);

  const log = (message: string, level?: "info" | "warn" | "success") =>
    emitSafe(emit, { t: "log", message, level });

  const snapshot = () => emitSafe(emit, { t: "snapshot", problem });

  /* INFORMATION GATHERING — research tools + answers become evidence */
  emitSafe(emit, { t: "stage", stage: "information_gathering", status: "start" });
  await agentSpan(emit, "researcher", "running tool chain", async () => {
    log("Tool Manager dispatching: metrics-analyzer → cause-checklist → benchmark-recall");
    problem.evidence = await researchAgent(problem);
    for (const item of problem.evidence) {
      emitSafe(emit, { t: "evidence", item });
      log(`Evidence ${item.id} collected via ${item.source}`, undefined);
    }
    problem.answers?.forEach((a) =>
      log(`User answer merged into evidence pool: "${a.question.slice(0, 48)}…"`)
    );
  });
  await saveSession(problem);
  snapshot();
  emitSafe(emit, { t: "stage", stage: "information_gathering", status: "done" });

  /* ANALYSIS — hypothesis confidences revised against evidence */
  emitSafe(emit, { t: "stage", stage: "analysis", status: "start" });
  await agentSpan(emit, "analyst", "revising hypothesis confidences", async () => {
    log("Hypothesis Engine: scoring every explanation against gathered evidence");
    problem.confidenceUpdates = await analyzeAgent(problem, problem.evidence ?? []);
    for (const update of problem.confidenceUpdates) {
      emitSafe(emit, { t: "hypothesis-update", update });
      log(
        `${update.id} "${update.statement}" ${update.before}% → ${update.after}%`,
        update.after >= update.before ? "info" : "warn"
      );
    }
    if (problem.hypotheses)
      emitSafe(emit, { t: "hypotheses", items: problem.hypotheses });
  });
  await saveSession(problem);
  snapshot();
  emitSafe(emit, { t: "stage", stage: "analysis", status: "done" });

  /* SOLUTION TESTING — simulation */
  emitSafe(emit, { t: "stage", stage: "solution_testing", status: "start" });
  await agentSpan(emit, "simulator", "stress-testing candidate solutions", async () => {
    problem.simulation = await simulateAgent(problem);
    emitSafe(emit, { t: "simulation", scenarios: problem.simulation });
    log(
      `Simulation complete: ${problem.simulation.map((s) => `${s.name} (${s.probability}%)`).join(", ")}`
    );
  });
  await saveSession(problem);
  snapshot();
  emitSafe(emit, { t: "stage", stage: "solution_testing", status: "done" });

  /* GENERATION ⇄ VERIFICATION retry loop */
  let attempts = 0;
  while (attempts < MAX_GENERATION_ATTEMPTS) {
    attempts++;
    const rootCause =
      topHypothesis(problem.confidenceUpdates ?? []) ??
      ({
        id: "H1",
        statement: "Unspecified dominant factor",
        before: 50,
        after: 50,
        reasoning: "",
      } as const);

    await agentSpan(
      emit,
      "generator",
      attempts > 1 ? `regenerating after verifier feedback (attempt ${attempts})` : `anchored on ${rootCause.id}`,
      async () => {
        problem.solution = await generateAgent(problem, rootCause, problem.verification?.feedback);
        emitSafe(emit, { t: "solution", plan: problem.solution });
        log(
          `Solution generated: "${problem.solution.headline}" (${problem.solution.steps.length} steps)`
        );
      }
    );

    await agentSpan(emit, "verifier", `audit attempt ${attempts}`, async () => {
      problem.verification = await verifyAgent(problem, attempts);
      emitSafe(emit, { t: "verification", result: problem.verification });
      log(
        `Verification verdict: ${problem.verification.verdict} (score ${problem.verification.score})`,
        problem.verification.verdict === "PASS" ? "success" : "warn"
      );
    });

    if (problem.verification?.verdict === "PASS") break;
    log(`Verifier returned RETRY — regenerating with feedback (attempt ${attempts}/${MAX_GENERATION_ATTEMPTS})`, "warn");
    await saveSession(problem);
  }

  /* FINAL RESULT */
  problem.stage = "final_result";
  const final: FinalResult = {
    plan: problem.solution!,
    verification: problem.verification!,
    confidenceUpdates: problem.confidenceUpdates ?? [],
    attempts,
    generatedAt: new Date().toISOString(),
    mode: problem.mode,
  };
  problem.final = final;
  await saveSession(problem);
  snapshot();
  emitSafe(emit, { t: "final", final });
  log("Problem Object sealed. Final plan ready.", "success");
}
