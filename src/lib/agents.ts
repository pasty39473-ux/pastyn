import {
  askJson,
  coerceClassification,
  coerceConfidenceUpdates,
  coerceHypotheses,
  coerceQuestions,
  coerceSimulation,
  coerceSolutionPlan,
  coerceVerification,
  isLive,
} from "./llm";
import { detectCategory, simAudit, simClassify, simHypotheses, simPlan } from "./simulated-brain";
import { simAnalyze, simGenerate, simResearch, simSimulate, simVerify } from "./simulated-solver";
import type {
  Classification,
  ConfidenceUpdate,
  EvidenceItem,
  Hypothesis,
  InfoAudit,
  ProblemObject,
  SimulationScenario,
  SolutionPlan,
  VerificationResult,
  WorkflowPlan,
} from "./types";

/* ── Agent layer ────────────────────────────────────────────────────────
 * Every agent exposes one function. In live mode it prompts the Azure
 * OpenAI deployment and coerces the JSON reply; otherwise the Simulated
 * Brain answers deterministically. The Orchestrator doesn't know or care
 * which brain it is talking to.
 * ──────────────────────────────────────────────────────────────────────── */

const live = () => isLive();

const BASE_SYSTEM =
  "You are an agent inside SolveX, a problem-processing system (not a chatbot). " +
  "Reason rigorously, be specific, and ALWAYS answer with a single valid JSON object only — no prose outside JSON.";

/* ── Classifier ─────────────────────────────────────────────────────── */

export async function classifyAgent(problem: ProblemObject): Promise<Classification> {
  if (!live()) return simClassify(problem.rawProblem);
  const raw = await askJson<any>(
    BASE_SYSTEM +
      ' You are the Problem Classifier. Output: {"category":"business"|"technical"|"personal","complexity":"simple"|"moderate"|"complex","domain":string,"summary":string,"signals":[string]}.',
    `Problem statement:\n"""${problem.rawProblem}"""`
  );
  return coerceClassification(raw);
}

/* ── Planner ────────────────────────────────────────────────────────── */

export async function planAgent(problem: ProblemObject): Promise<WorkflowPlan> {
  const cls = problem.classification!;
  if (!live()) return simPlan(cls);
  const raw = await askJson<any>(
    BASE_SYSTEM +
      ' You are the Problem Planner. Decide HOW SolveX will process this problem. Output: {"approach":string,"needsExternalData":boolean,"steps":[{"name":string,"agent":"auditor"|"analyst"|"researcher"|"simulator"|"generator"|"verifier","description":string}]}.',
    `Classification: ${JSON.stringify(cls)}\n\nProblem:\n"""${problem.rawProblem}"""`
  );
  return {
    approach: String(raw.approach || "Evidence-led diagnosis."),
    needsExternalData: Boolean(raw.needsExternalData ?? true),
    steps: Array.isArray(raw.steps)
      ? raw.steps.slice(0, 8).map((s: any) => ({
          name: String(s.name || "Step"),
          agent: s.agent || "researcher",
          description: String(s.description || ""),
        }))
      : [],
  };
}

/* ── Hypothesis Engine (initial generation) ──────────────────────────── */

export async function hypothesesAgent(problem: ProblemObject): Promise<Hypothesis[]> {
  const cls = problem.classification!;
  if (!live()) return simHypotheses(cls);
  const raw = await askJson<any>(
    BASE_SYSTEM +
      ' You are the Hypothesis Engine. Produce 3-5 COMPETING explanations for the problem, ranked by plausibility. Each must be falsifiable. Output: {"hypotheses":[{"id":"H1","statement":string,"confidence":0-100,"rationale":string,"evidenceNeeded":[string]}]} where evidenceNeeded = data that would confirm/eliminate this hypothesis.',
    `Category: ${cls.category}\nDomain: ${cls.domain}\nProblem:\n"""${problem.rawProblem}"""`
  );
  return coerceHypotheses(raw);
}

/* ── Auditor: what do we know vs. what's missing ─────────────────────── */

export async function auditAgent(
  problem: ProblemObject,
  hypotheses: Hypothesis[]
): Promise<InfoAudit> {
  const cls = problem.classification!;
  if (!live()) return simAudit(cls, hypotheses);
  const raw = await askJson<any>(
    BASE_SYSTEM +
      ' You are the Missing-Data Detector / Auditor. Separate what is KNOWN from what is MISSING. Ask at most 4 clarifying questions; each must map to a hypothesis it can eliminate. Output: {"knownFacts":[string],"assumptions":[string],"missing":[{"id":"Q1","question":string,"why":string}],"sufficient":boolean,"rationale":string}.',
    `Hypotheses: ${JSON.stringify(hypotheses.map((h) => ({ id: h.id, statement: h.statement })))}\n\nProblem:\n"""${problem.rawProblem}"""`
  );
  const missing = coerceQuestions(raw.missing ?? raw.questions ?? raw);
  return {
    knownFacts: (Array.isArray(raw.knownFacts) ? raw.knownFacts : []).slice(0, 8).map(String),
    assumptions: (Array.isArray(raw.assumptions) ? raw.assumptions : []).slice(0, 6).map(String),
    missing,
    sufficient: Boolean(raw.sufficient) && missing.length === 0,
    rationale: String(raw.rationale || "").slice(0, 500),
  };
}

/* ── Researcher ─────────────────────────────────────────────────────── */

