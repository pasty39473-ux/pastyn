/* ── SolveX core domain types ───────────────────────────────────────────
 * The Problem Object is the single evolving artifact. The Orchestrator
 * mutates it through fixed stages; every mutation is persisted and
 * streamed to the UI so the entire run is traceable.
 * ──────────────────────────────────────────────────────────────────────── */

export type Category = "business" | "technical" | "personal";
export type Complexity = "simple" | "moderate" | "complex";
export type RunMode = "live" | "simulated";

/** PROBLEM CREATED → … → FINAL RESULT */
export const STAGES = [
  "created",
  "understanding",
  "information_gathering",
  "hypothesis_generation",
  "analysis",
  "solution_testing",
  "final_result",
] as const;
export type ProblemStage = (typeof STAGES)[number];

export const STAGE_LABELS: Record<ProblemStage, string> = {
  created: "Problem Created",
  understanding: "Understanding",
  information_gathering: "Information Gathering",
  hypothesis_generation: "Hypothesis Generation",
  analysis: "Analysis",
  solution_testing: "Solution Testing",
  final_result: "Final Result",
};

export type AgentId =
  | "orchestrator"
  | "classifier"
  | "planner"
  | "auditor"
  | "researcher"
  | "analyst"
  | "simulator"
  | "generator"
  | "verifier";

export interface Classification {
  category: Category;
  complexity: Complexity;
  domain: string;
  summary: string;
  signals: string[];
}

export interface WorkflowStep {
  name: string;
  agent: AgentId;
  description: string;
}

export interface WorkflowPlan {
  approach: string;
  steps: WorkflowStep[];
  needsExternalData: boolean;
}

export interface ClarifyingQuestion {
  id: string;
  question: string;
  why: string;
}

export interface InfoAudit {
  knownFacts: string[];
  assumptions: string[];
  missing: ClarifyingQuestion[];
  sufficient: boolean;
  rationale: string;
}

export interface Hypothesis {
  id: string;
  statement: string;
  /** 0–100 */
  confidence: number;
  rationale: string;
  evidenceNeeded: string[];
}

export interface EvidenceItem {
  id: string;
  source: string;
  content: string;
  supports: string[];
  contradicts: string[];
}

export interface ConfidenceUpdate {
  id: string;
  statement: string;
  before: number;
  after: number;
  reasoning: string;
}

export interface Answer {
  id: string;
  question: string;
  text: string;
}

export interface SolutionStep {
  title: string;
  description: string;
  owner: string;
  timeline: string;
  priority: "critical" | "high" | "medium";
}

export interface SolutionPlan {
  headline: string;
  diagnosis: string;
  rootCauses: string[];
  steps: SolutionStep[];
  metrics: { name: string; target: string }[];
  risks: { risk: string; mitigation: string }[];
  quickWins: string[];
}

export interface SimulationScenario {
  name: string;
  outcome: string;
  probability: number;
}

export interface VerificationResult {
  verdict: "PASS" | "RETRY";
  score: number;
  strengths: string[];
  issues: string[];
  feedback: string;
  attempt: number;
}

export interface FinalResult {
  plan: SolutionPlan;
  verification: VerificationResult;
  confidenceUpdates: ConfidenceUpdate[];
  attempts: number;
  generatedAt: string;
  mode: RunMode;
}

export interface ProblemObject {
  id: string;
  createdAt: string;
  rawProblem: string;
  stage: ProblemStage;
  mode: RunMode;
  classification?: Classification;
  plan?: WorkflowPlan;
  hypotheses?: Hypothesis[];
  audit?: InfoAudit;
  answers?: Answer[];
  evidence?: EvidenceItem[];
  confidenceUpdates?: ConfidenceUpdate[];
  simulation?: SimulationScenario[];
  solution?: SolutionPlan;
  verification?: VerificationResult;
  final?: FinalResult;
}

/* ── Orchestrator event bus (streamed to client over SSE) ─────────────── */

export type StreamEvent =
  | { t: "stage"; stage: ProblemStage; status: "start" | "done" }
  | { t: "agent"; agent: AgentId; status: "running" | "done"; note?: string }
  | { t: "log"; agent?: AgentId; message: string; level?: "info" | "warn" | "success" }
  | { t: "snapshot"; problem: ProblemObject }
  | { t: "evidence"; item: EvidenceItem }
  | { t: "hypotheses"; items: Hypothesis[] }
  | { t: "hypothesis-update"; update: ConfidenceUpdate }
  | { t: "simulation"; scenarios: SimulationScenario[] }
  | { t: "solution"; plan: SolutionPlan }
  | { t: "verification"; result: VerificationResult }
  | { t: "final"; final: FinalResult }
  | { t: "error"; message: string }
  | { t: "done" };

export type Emit = (event: StreamEvent) => void;
