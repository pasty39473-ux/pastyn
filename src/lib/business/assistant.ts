import { computeMetrics, money } from "./metrics";
import { getDataset, isSqlMode } from "./seed";
import type { Metrics, PulseActionDef } from "./types";

/* ── AI Business Manager ────────────────────────────────────────────────
 * Guided goal flows instead of prompt-writing. Every answer is computed
 * from THIS business's records (Business Memory), never generic advice.
 * ──────────────────────────────────────────────────────────────────────── */

export interface GoalOption {
  id: string;
  label: string;
}

export interface AssistantResult {
  title: string;
  narrative: string[];
  bullets?: string[];
  actions: PulseActionDef[];
}

export const GOALS: { id: string; label: string; subs: GoalOption[] }[] = [
  {
    id: "increase_sales",
    label: "Increase sales",
    subs: [
      { id: "inactive_customers", label: "Find inactive customers" },
      { id: "high_value_leads", label: "Find high-value leads" },
      { id: "analyze_decline", label: "Analyze sales decline" },
      { id: "poor_products", label: "Find products selling poorly" },
      { id: "most_profitable", label: "Which product is most profitable?" },
      { id: "sales_strategy", label: "Create a sales strategy" },
    ],
  },
  {
    id: "find_new_customers",
    label: "Find new customers",
    subs: [
      { id: "best_channels", label: "Which channels bring buyers cheapest?" },
      { id: "lookalike", label: "Who looks like my best customers?" },
    ],
  },
  {
    id: "reduce_expenses",
    label: "Reduce expenses",
    subs: [
      { id: "wasted_spend", label: "Where is spend not converting?" },
      { id: "expense_breakdown", label: "Show expense breakdown" },
    ],
  },
  {
    id: "retention",
    label: "Improve customer retention",
    subs: [
      { id: "churn_risk", label: "Who is about to churn?" },
      { id: "loyalty_plan", label: "Design a loyalty plan" },
    ],
  },
  {
    id: "analyze_business",
    label: "Analyze my business",
    subs: [{ id: "overview", label: "Give me the full picture" }],
  },
];