export async function researchAgent(
  problem: ProblemObject
): Promise<EvidenceItem[]> {
  // Deterministic tool runs happen in BOTH modes (Tool Manager contract).
  const items = simResearch(problem);
  if (!live()) return items;
  try {
    const raw = await askJson<any>(
      BASE_SYSTEM +
        ' You are the Research agent. Given tool outputs and user answers, synthesize additional evidence items relevant to the hypotheses. Output: {"evidence":[{"id":"E9","source":string,"content":string,"supports":["H1"],"contradicts":["H2"]}]}.',
      `Hypotheses: ${problem.hypotheses?.map((h) => `${h.id}: ${h.statement}`).join("; ")}
Tool outputs so far:
${items.map((i) => `- [${i.source}] ${i.content}`).join("\n")}
User answers:
${(problem.answers ?? []).map((a) => `- ${a.question} → ${a.text}`).join("\n") || "(none)"}`
    );
    const extra = (Array.isArray(raw.evidence) ? raw.evidence : [])
      .slice(0, 4)
      .map((e: any, i: number) => ({
        id: `E${items.length + i + 1}`,
        source: `llm:${String(e.source || "synthesis").slice(0, 30)}`,
        content: String(e.content || "").slice(0, 400),
        supports: Array.isArray(e.supports) ? e.supports.map(String) : [],
        contradicts: Array.isArray(e.contradicts) ? e.contradicts.map(String) : [],
      }));
    return [...items, ...extra];
  } catch {
    return items; // tools-only evidence still works
  }
}

/* ── Analyst: Bayesian-style confidence revision ─────────────────────── */

export async function analyzeAgent(
  problem: ProblemObject,
  evidence: EvidenceItem[]
): Promise<ConfidenceUpdate[]> {
  const hyps = problem.hypotheses!;
  if (!live()) return simAnalyze(hyps, evidence);
  const raw = await askJson<any>(
    BASE_SYSTEM +
      ' You are the Analysis agent. Revise each hypothesis confidence given the evidence. Be decisive when evidence is strong. Output: {"updates":[{"id":"H1","statement":string,"before":int,"after":int,"reasoning":string}]} covering EVERY hypothesis.',
    `Initial hypotheses (id, statement, before%):
${hyps.map((h) => `${h.id}, ${h.statement}, ${h.confidence}%`).join("\n")}

Evidence:
${evidence.map((e) => `[${e.source}] ${e.content}`).join("\n")}`
  );
  const updates = coerceConfidenceUpdates(raw.updates ?? raw, hyps);
  return updates.length >= hyps.length
    ? updates.slice(0, hyps.length)
    : [...updates, ...simAnalyze(hyps, evidence).filter((u) => !updates.some((x) => x.id === u.id))].slice(
        0,
        hyps.length
      );
}

/* ── Simulator ──────────────────────────────────────────────────────── */

export async function simulateAgent(problem: ProblemObject): Promise<SimulationScenario[]> {
  const cls = problem.classification!;
  if (!live()) return simSimulate(cls);
  const raw = await askJson<any>(
    BASE_SYSTEM +
      ' You are the Simulator. Stress-test the upcoming solution across best/base/worst scenarios. Output: {"scenarios":[{"name":string,"outcome":string,"probability":0-100}]}.',
    `Diagnosis context: ${JSON.stringify({ cls, top: problem.confidenceUpdates?.[0] })}`
  );
  return coerceSimulation(raw);
}

/* ── Generator ──────────────────────────────────────────────────────── */

export async function generateAgent(
  problem: ProblemObject,
  rootCause: ConfidenceUpdate,
  verifierFeedback?: string
): Promise<SolutionPlan> {
  const cls = problem.classification!;
  if (!live())
    return simGenerate(cls, problem, rootCause);

  const raw = await askJson<any>(
    BASE_SYSTEM +
      ' You are the Solution Generator. Convert the surviving diagnosis into an ACTIONABLE plan: sequenced steps with owner/timeline/priority, measurable metrics with targets, risks with mitigations, quick wins. No generic filler.' +
      (verifierFeedback
        ? ` The previous attempt was rejected by the Verifier: "${verifierFeedback}" Fix these issues.`
        : "") +
      ' Output: {"headline":string,"diagnosis":string,"rootCauses":[string],"steps":[{"title":string,"description":string,"owner":string,"timeline":string,"priority":"critical"|"high"|"medium"}],"metrics":[{"name":string,"target":string}],"risks":[{"risk":string,"mitigation":string}],"quickWins":[string]}.',
    `Category: ${cls.category}
Dominant root cause (${rootCause.after}%): ${rootCause.statement}
All hypotheses post-analysis: ${JSON.stringify(problem.confidenceUpdates)}
User-provided facts: ${(problem.answers ?? []).map((a) => `${a.question} → ${a.text}`).join(" | ")}
Original problem: """${problem.rawProblem}"""`
  );
  return coerceSolutionPlan(raw);
}

/* ── Verifier ───────────────────────────────────────────────────────── */

export async function verifyAgent(
  problem: ProblemObject,
  attempt: number
): Promise<VerificationResult> {
  if (!live()) return simVerify(problem.solution!, attempt);
  const raw = await askJson<any>(
    BASE_SYSTEM +
      ' You are the Verifier. Audit the solution plan for: actionability (owners+timelines), measurability, risk coverage, logical fit with the diagnosed cause. Output: {"verdict":"PASS"|"RETRY","score":0-100,"strengths":[string],"issues":[string],"feedback":string}. RETRY only for substantive gaps.',
    `Diagnosis: ${JSON.stringify(problem.confidenceUpdates?.[0])}
Plan: ${JSON.stringify(problem.solution)}
Attempt: ${attempt}`
  );
  return coerceVerification(raw, attempt);
}

/** Category detector re-export used by routes/UI copy. */
export const categorize = detectCategory;
