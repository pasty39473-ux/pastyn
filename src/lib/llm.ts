import { AzureOpenAI } from "openai";
import type {
  Classification,
  ClarifyingQuestion,
  ConfidenceUpdate,
  Hypothesis,
  SimulationScenario,
  SolutionPlan,
  VerificationResult,
} from "./types";

/* ── LLM layer ──────────────────────────────────────────────────────────
 * Live mode  : Azure OpenAI deployment powers every agent.
 * Simulated  : no credentials present → deterministic reasoning engine
 *              runs the identical pipeline so the system is fully usable
 *              and testable without a key.
 * ──────────────────────────────────────────────────────────────────────── */

export function isLive(): boolean {
  return Boolean(
    process.env.AZURE_OPENAI_ENDPOINT &&
      process.env.AZURE_OPENAI_API_KEY &&
      process.env.AZURE_OPENAI_DEPLOYMENT
  );
}

let cachedClient: AzureOpenAI | null = null;

function getClient(): AzureOpenAI {
  if (cachedClient) return cachedClient;
  cachedClient = new AzureOpenAI({
    endpoint: process.env.AZURE_OPENAI_ENDPOINT,
    apiKey: process.env.AZURE_OPENAI_API_KEY,
    apiVersion: process.env.AZURE_OPENAI_API_VERSION || "2024-10-21",
    deployment: process.env.AZURE_OPENAI_DEPLOYMENT,
  });
  return cachedClient;
}

/** Pull a JSON object out of an LLM reply even if it is fenced/prosed. */
function extractJson<T>(text: string): T {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("No JSON found in model output");
  return JSON.parse(candidate.slice(start, end + 1)) as T;
}

/**
 * askJson — one structured call into the deployed model.
 * Every live agent routes through this so responses stay machine-readable.
 */
export async function askJson<T>(system: string, user: string): Promise<T> {
  const client = getClient();
  const res = await client.chat.completions.create({
    model: process.env.AZURE_OPENAI_DEPLOYMENT!,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    temperature: 0.3,
    response_format: { type: "json_object" },
  });
  const raw = res.choices[0]?.message?.content ?? "";
  return extractJson<T>(raw);
}

/* ── Defensive coercion helpers for model output ──────────────────────── */

const clampPct = (n: unknown, fallback = 50): number => {
  const v = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.max(0, Math.min(100, Math.round(v)));
};

const strArray = (v: unknown, fallback: string[] = []): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : fallback;

export function coerceClassification(raw: any, domainFallback = "general"): Classification {
  const cat = String(raw?.category || "").toLowerCase();
  const cx = String(raw?.complexity || "").toLowerCase();
  return {
    category:
      cat === "business" || cat === "technical" || cat === "personal"
        ? (cat as Classification["category"])
        : "business",
    complexity:
      cx === "simple" || cx === "moderate" || cx === "complex"
        ? (cx as Classification["complexity"])
        : "moderate",
    domain: String(raw?.domain || domainFallback).slice(0, 80),
    summary: String(raw?.summary || "").slice(0, 500),
    signals: strArray(raw?.signals).slice(0, 8),
  };
}

export function coerceHypotheses(raw: any): Hypothesis[] {
  const arr = Array.isArray(raw) ? raw : Array.isArray(raw?.hypotheses) ? raw.hypotheses : [];
  return arr.slice(0, 6).map((h: any, i: number) => ({
    id: String(h?.id || `H${i + 1}`),
    statement: String(h?.statement || `Hypothesis ${i + 1}`).slice(0, 300),
    confidence: clampPct(h?.confidence),
    rationale: String(h?.rationale || "").slice(0, 400),
    evidenceNeeded: strArray(h?.evidenceNeeded ?? h?.evidence_needed).slice(0, 6),
  }));
}

export function coerceQuestions(raw: any): ClarifyingQuestion[] {
  const arr = Array.isArray(raw) ? raw : Array.isArray(raw?.questions) ? raw.questions : [];
  return arr.slice(0, 5).map((q: any, i: number) => ({
    id: String(q?.id || `Q${i + 1}`),
    question: String(q?.question || "").slice(0, 400),
    why: String(q?.why || q?.whyNeeded || "").slice(0, 300),
  }));
}

