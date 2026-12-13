import { runTools } from "./tools";
import type {
  Answer,
  Category,
  Classification,
  ConfidenceUpdate,
  EvidenceItem,
  Hypothesis,
  ProblemObject,
  SimulationScenario,
  SolutionPlan,
  VerificationResult,
} from "./types";

/* ── Simulated Brain · Phase 2 agents ───────────────────────────────────
 * Research / Analysis / Simulation / Generation / Verification.
 * Deterministic, evidence-driven heuristics — identical output contract
 * to the live LLM agents.
 * ──────────────────────────────────────────────────────────────────────── */

const clamp = (n: number) => Math.max(2, Math.min(97, Math.round(n)));

/* ── Researcher: turn tools + user answers into evidence items ───────── */

export async function simResearch(problem: ProblemObject): Promise<EvidenceItem[]> {
  const category = problem.classification?.category ?? "business";
  const toolNames =
    category === "business"
      ? ["business-memory", "metrics-analyzer", "cause-checklist", "benchmark-recall"]
      : ["metrics-analyzer", "cause-checklist", "benchmark-recall"];
  const outputs = await runTools(toolNames, {
    text: problem.rawProblem,
    category,
  });

  const items: EvidenceItem[] = [];
  let n = 1;

  /* Business Memory output is translated into concrete, data-backed evidence
   * items — every statement cites the real dataset (company, %, product names). */
  const memory = outputs.find((o) => o.tool === "business-memory");
  if (memory && !memory.data.unavailable) {
    const d = memory.data as {
      company?: string;
      industry?: string;
      months?: number;
      ytdRevenue?: number;
      revenueChangePct?: number | null;
      trafficChangePct?: number | null;
      adSpendChangePct?: number | null;
      returningShareDropPct?: number | null;
      inactive90Count?: number;
      stockoutCount?: number;
      topProducts?: { name: string; revenue: number }[];
      profitLeaders?: { name: string; marginPct: number; grossProfit: number }[];
      topProfitProduct?: string | null;
      topProfitMarginPct?: number | null;
      topProfitGrossProfit?: number | null;
    };
    if (d.revenueChangePct != null && d.revenueChangePct <= -1) {
      items.push({
        id: `E${n++}`,
        source: "business-memory",
        content: `Real revenue data shows a ${Math.abs(d.revenueChangePct).toFixed(1)}% decline over the last 3 months (${d.company}). This quantifies the problem directly.`,
        supports: ["H3", "H1"],
        contradicts: [],
      });
    }
    if (d.adSpendChangePct != null && d.adSpendChangePct <= -2) {
      items.push({
        id: `E${n++}`,
        source: "business-memory",
        content: `Marketing/ad spend actually FELL ${Math.abs(d.adSpendChangePct).toFixed(1)}% per Business Memory — directly validates under-investment in the funnel.`,
        supports: ["H3"],
        contradicts: [],
      });
    }
    if (d.trafficChangePct != null && d.trafficChangePct <= -2) {
      items.push({
        id: `E${n++}`,
        source: "business-memory",
        content: `Site traffic declined ${Math.abs(d.trafficChangePct).toFixed(1)}% in the same window — top-of-funnel is shrinking, not just conversion.`,
        supports: ["H1", "H3"],
        contradicts: [],
      });
    }
    if ((d.inactive90Count ?? 0) > 0) {
      items.push({
        id: `E${n++}`,
        source: "business-memory",
        content: `${d.inactive90Count} previous customers have no orders in 90+ days — repeat business is leaking.`,
        supports: ["H1"],
        contradicts: [],
      });
    }
    if (d.topProfitProduct && d.topProfitMarginPct != null) {
      items.push({
        id: `E${n++}`,
        source: "business-memory",
        content: `Profit engine is ${d.topProfitProduct} at ${d.topProfitMarginPct}% gross margin (৳${(d.topProfitGrossProfit ?? 0).toLocaleString()} gp). Price/margin structure is healthy.`,
        supports: [],
        contradicts: ["H4"],
      });
    }
    if ((d.stockoutCount ?? 0) > 0) {
      items.push({
        id: `E${n++}`,
        source: "business-memory",
        content: `${d.stockoutCount} product(s) had stockout days last month while demand stayed high — lost-sales channel exists.`,
        supports: ["H3"],
        contradicts: [],
      });
    }
  } else {
    items.push({
      id: `E${n++}`,
      source: "business-memory",
      content: memory?.summary ?? "Business Memory not connected — proceeding on statement-provided signals only.",
      supports: [],
      contradicts: [],
    });
  }

  for (const out of outputs) {
    if (out.tool === "business-memory") continue;
    items.push({
      id: `E${n++}`,
      source: out.tool,
      content: out.summary,
      supports: [],
      contradicts: [],
    });
  }

  const answerText = (problem.answers ?? []).map((a) => a.text).join(" \n ").toLowerCase();

  if (category === "business") {
    const spendChangedUp = /(increased|raised|boosted|doubled)/.test(answerText) &&
      /(spend|budget|ads|advertis|campaign)/.test(answerText);
    const trafficSteady =
      /(traffic|lead volume|leads|visits)[^.;]*(steady|stable|flat|same|unchanged|held|intact)/.test(answerText) ||
      /only conversion[^.;]*(fall|fell|drop|down|declin)/.test(answerText);
    const trafficFell =
      !trafficSteady &&
      /(traffic|leads?|visits)[^.;]*(fall|fell|drop|down|declin|lower)/.test(answerText);

    items.push({
      id: `E${n++}`,
      source: "user-answers",
      content: trafficFell
        ? "User reports lead/traffic volume fell alongside conversion — consistent with demand-side contraction."
        : "Traffic held roughly stable while revenue fell — acquisition volume intact, funnel efficiency suspect.",
      supports: trafficFell ? ["H1"] : ["H3"],
      contradicts: trafficFell ? ["H3"] : ["H1"],
    });
    items.push({
      id: `E${n++}`,
      source: "user-answers",
      content: spendChangedUp
        ? "Marketing spend increased yet results declined — points away from under-investment toward competitive or demand shifts."
        : "Spend/mix roughly unchanged during the decline window — performance decay of existing channels is the leading explanation.",
      supports: spendChangedUp ? ["H2"] : ["H3"],
      contradicts: spendChangedUp ? ["H3"] : ["H4"],
    });
    if (/no competitor|none|not aware/.test(answerText)) {
      items.push({
        id: `E${n++}`,
        source: "user-answers",
        content: "No competitor launches or aggressive discounting observed by the user.",
        supports: [],
        contradicts: ["H2"],
      });
    }
  } else if (category === "technical") {
    const recentDeploy = /(yes|deploy|release|config change)/.test(answerText);
    items.push({
      id: `E${n++}`,
      source: "user-answers",
      content: recentDeploy
        ? "A deploy/config change immediately preceded symptom onset."
        : "No deploy immediately before onset — shift weight to dependency and capacity causes.",
      supports: recentDeploy ? ["H1"] : ["H2", "H3"],
      contradicts: recentDeploy ? ["H2"] : ["H1"],
    });
  } else {
    const envTriggers = /(phone|social|notif|noise|roommate|bed)/.test(answerText);
    items.push({
      id: `E${n++}`,
      source: "user-answers",
      content: envTriggers
        ? "Concrete environmental distractions identified in the user's own description."
        : "No single obvious distraction named — pattern is more diffuse.",
      supports: envTriggers ? ["H2"] : ["H1"],
      contradicts: [],
    });
    const lowSleep = /[0-5]\s*(hours|hrs)/.test(answerText);
    items.push({
      id: `E${n++}`,
      source: "user-answers",
      content: lowSleep
        ? "Reported sleep is below the cognitive-performance threshold (<6h)."
        : "Sleep appears adequate; energy less likely to be the binding constraint.",
      supports: lowSleep ? ["H3"] : [],
      contradicts: lowSleep ? [] : ["H3"],
    });
  }

  return items;
}

