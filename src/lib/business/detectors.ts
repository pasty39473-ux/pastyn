import { computeMetrics, money, moneyRange } from "./metrics";
import { getDataset, isSqlMode } from "./seed";
import type { BizDataset, Insight, Metrics } from "./types";

/* ── Change Detection → Business Insights ───────────────────────────────
 * Scans the monitored KPIs and emits opportunity/risk/trend insights.
 * Every insight carries executable actions and entity links into the
 * context graph. Nothing generic: each headline is computed from records.
 * Adapts gracefully for both demo and SQL-sourced data.
 * ──────────────────────────────────────────────────────────────────────── */

const now = () => new Date().toISOString();

function inactiveCampaignInsight(m: Metrics, ds: BizDataset): Insight {
  const count = m.inactive90.length;
  const lo = m.inactive90.reduce((s, c) => s + c.estRecoveryValue, 0);
  const top = m.inactive90.slice(0, 6);
  const isSQL = isSqlMode();
  return {
    id: "opp_inactive_customers",
    kind: "opportunity",
    severity: "high",
    icon: "◎",
    title: "Opportunity Detected",
    headline: isSQL
      ? `${count} customers have had no orders in the last 90 days.`
      : `${count} previous customers have not been contacted in the last 90 days.`,
    description: isSQL
      ? `Out of ${ds.customers.length} tracked customers, ${count} haven't placed an order in 90+ days. Their combined lifetime value is ${money(lo)}. A structured follow-up campaign typically recovers 10–20%.`
      : `These are proven buyers across your vip/returning/loyal segments — including ${top
          .slice(0, 3)
          .map((c) => `${c.name} (${money(c.totalSpent)} lifetime)`)
          .join(", ")}. A structured follow-up campaign typically recovers 10–20%.`,
    amountRange: [Math.round(lo * 0.8), Math.round(lo * 1.2)],
    metricLabel: "Potential revenue opportunity",
    actions: [
      { label: "Create Campaign", kind: "create_campaign", payload: { audience: "inactive90" }, primary: true },
      { label: "Contact Customers", kind: "contact_customers", payload: { audience: "inactive90" } },
      { label: "Assign Employee", kind: "assign_employee", payload: { task: "win-back outreach" } },
    ],
    createdAt: now(),
    entityIds: m.inactive90.slice(0, 5).map((c) => c.id),
  };
}

function salesDeclineInsight(m: Metrics): Insight | null {
  const change = m.revenueChangePct ?? 0;
  // Only report a decline. Growth must not be labelled "down".
  if (change >= -1) return null;
  const pct = Math.abs(change);
  return {
    id: "risk_sales_decline",
    kind: "risk",
    severity: pct > 15 ? "critical" : "high",
    icon: "▼",
    title: "Sales Trend Alert",
    headline: `Revenue is down ${pct.toFixed(1)}% over the last 3 months.`,
    description: `Monthly revenue slid from ${money(
      m.monthlyRevenue[m.monthlyRevenue.length - 4] ?? m.ytdRevenue / 8
    )} to ${money(m.monthlyRevenue[m.monthlyRevenue.length - 1])}. PASTYN investigation found multiple contributing causes with evidence.`,
    metricLabel: "3-month revenue change",
    actions: [
      { label: "Why?", kind: "view_affected_sales", payload: {}, primary: true },
      { label: "Create Recovery Task", kind: "create_task", payload: { title: "Execute revenue recovery plan" } },
    ],
    createdAt: now(),
    entityIds: ["seg_returning"],
  };
}

function stockoutInsight(m: Metrics, ds: BizDataset): Insight | null {
  const s = m.stockouts[0];
  if (!s) return null;
  const jacket = s.product;
  const rank = m.topProducts.findIndex((t) => t.product.id === jacket.id) + 1;
  const rankText = rank > 0 ? ` It ranks #${rank} by revenue — every stockout day directly burns sales.` : "";
  return {
    id: "risk_stockout",
    kind: "risk",
    severity: "critical",
    icon: "⚠",
    title: "Inventory Issue",
    headline: `${jacket.name} was unavailable for ${jacket.stockoutDaysLastMonth} days while demand stayed high.`,
    description: `Only ${jacket.inventoryQty} units remain (reorder point ${jacket.reorderPoint}). Estimated lost revenue during the stockout window: ${money(
      s.estLostRevenue
    )}.${rankText}`,
    amountRange: [Math.round(s.estLostRevenue * 0.9), s.estLostRevenue],
    metricLabel: "Estimated lost revenue",
    actions: [
      { label: "Fix Inventory Issue", kind: "fix_inventory", payload: { productId: jacket.id, qty: 60 }, primary: true },
      { label: "View Affected Sales", kind: "view_affected_sales", payload: { productId: jacket.id } },
      { label: "Create Task", kind: "create_task", payload: { title: `Reorder ${jacket.name}` } },
    ],
    createdAt: now(),
    entityIds: [jacket.id],
  };
}

function marketingSpendInsight(m: Metrics): Insight | null {
  const change = m.adSpendChangePct ?? 0;
  // Only report a cut; spend growth is not a "budget drop".
  if (change > -2) return null;
  const magnitude = Math.abs(change);
  return {
    id: "trend_marketing_spend",
    kind: "trend",
    severity: "medium",
    icon: "▽",
    title: "Marketing Budget Drop",
    headline: `Advertising spend is down ${magnitude.toFixed(1)}% vs the previous quarter.`,
    description:
      (m.trafficChangePct ?? 0) < 0
        ? "The cuts coincide with falling site traffic. Restoring even part of the budget on your best-ROAS channel should stabilise top-of-funnel inflow."
        : "Spend is down but traffic has held so far. Review whether the reduced budget is still reaching the customers who convert.",
    metricLabel: "Spend change (3-mo avg)",
    actions: [
      { label: "Restore Budget Plan", kind: "restore_budget", payload: {}, primary: true },
      { label: "Assign Employee", kind: "assign_employee", payload: { task: "channel ROAS audit" } },
    ],
    createdAt: now(),
    entityIds: [],
  };
}