export function coerceConfidenceUpdates(raw: any, hypotheses: Hypothesis[]): ConfidenceUpdate[] {
  const arr = Array.isArray(raw) ? raw : Array.isArray(raw?.updates) ? raw.updates : [];
  return arr
    .map((u: any, i: number): ConfidenceUpdate => ({
      id: String(u?.id || u?.hypothesisId || hypotheses[i]?.id || `H${i + 1}`),
      statement:
        String(u?.statement || hypotheses.find((h) => h.id === String(u?.id))?.statement || "").slice(0, 300),
      before: clampPct(u?.before),
      after: clampPct(u?.after),
      reasoning: String(u?.reasoning || u?.rationale || "").slice(0, 400),
    }))
    .filter((u: ConfidenceUpdate) => u.statement.length > 0);
}

export function coerceSolutionPlan(raw: any): SolutionPlan {
  const steps = strArrayOf(raw?.steps);
  return {
    headline: String(raw?.headline || raw?.title || "Actionable solution plan").slice(0, 200),
    diagnosis: String(raw?.diagnosis || raw?.summary || "").slice(0, 900),
    rootCauses: strArray(raw?.rootCauses ?? raw?.root_causes).slice(0, 4),
    steps: steps.slice(0, 10).map((s: any, i: number) => ({
      title: String(s?.title || s?.name || `Step ${i + 1}`).slice(0, 140),
      description: String(s?.description || s?.detail || "").slice(0, 500),
      owner: String(s?.owner || "Owner TBD").slice(0, 60),
      timeline: String(s?.timeline || "TBD").slice(0, 60),
      priority: (["critical", "high", "medium"].includes(String(s?.priority))
        ? String(s?.priority)
        : "medium") as SolutionPlan["steps"][number]["priority"],
    })),
    metrics: strArrayOf(raw?.metrics)
      .slice(0, 6)
      .map((m: any, i: number) => ({
        name: String(m?.name || m?.metric || `Metric ${i + 1}`).slice(0, 80),
        target: String(m?.target ?? m?.goal ?? "").slice(0, 80),
      })),
    risks: strArrayOf(raw?.risks)
      .slice(0, 6)
      .map((r: any, i: number) => ({
        risk: String(r?.risk || r?.name || `Risk ${i + 1}`).slice(0, 200),
        mitigation: String(r?.mitigation || r?.plan || "").slice(0, 300),
      })),
    quickWins: strArray(raw?.quickWins ?? raw?.quick_wins).slice(0, 5),
  };
}

export function coerceVerification(raw: any, attempt: number): VerificationResult {
  const verdictRaw = String(raw?.verdict || raw?.decision || "").toUpperCase();
  const issues = strArray(raw?.issues).slice(0, 6);
  return {
    verdict: verdictRaw === "PASS" || verdictRaw === "RETRY" ? (verdictRaw as VerificationResult["verdict"]) : issues.length === 0 ? "PASS" : "RETRY",
    score: clampPct(raw?.score, 75),
    strengths: strArray(raw?.strengths).slice(0, 4),
    issues,
    feedback: String(raw?.feedback || raw?.notes || "").slice(0, 600),
    attempt,
  };
}

export function coerceSimulation(raw: any): SimulationScenario[] {
  const arr = Array.isArray(raw) ? raw : Array.isArray(raw?.scenarios) ? raw.scenarios : [];
  return arr.slice(0, 4).map((s: any, i: number) => ({
    name: String(s?.name || `Scenario ${i + 1}`).slice(0, 80),
    outcome: String(s?.outcome || s?.result || "").slice(0, 300),
    probability: clampPct(s?.probability ?? s?.likelihood, 33),
  }));
}

function strArrayOf(v: unknown): any[] {
  return Array.isArray(v) ? v : [];
}