/* ── Analyst: revise hypothesis confidences from evidence ────────────── */

const SUPPORT_BOOST = 14;
const CONTRADICT_PENALTY = 16;

export function simAnalyze(
  hypotheses: Hypothesis[],
  evidence: EvidenceItem[]
): ConfidenceUpdate[] {
  const scores = new Map(hypotheses.map((h) => [h.id, h.confidence]));

  for (const e of evidence) {
    for (const h of e.supports) scores.set(h, clamp((scores.get(h) ?? 30) + SUPPORT_BOOST));
    for (const h of e.contradicts)
      scores.set(h, clamp((scores.get(h) ?? 30) - CONTRADICT_PENALTY));
  }

  // Guarantee a decisive headline: strongest hypothesis gets a consolidation nudge.
  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]);
  if (ranked.length > 1 && ranked[0][1] - ranked[1][1] < 15) {
    scores.set(ranked[0][0], clamp(ranked[0][1] + 8));
    scores.set(ranked[1][0], clamp(ranked[1][1] - 8));
  }

  return hypotheses.map((h) => {
    const after = scores.get(h.id) ?? h.confidence;
    const supporting = evidence.filter((e) => e.supports.includes(h.id)).map((e) => e.source);
    const contradicting = evidence.filter((e) => e.contradicts.includes(h.id)).map((e) => e.source);
    const parts: string[] = [];
    if (supporting.length) parts.push(`Supported by ${supporting.join(", ")}`);
    if (contradicting.length) parts.push(`Weakened by ${contradicting.join(", ")}`);
    if (!parts.length) parts.push("No direct evidence found — confidence decays toward prior");
    return {
      id: h.id,
      statement: h.statement,
      before: h.confidence,
      after,
      reasoning: `${parts.join(". ")}. Net revision ${h.confidence}% → ${after}%.`,
    };
  });
}