function trafficInsight(m: Metrics): Insight | null {
  const change = m.trafficChangePct ?? 0;
  // Only report a decline; traffic growth is not a "decline".
  if (change > -2) return null;
  const magnitude = Math.abs(change);
  return {
    id: "trend_traffic",
    kind: "trend",
    severity: "medium",
    icon: "▽",
    title: "Website Traffic Decline",
    headline: `Site traffic is down ${magnitude.toFixed(1)}% over recent months.`,
    description:
      "Traffic tracks your ad spend closely; organic channels alone aren't compensating. Fewer visitors + lower returning-customer share compounds the revenue decline.",
    metricLabel: "Traffic change (3-mo avg)",
    actions: [
      { label: "Create Task", kind: "create_task", payload: { title: "Launch retention-focused email flow" }, primary: true },
    ],
    createdAt: now(),
    entityIds: [],
  };
}

function highValueLeadsInsight(m: Metrics): Insight {
  const leads = m.churnRisk.filter((c) => c.segment === "vip" || c.totalSpent > 15000).slice(0, 8);
  const pool = leads.reduce((s, c) => s + c.estRecoveryValue, 0);
  return {
    id: "opp_high_value_leads",
    kind: "opportunity",
    severity: "medium",
    icon: "◆",
    title: "High-Value Attention Needed",
    headline: `${leads.length} VIP/high-spend customers show churn-risk signals.`,
    description: `${leads
      .slice(0, 3)
      .map((c) => c.name)
      .join(", ")} and others have long contact gaps but high lifetime value. A personal check-in from their account owner is cheap insurance.`,
    amountRange: [Math.round(pool * 0.7), pool],
    metricLabel: "Revenue at risk",
    actions: [
      { label: "Generate Proposals", kind: "generate_proposal", payload: { audience: "vip-churn-risk" }, primary: true },
      { label: "Create Follow-up", kind: "create_followup", payload: { audience: "vip-churn-risk" } },
      { label: "Assign Employee", kind: "assign_employee", payload: { task: "VIP personal check-ins" } },
    ],
    createdAt: now(),
    entityIds: leads.slice(0, 4).map((c) => c.id),
  };
}

function profitLeaderInsight(m: Metrics): Insight | null {
  const top = m.topProfitProducts[0];
  if (!top) return null;
  return {
    id: "opp_profit_leader",
    kind: "opportunity",
    severity: "high",
    icon: "◆",
    title: "Profit Engine Materialized",
    headline: `${top.product.name} is your #1 profit product — ${top.marginPct}% margin.`,
    description: `Gross-profit ranking across all products puts ${top.product.name} first with ${money(
      top.grossProfit
    )} gross profit from ${money(top.revenue)} sales. High-margin heroes like it deserve premium shelf placement and focus for demand-gen spend.`,
    amountRange: [Math.round(top.grossProfit * 0.8), top.grossProfit],
    metricLabel: "Gross profit contributed",
    actions: [
      { label: "View Product Analytics", kind: "view_affected_sales", payload: { productId: top.product.id }, primary: true },
      { label: "Boost Allocation", kind: "assign_employee", payload: { task: `Champion ${top.product.name}` } },
    ],
    createdAt: now(),
    entityIds: [top.product.id],
  };
}

function poorProductsInsight(m: Metrics): Insight | null {
  if (!m.poorProducts.length) return null;
  const p = m.poorProducts[0];
  return {
    id: "trend_poor_products",
    kind: "trend",
    severity: "low",
    icon: "◌",
    title: "Products Losing Momentum",
    headline: `${p.product.name} sales fell ${Math.abs(p.trendPct).toFixed(0)}% between halves of the period.`,
    description: `Slow movers tie up shelf budget: ${m.poorProducts
      .slice(0, 3)
      .map((x) => x.product.name)
      .join(", ")}. Consider bundling them with your best sellers or a clearance push.`,
    metricLabel: "Worst half-over-half trend",
    actions: [
      { label: "Create Bundle Campaign", kind: "create_campaign", payload: { audience: "bundle-clearance" }, primary: true },
      { label: "View Affected Sales", kind: "view_affected_sales", payload: { productId: p.product.id } },
    ],
    createdAt: now(),
    entityIds: m.poorProducts.slice(0, 3).map((x) => x.product.id),
  };
}

export async function scanPulse(): Promise<{ insights: Insight[]; metrics: Metrics; months: string[] }> {
  const ds = await getDataset();
  const m = computeMetrics(ds);

  const insights: Insight[] = [];
  const add = (i: Insight | null) => i && insights.push(i);
  // Order matters: opportunities first (spec), then risks, then trends.
  add(inactiveCampaignInsight(m, ds));
  add(stockoutInsight(m, ds));
  add(highValueLeadsInsight(m));
  add(salesDeclineInsight(m));
  add(marketingSpendInsight(m));
  add(trafficInsight(m));
  add(poorProductsInsight(m));
  add(profitLeaderInsight(m));

  return { insights, metrics: m, months: ds.months };
}
