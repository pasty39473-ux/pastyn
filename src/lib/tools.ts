import { TOOL_MANIFEST } from "./tools-manifest";
import type { Category } from "./types";

/* ── Tool Manager ───────────────────────────────────────────────────────
 * The Orchestrator never computes itself; it routes work through tools.
 * These built-in tools are deterministic analyzers — they run identically
 * in simulated and live mode (the LLM interprets their output in live mode).
 * The `business-memory` tool reads the REAL Business Memory dataset, so
 * research is grounded in actual records (SQL-sourced or committed JSON).
 * Register external APIs here later (GA, CRM, web search…).
 *
 * NOTE: Server-only. Tool *metadata* lives in tools-manifest.ts so the
 * client (Header) can render the count without pulling fs/SQL into the
 * browser bundle. Data deps are loaded via dynamic import inside the
 * business-memory tool.
 * ──────────────────────────────────────────────────────────────────────── */

export interface ToolOutput {
  tool: string;
  summary: string;
  data: Record<string, unknown>;
}

export type ToolFn = (input: { text: string; category: Category }) => ToolOutput | Promise<ToolOutput>;

interface ToolDef {
  name: string;
  description: string;
  fn: ToolFn;
}

const REGISTRY: Record<string, ToolDef> = {};

function register(def: ToolDef) {
  REGISTRY[def.name] = def;
}

/* Tool 0: business-memory — reads the REAL Business Memory dataset. */
register({
  name: "business-memory",
  description: "Reads the actual business dataset (customers, products, orders, trends) from Business Memory / SQL sources.",
  fn: async () => {
    try {
      const { computeMetrics } = await import("./business/metrics");
      const { getDataset } = await import("./business/seed");
      const ds = await getDataset();
      const m = computeMetrics(ds);
      const profitLeaders = m.topProfitProducts.slice(0, 3).map((p) => ({
        name: p.product.name,
        marginPct: p.marginPct,
        grossProfit: Math.round(p.grossProfit),
      }));
      const top = m.topProducts.slice(0, 3).map((p) => ({
        name: p.product.name,
        revenue: Math.round(p.revenue),
      }));
      const data: Record<string, unknown> = {
        company: ds.profile.name,
        industry: ds.profile.industry,
        months: ds.months.length,
        ytdRevenue: Math.round(m.ytdRevenue),
        revenueChangePct: m.revenueChangePct,
        trafficChangePct: m.trafficChangePct,
        adSpendChangePct: m.adSpendChangePct,
        returningShareDropPct: m.returningShareDropPct,
        inactive90Count: m.inactive90.length,
        stockoutCount: m.stockouts.length,
        topProducts: top,
        profitLeaders,
        topProfitProduct:
          profitLeaders[0]?.name ?? null,
        topProfitMarginPct: profitLeaders[0]?.marginPct ?? null,
        topProfitGrossProfit: profitLeaders[0]?.grossProfit ?? null,
      };
      return {
        tool: "business-memory",
        summary: `Loaded Business Memory: ${ds.profile.name} (${ds.profile.industry}), ${ds.months.length} months, ${ds.products.length} products, ${ds.customers.length} customers, YTD revenue ৳${Math.round(
          m.ytdRevenue
        ).toLocaleString()}, revenue change ${(m.revenueChangePct ?? 0).toFixed(1)}%, traffic ${(
          m.trafficChangePct ?? 0
        ).toFixed(1)}%, ad spend ${(m.adSpendChangePct ?? 0).toFixed(1)}%, ${m.inactive90.length} inactive customers.`,
        data,
      };
    } catch (err) {
      return {
        tool: "business-memory",
        summary: `Business Memory unavailable: ${err instanceof Error ? err.message : "unknown error"}`,
        data: { unavailable: true, reason: err instanceof Error ? err.message : "unknown" },
      };
    }
  },
});

/* Tool 1: metrics-analyzer — extracts quantities & time spans from text. */
register({
  name: "metrics-analyzer",
  description: "Extracts numeric signals (% changes, durations) from the problem statement.",
  fn: ({ text }) => {
    const pcts = [...text.matchAll(/(-?\d+(?:\.\d+)?)\s*%/g)].map((m) => parseFloat(m[1]));
    const months = [...text.matchAll(/(\d+)\s*(month|week|day|year)s?/gi)].map((m) => ({
      value: parseInt(m[1], 10),
      unit: m[2].toLowerCase(),
    }));
    const money = [...text.matchAll(/[$€£]\s?(\d[\d,.]*)\s?(k|m|million|thousand)?/gi)].map((m) => m[0]);

    const data: Record<string, unknown> = { percentages: pcts, durations: months, monetary: money };
    let summary = "No explicit numeric metrics detected — qualitative analysis only.";
    if (pcts.length > 0 && months.length > 0) {
      const perPeriod =
        months[0].unit === "month" && months[0].value > 0
          ? Math.abs(pcts[0]) / months[0].value
          : NaN;
      data.impliedRatePerMonth = Number.isFinite(perPeriod) ? `${perPeriod.toFixed(1)}%` : "n/a";
      summary = `Detected change of ${pcts.map((p) => `${p}%`).join(", ")} over ${
        months[0].value
      } ${months[0].unit}(s)${
        Number.isFinite(perPeriod) ? ` → ~${perPeriod.toFixed(1)}% per ${months[0].unit.replace(/s$/, "")}` : ""
      }. Severity: ${Math.abs(pcts[0]) > 20 ? "HIGH" : "MODERATE"}.`;
    } else if (pcts.length > 0) {
      summary = `Detected magnitude signal: ${pcts.map((p) => `${p}%`).join(", ")}.`;
    }
    return { tool: "metrics-analyzer", summary, data };
  },
});

