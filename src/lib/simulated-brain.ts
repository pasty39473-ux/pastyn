import type {
  Category,
  Classification,
  ClarifyingQuestion,
  Hypothesis,
  InfoAudit,
  WorkflowPlan,
} from "./types";

/* ── Simulated Brain · Phase 1 agents ───────────────────────────────────
 * Deterministic replacements for classifier / planner / hypothesis
 * engine / auditor when no Azure OpenAI credentials are configured.
 * Same contract as the live agents — only the reasoning source differs.
 * ──────────────────────────────────────────────────────────────────────── */

const has = (text: string, words: string[]) => words.some((w) => text.includes(w));

export function detectCategory(text: string): Category {
  const t = text.toLowerCase();
  if (
    has(t, ["api", "bug", "server", "latency", "crash", "deploy", "database", "error", "outage",
      "performance", "memory leak", "timeout", "kubernetes", "sql", "frontend", "backend", "p99",
      "uptime", "regression"])
  )
    return "technical";
  if (
    has(t, ["focus", "sleep", "stress", "study", "exam", "habit", "procrastinat", "weight",
      "anxiety", "motivation", "discipline", "burnout", "productiv", "concentrat"])
  )
    return "personal";
  return "business";
}

/* ── Classifier ─────────────────────────────────────────────────────── */

export function simClassify(text: string): Classification {
  const category = detectCategory(text);
  const t = text.toLowerCase();
  const pct = text.match(/(\d+(?:\.\d+)?)\s*%/);
  const span = text.match(/(\d+)\s*(day|week|month|year)s?/i);

  const signals: string[] = [];
  if (pct) signals.push(`quantified magnitude: ${pct[0]}`);
  if (span) signals.push(`bounded timeframe: ${span[0]}`);
  if (has(t, ["revenue", "sales", "customers", "profit"])) signals.push("commercial vocabulary");
  if (has(t, ["api", "server", "latency", "deploy"])) signals.push("infrastructure vocabulary");
  if (has(t, ["focus", "habit", "stress", "exam"])) signals.push("behavioral vocabulary");

  const complexity = pct && span ? "complex" : has(t, ["and", "also"]) ? "moderate" : "moderate";

  return {
    category,
    complexity: complexity as Classification["complexity"],
    domain:
      category === "business"
        ? "Commercial / revenue operations"
        : category === "technical"
          ? "Software systems / reliability"
          : "Personal effectiveness",
    summary: `Problem concerns ${category} domain${
      pct ? ` with a reported change of ${pct[0]}` : ""
    }${span ? ` over the last ${span[0]}` : ""}. Treated as ${
      complexity === "complex" ? "multi-factor" : "single-domain"
    } and routed to the ${category} solution workflow.`,
    signals,
  };
}

/* ── Planner ────────────────────────────────────────────────────────── */

export function simPlan(cls: Classification): WorkflowPlan {
  const common = [
    { name: "Audit known vs. missing information", agent: "auditor" as const, description: "Separate established facts from assumptions; list what must be learned." },
    { name: "Generate & rank hypotheses", agent: "analyst" as const, description: "Produce competing explanations with initial confidence scores." },
    { name: "Gather evidence via tools", agent: "researcher" as const, description: "Run metrics analysis, cause checklist and benchmark recall." },
    { name: "Update confidences from evidence", agent: "analyst" as const, description: "Bayesian-style revision of every hypothesis." },
    { name: "Simulate scenarios", agent: "simulator" as const, description: "Stress-test candidate solutions across best/base/worst cases." },
    { name: "Generate actionable plan", agent: "generator" as const, description: "Convert the surviving diagnosis into sequenced steps." },
    { name: "Verify before delivery", agent: "verifier" as const, description: "Score the plan; retry generation until it passes." },
  ];
  return {
    approach:
      cls.category === "business"
        ? "Evidence-led commercial diagnosis: isolate the dominant driver of decline before recommending action."
        : cls.category === "technical"
          ? "Regression-first triage: rule out recent changes, then dependencies, then resource limits."
          : "Behavioral systems approach: fix environment and feedback loops before adding willpower.",
    steps: common,
    needsExternalData: cls.complexity !== "simple",
  };
}

/* ── Hypothesis Engine (initial set) ─────────────────────────────────── */