export function topHypothesis(updates: ConfidenceUpdate[]): ConfidenceUpdate {
  return [...updates].sort((a, b) => b.after - a.after)[0];
}

/* ── Simulator: scenario stress-tests around the plan ────────────────── */

export function simSimulate(cls: Classification): SimulationScenario[] {
  const horizon =
    cls.category === "business" ? "8-week recovery window"
      : cls.category === "technical" ? "next release cycle" : "next 4 weeks";
  return [
    {
      name: "Best case",
      outcome: `Root cause confirmed on first diagnostic pass; targeted fix lands within days and most of the gap closes inside the ${horizon}.`,
      probability: 25,
    },
    {
      name: "Base case",
      outcome: `Dominant driver confirmed but secondary contributors appear; staged fixes recover the majority of losses across the ${horizon}.`,
      probability: 55,
    },
    {
      name: "Worst case",
      outcome: `First diagnosis misses — verification loop forces re-analysis; recovery slips one cycle but the dashboard catches drift early.`,
      probability: 20,
    },
  ];
}

/* ── Generator: convert surviving diagnosis into an actionable plan ──── */

export async function simGenerate(
  cls: Classification,
  problem: ProblemObject,
  rootCause: ConfidenceUpdate
): Promise<SolutionPlan> {
  const pct = problem.rawProblem.match(/(\d+(?:\.\d+)?)\s*%/)?.[0];
  const subject =
    cls.category === "technical" ? "the affected system"
      : cls.category === "personal" ? "your routine" : "revenue";

  /* Data-driven business grounding: pull real product/profit/trend facts. */
  let business: {
    topProduct?: string;
    profitProduct?: string;
    profitMarginPct?: number;
    inactiveCount?: number;
    trendPct?: number | null;
  } = {};
  if (cls.category === "business") {
    try {
      const { computeMetrics } = await import("./business/metrics");
      const { getDataset } = await import("./business/seed");
      const ds = await getDataset();
      const m = computeMetrics(ds);
      business = {
        topProduct: m.topProducts[0]?.product.name,
        profitProduct: m.topProfitProducts[0]?.product.name,
        profitMarginPct: m.topProfitProducts[0]?.marginPct,
        inactiveCount: m.inactive90.length,
        trendPct: m.revenueChangePct,
      };
    } catch {
      /* fall through to generic plan */
    }
  }

  if (cls.category === "personal") {
    return {
      headline: `Environment-first reset targeting: ${rootCause.statement.toLowerCase()}`,
      diagnosis: `Evidence ranks "${rootCause.statement}" as the dominant constraint (${rootCause.after}% confidence). ${rootCause.reasoning}`,
      rootCauses: [rootCause.statement],
      steps: [
        { title: "Write a measurable goal contract", description: `One sentence, numeric target, deadline. Example scaffold derived from your problem: reduce the gap you described${pct ? ` (${pct})` : ""} within 4 weeks.` , owner: "You", timeline: "Day 1", priority: "critical" },
        { title: "Redesign the environment", description: "Remove the top 3 friction sources identified in your answers (device zones, app blockers, physical layout). Willpower is not the fix.", owner: "You", timeline: "Day 1–2", priority: "critical" },
        { title: "Install a daily feedback loop", description: "Track the single key behavior daily (done/not-done). Review every Sunday; adjust one variable at a time.", owner: "You", timeline: "Day 2 → ongoing", priority: "high" },
        { title: "Add external accountability", description: "Weekly check-in with one person who sees the tracker data.", owner: "Accountability partner", timeline: "Week 1 → ongoing", priority: "medium" },
      ],
      metrics: [
        { name: "Key behavior streak", target: "≥6 days/week by week 2" },
        { name: "Primary outcome metric", target: pct ? `Close ≥50% of the ${pct} gap in 4 weeks` : "Measurable movement in 4 weeks" },
      ],
      risks: [
        { risk: "Changing too many variables at once", mitigation: "One variable per week so cause-effect stays readable." },
        { risk: "Motivation dip in week 2–3", mitigation: "Streak tracking + accountability check-in already scheduled." },
      ],
      quickWins: [
        "Physical distance from your main distraction today",
        "Calendar-block the first work session of each day",
        "Set a visible daily scorecard",
      ],
    };
  }

  if (cls.category === "technical") {
    return {
      headline: `Regression-first triage plan for ${subject}, anchored on: ${rootCause.statement.toLowerCase()}`,
      diagnosis: `Post-evidence ranking puts "${rootCause.statement}" at ${rootCause.after}% confidence as the dominant driver. ${rootCause.reasoning}`,
      rootCauses: [rootCause.statement],
      steps: [
        { title: "Freeze & bisect", description: "Roll back to last known-good release; confirm symptom disappears. This converts correlation into causation within hours.", owner: "On-call engineer", timeline: "Day 1", priority: "critical" },
        { title: "Diff the suspect range", description: "Code/config diff across the implicated releases with special attention to hot paths flagged by traces.", owner: "Owning team", timeline: "Day 1–2", priority: "critical" },
        { title: "Fix forward behind a flag", description: "Ship the corrected change dark, enable gradually (1%→10%→100%) watching error/latency SLOs.", owner: "Owning team", timeline: "Day 3–5", priority: "high" },
        { title: "Harden the pipeline", description: "Add the missed regression class to CI (load test, contract test, or canary alert that would have caught this).", owner: "Platform", timeline: "Week 2", priority: "medium" },
      ],
      metrics: [
        { name: "Error rate / p99 latency", target: "Back inside SLO within 48h of rollback" },
        { name: "Change failure rate", target: "<15% over next quarter" },
      ],
      risks: [
        { risk: "Rollback loses intentional product changes", mitigation: "Feature-flag granularity so only the offending path reverts." },
        { risk: "Bisect window too wide", mitigation: "Trace/log correlation narrows candidate commits first." },
      ],
      quickWins: [
        "Enable enhanced tracing on the suspect path now",
        "Snapshot current dashboards for the incident review",
        "Announce freeze window to stop unrelated deploys",
      ],
    };
  }

  const dataAnchor = business.profitProduct
    ? business.topProduct
      ? `Real records show ${business.topProduct} is the revenue leader and ${business.profitProduct} is the profit engine at ${business.profitMarginPct ?? 0}% margin`
      : `Real records show ${business.profitProduct} is the profit engine at ${business.profitMarginPct ?? 0}% margin`
    : subject;

  return {
    headline: `Revenue recovery plan targeting the dominant driver: ${rootCause.statement.toLowerCase()}`,
    diagnosis: `Evidence analysis elevates "${rootCause.statement}" to ${rootCause.after}% confidence as the primary cause${
      pct ? ` of the reported ${pct} decline` : ""
    }. ${rootCause.reasoning}. Data check: ${dataAnchor}${
      business.trendPct != null
        ? `, with revenue ${business.trendPct >= 0 ? "up" : "down"} ${Math.abs(business.trendPct).toFixed(1)}% over the last 3 months`
        : ""
    }.`,
    rootCauses: [rootCause.statement],
    steps: [
      { title: "Full-funnel diagnostic (48 hours)", description: `Pull sales by segment/channel and overlay marketing spend, traffic, conversion and any price changes on one timeline. Confirm the dominant leak with data, not opinion${business.topProduct ? ` — start with the ${business.topProduct} line` : ""}.`, owner: "Growth analyst", timeline: "Day 1–2", priority: "critical" },
      { title: "Stop the bleeding in the worst channel", description: `Reallocate budget away from the weakest-performing channel identified in step 1${pct ? ` and set weekly checkpoints to recover the ${pct} gap` : ""}${business.profitProduct ? `; protect ${business.profitProduct} (${business.profitMarginPct ?? 0}% margin) shelf placement and promotion` : ""}.`, owner: "Marketing lead", timeline: "Week 1", priority: "critical" },
      { title: "Launch win-back motion", description: `Target the ${business.inactiveCount ?? 0} lapsed customers with a time-boxed offer; measure redemption separately from new-acquisition promos.`, owner: "Sales + CRM", timeline: "Week 1–3", priority: "high" },
      { title: "Pricing/packaging experiment", description: "Test one alternative price point or bundle against control on 10–20% of traffic for two weeks — lean on healthy-margin products first.", owner: "Product marketing", timeline: "Week 2–4", priority: "medium" },
      { title: "Install a weekly revenue command dashboard", description: "Single screen: pipeline coverage, channel CAC, conversion rate, churn — reviewed every Monday with owners named per metric.", owner: "Ops", timeline: "Week 2 → ongoing", priority: "high" },
    ],
    metrics: [
      { name: "Revenue vs. baseline", target: pct ? `Recover ≥50% of the ${pct} decline within 8 weeks` : "Positive month-over-month trend within 8 weeks" },
      { name: "Funnel conversion rate", target: "Return to pre-decline level within 6 weeks" },
      { name: "Win-back redemption", target: "≥8% of contacted lapsed customers" },
    ],
    risks: [
      { risk: "Misattributing cause and cutting the wrong channel", mitigation: "Step 1 diagnostic gates all reallocation decisions." },
      { risk: "Discounts eroding margin permanently", mitigation: "All offers time-boxed and segmented to lapsed customers only; exclude the highest-margin SKUs from blanket discounts." },
      { risk: "Team bandwidth stretched across five workstreams", mitigation: "Strict priority order; quick wins are deliberately low-effort." },
    ],
    quickWins: [
      "Pause bottom-decile ad sets today",
      "Personal outreach to top-20 at-risk accounts this week",
      "Re-engage warm leads who went quiet in the decline window",
      business.profitProduct ? `Feature ${business.profitProduct} as the hero SKU in next campaign` : "Re-optimize the best-margin product listing",
    ].slice(0, 3),
  };
}

/* ── Verifier: score the generated plan ──────────────────────────────── */

export function simVerify(plan: SolutionPlan, attempt: number): VerificationResult {
  const issues: string[] = [];
  if (plan.steps.length < 3) issues.push("Plan has fewer than three actionable steps.");
  if (!plan.metrics.some((m) => m.target.length > 0))
    issues.push("At least one metric must have a concrete target.");
  if (!plan.risks.some((r) => r.mitigation.length > 0))
    issues.push("Every risk needs a mitigation.");

  const score = Math.min(96, 82 + plan.steps.filter((s) => s.timeline !== "TBD").length * 2 +
    (plan.metrics.length >= 2 ? 4 : 0));

  return {
    verdict: issues.length === 0 ? "PASS" : "RETRY",
    score,
    strengths: [
      "Steps are sequenced with owners and timelines.",
      "Success metrics are measurable and time-bound.",
      "Risks carry explicit mitigations.",
    ],
    issues,
    feedback:
      issues.length === 0
        ? "Plan is specific, sequenced, measurable and risk-aware. Cleared for delivery."
        : "Address the listed gaps and regenerate before delivery.",
    attempt,
  };
}