/* Tool 2: cause-checklist — category-specific ranked cause taxonomy. */
const CAUSE_LIBRARY: Record<Category, { cause: string; probe: string }[]> = {
  business: [
    { cause: "Demand / market size shifted", probe: "Total addressable demand & seasonality comparison YoY" },
    { cause: "Competitor entry or aggressive pricing", probe: "Competitor launch timeline vs. decline onset" },
    { cause: "Marketing funnel performance declined", probe: "Spend, CTR, conversion by channel month over month" },
    { cause: "Pricing or packaging changed negatively", probe: "Price change log vs. churn & win-rate movement" },
    { cause: "Product quality / retention issue", probe: "Churn, refunds, NPS, support ticket volume" },
    { cause: "Sales execution gap", probe: "Pipeline coverage, rep ramp, quota attainment" },
  ],
  technical: [
    { cause: "Recent deploy introduced regression", probe: "Diff last known-good release → incident window" },
    { cause: "Upstream dependency degradation", probe: "Dependency status pages & error budgets" },
    { cause: "Resource saturation (CPU/mem/IO/connections)", probe: "Infra dashboards around onset timestamp" },
    { cause: "Data growth changed query plans", probe: "Slow query log & table size trend" },
    { cause: "Config / infrastructure drift", probe: "IaC diff vs. runtime state" },
  ],
  personal: [
    { cause: "Unclear goals / priorities", probe: "Written goal audit — can it be measured today?" },
    { cause: "Environment enables distraction", probe: "Friction inventory of the working space/tools" },
    { cause: "Energy management (sleep, health)", probe: "Sleep & energy log for 2 weeks" },
    { cause: "Method mismatch with material", probe: "Practice-vs-passive study ratio" },
    { cause: "Accountability gap", probe: "Existence of external check-in cadence" },
  ],
};

register({
  name: "cause-checklist",
  description: "Ranked common-root-cause checklist tailored to the problem category.",
  fn: ({ category }) => {
    const causes = CAUSE_LIBRARY[category];
    return {
      tool: "cause-checklist",
      summary: `Loaded ${causes.length}-point root-cause checklist for ${category} problems.`,
      data: { causes },
    };
  },
});

/* Tool 3: benchmark-recall — static reference points for calibration. */
const BENCHMARKS: Record<Category, string[]> = {
  business: [
    "Healthy B2B monthly churn is typically <2%; consumer <7%.",
    "A sudden >15% revenue drop within one quarter usually traces to 1–2 dominant causes, not diffuse decay.",
    "Marketing-attributed declines often show up 2–6 weeks after spend/creative changes.",
    "Competitor entries typically show as flat traffic but lower conversion, not lower traffic.",
  ],
  technical: [
    "p99 latency spikes right after deploys are regression-class ~70% of the time.",
    "Connection-pool exhaustion typically presents as intermittent timeouts under load.",
    "N+1 query regressions scale with traffic growth, not deploy timing alone.",
  ],
  personal: [
    "Environment design beats willpower for sustained behavior change.",
    "Spaced repetition outperforms re-reading by large margins in retention studies.",
    "Two weeks of consistent tracking materially improves diagnosis of habit problems.",
  ],
};

register({
  name: "benchmark-recall",
  description: "Reference benchmarks used to calibrate hypothesis confidences.",
  fn: ({ category }) => {
    const items = BENCHMARKS[category];
    return {
      tool: "benchmark-recall",
      summary: `Recalled ${items.length} calibration benchmarks.`,
      data: { benchmarks: items },
    };
  },
});

/** Task Router entrypoint: run the tools relevant to the current stage. */
export async function runTools(
  names: string[],
  input: { text: string; category: Category }
): Promise<ToolOutput[]> {
  const out: ToolOutput[] = [];
  for (const n of names) {
    const def = REGISTRY[n];
    if (def) out.push(await def.fn(input));
  }
  return out;
}

export function listTools(): { name: string; description: string }[] {
  return Object.values(REGISTRY).map(({ name, description }) => ({ name, description }));
}