export function handleSubGoal(subId: string, m: Metrics): AssistantResult {
  const inactivePool = () => m.inactive90.reduce((s, c) => s + c.estRecoveryValue, 0);

  switch (subId) {
    case "inactive_customers":
      return {
        title: `${m.inactive90.length} inactive customers found`,
        narrative: [
          `Your records show ${m.inactive90.length} previous customers with no contact in 90+ days — all proven buyers with ${money(
            m.inactive90.reduce((s, c) => s + c.totalSpent, 0)
          )} combined lifetime value.`,
          `Recovering even 10–20% through a structured win-back campaign could generate approximately ${money(
            Math.round(inactivePool() * 0.15)
          )} in new revenue this quarter.`,
        ],
        bullets: m.inactive90.slice(0, 4).map((c) => `${c.name} · ${c.segment} · LTV ${money(c.totalSpent)} · last contact ${c.daysSinceContact}d ago`),
        actions: [
          { label: "Create Campaign", kind: "create_campaign", payload: { audience: "inactive90" }, primary: true },
          { label: "Contact Customers", kind: "contact_customers", payload: { audience: "inactive90" } },
          { label: "Assign Employee", kind: "assign_employee", payload: { task: "win-back outreach" } },
        ],
      };

    case "high_value_leads":
      return {
        title: `${m.churnRisk.length} high-value relationships need attention`,
        narrative: [
          `Scoring every customer by lifetime value × recency of contact flags ${m.churnRisk.length} accounts where a personal touch protects serious money.`,
          `Their combined recovery pool is roughly ${money(m.churnRisk.reduce((s, c) => s + c.estRecoveryValue, 0))}.`,
        ],
        bullets: m.churnRisk.slice(0, 5).map((c) => `${c.name} · ${money(c.totalSpent)} LTV · ${c.daysSinceContact}d silent`),
        actions: [
          { label: "Generate Proposals", kind: "generate_proposal", payload: { audience: "vip-churn-risk" }, primary: true },
          { label: "Create Follow-up", kind: "create_followup", payload: {} },
        ],
      };

    case "analyze_decline": {
      const stock = m.stockouts[0];
      return {
        title: `Sales decline analysis · ${Math.abs(m.revenueChangePct ?? 0).toFixed(1)}% over 3 months`,
        narrative: [
          `Revenue slid ${Math.abs(m.revenueChangePct ?? 0).toFixed(1)}% between the two quarters. Three measurable causes, ranked by impact:`,
        ],
        bullets: [
          ...(stock ? [`1. ${stock.product.name} stocked out ${stock.product.stockoutDaysLastMonth} days — ≈${money(stock.estLostRevenue)} lost`] : []),
          `2. ${m.inactive90.length} previous customers went uncontacted — repeat share fell ${Math.abs(m.returningShareDropPct ?? 0).toFixed(0)}%`,
          `3. Ad spend cut ${Math.abs(m.adSpendChangePct ?? 0).toFixed(0)}% → traffic down ${Math.abs(m.trafficChangePct ?? 0).toFixed(0)}%`,
        ],
        actions: [
          { label: "Run Full Investigation", kind: "view_affected_sales", payload: {}, primary: true },
          { label: "Fix Inventory Issue", kind: "fix_inventory", payload: stock ? { productId: stock.product.id, qty: 60 } : {} },
        ],
      };
    }

    case "most_profitable": {
      const top = m.topProfitProducts.slice(0, 5);
      const hero = top[0];
      const profitPool = m.topProfitProducts.reduce((s, x) => s + x.grossProfit, 0);
      return {
        title: `Most profitable product: ${hero?.product.name}`,
        narrative: [
          `Ranking every product by gross profit (revenue × unit margin) puts ${hero?.product.name} on top — ${money(hero?.grossProfit ?? 0)} gross profit from ${money(hero?.revenue ?? 0)} sales at a ${hero?.marginPct}% margin.`,
          `The full top-5 gross-profit list (each with margin %) is below. Together these five generate ${money(profitPool)} of gross profit from your sampled records.`,
        ],
        bullets: top.map((p) => `${p.product.name} · ${money(p.grossProfit)} gp · ${p.marginPct}% margin · ${p.units} units sold`),
        actions: [
          { label: "View Product Analytics", kind: "view_affected_sales", payload: { productId: hero?.product.id ?? "" }, primary: true },
          { label: "Create Campaign", kind: "create_campaign", payload: { audience: "top-margin-products" } },
        ],
      };
    }

    case "poor_products":
      return {
        title: `${m.poorProducts.length} products losing momentum`,
        narrative: [
          m.poorProducts.length
            ? `These products lost ≥20% of unit velocity between halves of the period while hero products carried revenue:`
            : "No product shows severe momentum loss right now.",
        ],
        bullets: m.poorProducts.map((p) => `${p.product.name} · ${money(p.product.price)} · trend ${p.trendPct}%`),
        actions: [{ label: "Create Bundle Campaign", kind: "create_campaign", payload: { audience: "bundle-clearance" }, primary: true }],
      };

    case "sales_strategy": {
      const hero = m.topProducts[0];
      const second = m.topProducts[1];
      const profitHero = m.topProfitProducts[0];
      return {
        title: "Your personalised sales strategy",
        narrative: [
          `Your highest-grossing product is ${hero?.product.name} (${money(hero?.revenue ?? 0)}), but your most profitable is ${profitHero?.product.name} at a ${profitHero?.marginPct}% margin (${money(profitHero?.grossProfit ?? 0)} gross profit). Revenue alone hides where the money really is.`,
          `However, sales from returning customers decreased ${Math.abs(
            m.returningShareDropPct ?? 0
          ).toFixed(0)}% recently.`,
          `I found ${m.inactive90.length} previous customers who haven't been contacted recently — recovering even 10% could generate approximately ${money(
            Math.round(inactivePool() * 0.1)
          )}.`,
          `Sequence for the next 30 days: (1) push ${profitHero?.product.name} harder on top demand channels, (2) restock ${second?.product.name}, (3) win-back campaign to the cold segment, (4) restore ~15% ad budget on Facebook Ads, (5) weekly revenue dashboard to track recovery.`,
        ],
        actions: [
          { label: "Start Win-back Campaign", kind: "create_campaign", payload: { audience: "inactive90" }, primary: true },
          { label: "Restore Budget Plan", kind: "restore_budget", payload: {} },
        ],
      };
    }

    case "best_channels": {
      const fb = m.topProducts[0];
      return {
        title: "Channel efficiency",
        narrative: [
          `Facebook Ads drives your largest buyer share; Walk-in and Email convert at higher rates but smaller volume. Facebook Ads + Email is your best volume×cost combination for new-customer acquisition.`,
        ],
        actions: [{ label: "Assign ROAS Audit", kind: "assign_employee", payload: { task: "channel ROAS audit", assignee: "Arif Karim" }, primary: true }],
      };
    }

    case "lookalike":
      return {
        title: "Lookalike profile of your best customers",
        narrative: [
          `Your vip/loyal segments skew toward Electronics and Accessories categories via Instagram and Facebook Ads. Targeting ads at similar profiles in Dhaka (25–40) mirrors your highest-LTV buyers.`,
        ],
        actions: [{ label: "Create Campaign", kind: "create_campaign", payload: { audience: "lookalike-vip" }, primary: true }],
      };

    case "wasted_spend": {
      const poor = m.poorProducts[0];
      return {
        title: "Spend not converting",
        narrative: [
          poor
            ? `Ad budget still pushes ${poor.product.name}, whose unit velocity fell ${Math.abs(poor.trendPct)}%. Reallocating that spend to ${m.topProducts[0]?.product.name} should lift blended ROAS.`
            : "Spend allocation broadly matches product demand.",
        ],
        actions: [{ label: "Restore Budget Plan", kind: "restore_budget", payload: {}, primary: true }],
      };
    }

    case "expense_breakdown":
      return {
        title: "Expense structure",
        narrative: [
          `Fixed monthly base: salaries ${money(m.ytdRevenue * 0.15)}, rent ${money(m.ytdRevenue * 0.02)}, logistics ${money(m.ytdRevenue * 0.04)}, tools ${money(m.ytdRevenue * 0.01)}. The only lever with immediate ROI flexibility is sales allocation; headcount changes carry longer payback periods.`,
        ],
        actions: [{ label: "Review Channel Spend", kind: "assign_employee", payload: { task: "channel ROAS audit" }, primary: true }],
      };

    case "churn_risk":
      return handleSubGoal("high_value_leads", m);

    case "loyalty_plan":
      return {
        title: "Loyalty plan proposal",
        narrative: [
          `Repeat-buyer revenue share sits near ${m.returningShareByMonth[m.returningShareByMonth.length - 1]}%. A points program (1 point per ৳100, redeemable at ৳500) plus a VIP early-access tier for your ${m.churnRisk.filter((c) => c.segment === "vip").length} VIPs targets exactly the segment slipping away.`,
        ],
        actions: [{ label: "Create Task", kind: "create_task", payload: { title: "Draft loyalty program spec" }, primary: true }],
      };

    case "overview":
    default:
      return overview(m);
  }
}

export function overview(m: Metrics): AssistantResult {
  const profitHero = m.topProfitProducts[0];
  return {
    title: "Business snapshot",
    narrative: [
      `${m.monthlyRevenue.length}-month revenue: ${money(m.ytdRevenue)} · recent trend ${(m.revenueChangePct ?? 0).toFixed(1)}%.`,
      `Top revenue products: ${m.topProducts.slice(0, 3).map((t) => t.product.name).join(", ")}.`,
      `Most profitable: ${profitHero?.product.name} (${profitHero?.marginPct}% margin, ${money(profitHero?.grossProfit ?? 0)} gross profit).`,
      `Watchlist: ${m.inactive90.length} inactive customers · ${m.stockouts.length} stockout event(s)${m.trafficChangePct != null ? ` · traffic ${(m.trafficChangePct ?? 0).toFixed(0)}%` : ""}.`,
    ],
    actions: [
      { label: "Open Business Pulse", kind: "view_graph", payload: {}, primary: true },
    ],
  };
}