export function simHypotheses(cls: Classification): Hypothesis[] {
  if (cls.category === "technical") {
    return [
      { id: "H1", statement: "A recent deploy introduced a regression.", confidence: 55, rationale: "Timing correlation between releases and symptom onset is the most common technical cause.", evidenceNeeded: ["Deploy timeline", "Error rates by release"] },
      { id: "H2", statement: "An upstream dependency degraded.", confidence: 20, rationale: "External services can shift independently of your changes.", evidenceNeeded: ["Dependency status history"] },
      { id: "H3", statement: "Resources are saturating (CPU/memory/connections).", confidence: 40, rationale: "Load growth eventually exceeds fixed capacity ceilings.", evidenceNeeded: ["Resource utilization trend"] },
      { id: "H4", statement: "Data growth changed query plans.", confidence: 30, rationale: "Query planners flip plans at size thresholds, not dates.", evidenceNeeded: ["Slow query log"] },
    ];
  }
  if (cls.category === "personal") {
    return [
      { id: "H1", statement: "Goals are unclear or unmeasurable.", confidence: 45, rationale: "Vague targets reliably produce inconsistent execution.", evidenceNeeded: ["Written goal statement"] },
      { id: "H2", statement: "Environment enables distraction.", confidence: 60, rationale: "Friction in the immediate environment dominates willpower over time.", evidenceNeeded: ["Distraction inventory"] },
      { id: "H3", statement: "Energy management is the constraint (sleep/health).", confidence: 35, rationale: "Cognitive output tracks sleep quality closely.", evidenceNeeded: ["Two-week energy log"] },
      { id: "H4", statement: "Method mismatch with the material.", confidence: 30, rationale: "Passive techniques underperform for retention-heavy work.", evidenceNeeded: ["Study technique breakdown"] },
    ];
  }
  return [
    { id: "H1", statement: "Customer demand decreased.", confidence: 40, rationale: "Market-level contraction would explain a broad revenue drop.", evidenceNeeded: ["Traffic / lead volume history", "Seasonality comparison YoY"] },
    { id: "H2", statement: "A competitor entered the market or gained share.", confidence: 25, rationale: "Competitive pressure typically shows as lower win rates, not lower traffic.", evidenceNeeded: ["Win/loss notes", "Competitor launch timeline"] },
    { id: "H3", statement: "Marketing performance declined.", confidence: 65, rationale: "Funnel efficiency drops often follow spend, creative or channel changes within weeks.", evidenceNeeded: ["Spend by channel", "CTR / conversion trend"] },
    { id: "H4", statement: "Pricing or packaging changed negatively.", confidence: 35, rationale: "Price moves have immediate elasticity effects on conversion.", evidenceNeeded: ["Price change log", "Churn movement"] },
  ];
}

/* ── Auditor: what do we know? what's missing? ───────────────────────── */

interface QDef extends ClarifyingQuestion {
  hypId: string;
}

const QUESTION_BANKS: Record<Category, QDef[]> = {
  business: [
    { id: "Q1", question: "Has total marketing spend or channel mix changed in the last 90 days?", why: "Directly tests H3 (marketing performance declined).", hypId: "H3" },
    { id: "Q2", question: "Did traffic/lead volume fall too, or only conversion?", why: "Separates demand loss (H1) from funnel-efficiency loss (H3).", hypId: "H1" },
    { id: "Q3", question: "Did any competitor launch, discount, or enter your market recently?", why: "Tests H2 (competitive pressure).", hypId: "H2" },
    { id: "Q4", question: "When did you last change pricing, packaging or discounts?", why: "Tests H4 (price elasticity effect).", hypId: "H4" },
  ],
  technical: [
    { id: "Q1", question: "Was there a deploy or config change right before symptoms began?", why: "Directly tests H1 (regression).", hypId: "H1" },
    { id: "Q2", question: "Which external dependencies does the affected system rely on?", why: "Scopes H2 (upstream degradation).", hypId: "H2" },
    { id: "Q3", question: "What did CPU/memory/connection metrics look like during incidents?", why: "Tests H3 (saturation).", hypId: "H3" },
  ],
  personal: [
    { id: "Q1", question: "Can you state the goal as a measurable outcome with a deadline?", why: "Tests H1 (goal clarity).", hypId: "H1" },
    { id: "Q2", question: "Where and when does the unwanted behavior actually happen?", why: "Maps environment triggers for H2.", hypId: "H2" },
    { id: "Q3", question: "How many hours of sleep have you averaged over the last two weeks?", why: "Tests H3 (energy constraint).", hypId: "H3" },
  ],
};

export function simAudit(
  cls: Classification,
  hypotheses: Hypothesis[]
): InfoAudit {
  const bank = QUESTION_BANKS[cls.category];
  const validIds = new Set(hypotheses.map((h) => h.id));

  const knownFacts: string[] = [];
  const t = cls.signals.join("; ");
  if (t) knownFacts.push(`Reported signals: ${t}`);
  knownFacts.push(`Problem category classified as ${cls.category} (${cls.domain}).`);
  knownFacts.push(`${hypotheses.length} competing explanations generated and ranked.`);

  const assumptions =
    cls.category === "business"
      ? ["Reported figures are directionally accurate.", "Decline is sustained rather than a one-off dip."]
      : cls.category === "technical"
        ? ["Symptoms are reproducible rather than intermittent-only."]
        : ["Reporter wants to change the current pattern."];

  return {
    knownFacts,
    assumptions,
    missing: bank.filter((q) => validIds.has(q.hypId)),
    sufficient: false,
    rationale:
      "Core diagnostic questions remain unanswered. Each missing item maps to a specific hypothesis it can eliminate — answering them lets SolveX discard weak explanations with evidence instead of guessing.",
  };
}

export function questionsWithTargets(audit: InfoAudit): QDef[] {
  return audit.missing.map((q) => ({
    ...q,
    hypId: QUESTION_BANKS[detectCategory(q.question)].find((b) => b.id === q.id)?.hypId ?? "H1",
  }));
}
