import { computeMetrics, money, moneyRange } from "./metrics";
import { getDataset } from "./seed";
import type { BizDataset, EvidenceLine, Metrics, PriorityItem, WhyPack } from "./types";

/* ── AI Investigation ───────────────────────────────────────────────────
 * Answers "Why?" for any insight: ranked possible causes with deltas,
 * supporting evidence lines, a confidence verdict, and a recommended
 * priority list where every item carries its own executable action.
 * ──────────────────────────────────────────────────────────────────────── */

export async function investigate(insightId: string): Promise<WhyPack | null> {
  const ds = await getDataset();
  const m = computeMetrics(ds);

  switch (insightId) {
    case "risk_sales_decline":
      return salesDeclineWhy(m);

    case "opp_inactive_customers":
      return {
        insightId,
        summary:
          "Contact cadence lapsed for a valuable slice of repeat buyers. Their spend didn't stop because they left — they were never followed up.",
        causes: [
          { text: "No outreach in 90+ days", delta: `${m.inactive90.length} customers`, direction: "info" },
          {
            text: `Concentrated in ${[...new Set(m.inactive90.map((c) => c.segment))].slice(0, 3).join(" / ") || "repeat-buyer"} segments`,
            delta: "high LTV",
            direction: "info",
          },
          { text: "Sales team capacity focused on new leads", delta: "process gap", direction: "flat" },
        ],
        confidence: "High",
        evidence: [
          { source: "CRM records", detail: `${m.inactive90.length} previous customers with zero contact in 90+ days` },
          {
            source: "Order history",
            detail: `Their combined lifetime value is ${money(
              m.inactive90.reduce((s, c) => s + c.totalSpent, 0)
            )}; average order ${money(m.avgOrderValue)}`,
          },
          {
            source: "Benchmark",
            detail: "Win-back campaigns on warm churn typically recover 10–20% within one quarter",
          },
        ],
        priorities: [
          {
            rank: 1,
            title: `Launch win-back campaign to all ${m.inactive90.length} cold customers`,
            impactLevel: "High",
            impactLabel: moneyRange(
              Math.round(m.inactive90.reduce((s, c) => s + c.estRecoveryValue, 0) * 0.8),
              Math.round(m.inactive90.reduce((s, c) => s + c.estRecoveryValue, 0) * 1.2)
            ) + " potential",
            action: { label: "Create Campaign", kind: "create_campaign", payload: { audience: "inactive90" }, primary: true },
            insightId,
          },
          {
            rank: 2,
            title: "Assign account owners for personal outreach",
            impactLevel: "Medium",
            impactLabel: "doubles response rate",
            action: { label: "Assign Employee", kind: "assign_employee", payload: { task: "personal win-back calls" } },
            insightId,
          },
        ],
      };

    case "risk_stockout": {
      const s = m.stockouts[0];
      if (!s) return null;
      return {
        insightId,
        summary: `${s.product.name} sold through its stock and sat unavailable ${s.product.stockoutDaysLastMonth} days. Demand signals (searches, cart adds, asks) stayed high throughout.`,
        causes: [
          { text: "Inventory fell below reorder point", delta: `${s.product.inventoryQty}/${s.product.reorderPoint}`, direction: "down" },
          { text: "No auto-reorder trigger configured", delta: "process gap", direction: "flat" },
          { text: "Lead time (~10 days) exceeded remaining stock", delta: "planning gap", direction: "info" },
        ],
        confidence: "High",
        evidence: [
          { source: "Inventory log", detail: `${s.product.stockoutDaysLastMonth} days at zero availability last month; ${s.product.inventoryQty} units on hand now` },
          { source: "Demand data", detail: `Pre-stockout velocity ≈ ${Math.round((m.topProducts.find((t) => t.product.id === s.product.id)?.revenue ?? 0) / s.product.price)} units/month` },
          { source: "Revenue impact", detail: `≈ ${money(s.estLostRevenue)} unrealised during the window` },
        ],
        priorities: [
          {
            rank: 1,
            title: `Restock ${s.product.name} (60 units suggested)`,
            impactLevel: "High",
            impactLabel: `${money(s.estLostRevenue)} recoverable`,
            action: { label: "Fix Inventory Issue", kind: "fix_inventory", payload: { productId: s.product.id, qty: 60 }, primary: true },
            insightId,
          },
          {
            rank: 2,
            title: "Set low-stock alert at reorder point",
            impactLevel: "Medium",
            impactLabel: "prevents recurrence",
            action: { label: "Create Task", kind: "create_task", payload: { title: "Configure low-stock alerting" } },
            insightId,
          },
        ],
      };
    }

    case "trend_marketing_spend": {
      const channel = topSpendChannel(ds);
      const owner = marketingOwner(ds);
      const trafficChange = m.trafficChangePct ?? 0;
      const revenueChange = m.revenueChangePct ?? 0;
      return {
        insightId,
        summary:
          trafficChange < 0
            ? "Budget was reduced across paid channels and site traffic fell with it. Restoring even part of the spend on the best-ROAS channel should stabilise top-of-funnel inflow."
            : "Budget was reduced across paid channels. Traffic is holding for now, so the cut has not yet cost you visitors — but the buffer is thin.",
        causes: [
          { text: "Paid budget reduced", delta: `${m.adSpendChangePct?.toFixed(1)}%`, direction: "down" },
          {
            text: trafficChange < 0 ? "Site traffic followed spend down" : "Traffic held despite the cut",
            delta: `${trafficChange.toFixed(1)}%`,
            direction: trafficChange < 0 ? "down" : "up",
          },
          {
            text: revenueChange < 0 ? "Revenue softened in the same window" : "Revenue still growing, so demand is intact",
            delta: `${revenueChange.toFixed(1)}%`,
            direction: revenueChange < 0 ? "down" : "up",
          },
        ],
        confidence: "High",
        evidence: [
          { source: "Ad platform exports", detail: `Monthly spend trend: ${ds.months.map((mm, i) => `${mm}: ৳${Math.round(ds.marketingSpend.filter((x) => x.monthIndex === i).reduce((s, x) => s + x.spend, 0) / 1000)}k`).join(" · ")}` },
          { source: "Analytics", detail: `Traffic moved from ~${Math.round(avgOf(ds.siteTraffic.slice(2, 6)) / 1000)}k/mo to ~${Math.round(avgOf(ds.siteTraffic.slice(-3)) / 1000)}k/mo` },
        ],
        priorities: [
          {
            rank: 1,
            title: `Restore ~15% of budget on best-ROAS channel (${channel})`,
            impactLevel: "High",
            impactLabel: "stabilises inflow",
            action: { label: "Restore Budget Plan", kind: "restore_budget", payload: {}, primary: true },
            insightId,
          },
          {
            rank: 2,
            title: "ROAS audit per channel before reallocating",
            impactLevel: "Medium",
            impactLabel: "better allocation",
            action: { label: "Assign Employee", kind: "assign_employee", payload: { task: "channel ROAS audit", assignee: owner } },
            insightId,
          },
        ],
      };
    }

    case "trend_traffic":
      return {
        insightId,
        summary: "Traffic decline mirrors the ad-spend cut almost 1:1 with a short lag; organic/email are flat.",
        causes: [
          { text: "Paid traffic contracted with spend", delta: "primary driver", direction: "down" },
          { text: "SEO/email flat", delta: "not compensating", direction: "flat" },
        ],
        confidence: "High",
        evidence: [
          { source: "Analytics", detail: `Traffic change ${m.trafficChangePct?.toFixed(1)}% vs ad spend change ${m.adSpendChangePct?.toFixed(1)}%` },
        ],
        priorities: [
          {
            rank: 1,
            title: "Retention email flow to offset paid dip",
            impactLevel: "Medium",
            impactLabel: "uses owned audience",
            action: { label: "Create Task", kind: "create_task", payload: { title: "Build retention email flow" }, primary: true },
            insightId,
          },
        ],
      };

    case "opp_high_value_leads":
      return {
        insightId,
        summary: "High-LTV customers show classic pre-churn signals: contact gaps while their category demand remains.",
        causes: [
          { text: "Long contact gaps on VIP accounts", delta: "risk signal", direction: "up" },
          { text: "No renewal/refresh proposal sent recently", delta: "missed touchpoint", direction: "flat" },
        ],
        confidence: "Medium",
        evidence: [
          { source: "CRM", detail: `${m.churnRisk.length} accounts flagged by value × recency scoring` },
        ],
        priorities: [
          {
            rank: 1,
            title: "Personal proposals to top VIP accounts",
            impactLevel: "High",
            impactLabel: money(m.churnRisk.reduce((s, c) => s + c.estRecoveryValue, 0)) + " protected",
            action: { label: "Generate Proposals", kind: "generate_proposal", payload: { audience: "vip-churn-risk" }, primary: true },
            insightId,
          },
        ],
      };

    case "trend_poor_products":
      return {
        insightId,
        summary: "Slow movers lost momentum between period halves while hero products carried revenue.",
        causes: [{ text: "Weak product-market pull", delta: "demand-side", direction: "down" }],
        confidence: "Medium",
        evidence: [{ source: "Order history", detail: m.poorProducts.map((p) => `${p.product.name}: ${p.trendPct}%`).join(" · ") }],
        priorities: [
          {
            rank: 1,
            title: "Bundle slow movers with hero products",
            impactLevel: "Medium",
            impactLabel: "clears stock",
            action: { label: "Create Bundle Campaign", kind: "create_campaign", payload: { audience: "bundle-clearance" }, primary: true },
            insightId,
          },
        ],
      };

    case "opp_profit_leader": {
      const top = m.topProfitProducts[0];
      if (!top) return null;
      return {
        insightId,
        summary: `${top.product.name} is the strongest profit engine in the catalogue — high margin on genuine sales volume, not just a high sticker price.`,
        causes: [
          { text: "Healthy unit margin", delta: `${top.marginPct}%`, direction: "info" },
          { text: "Consistent order volume", delta: `${top.units} units`, direction: "up" },
          { text: "Contributes disproportionate gross profit", delta: money(top.grossProfit), direction: "up" },
        ],
        confidence: "High",
        evidence: [
          { source: "Order history", detail: `${top.product.name}: ${money(top.revenue)} revenue at ${top.marginPct}% margin → ${money(top.grossProfit)} gross profit` },
          { source: "Catalogue", detail: `Price ${money(top.product.price)} · unit cost ${money(top.product.unitCost)} · category ${top.product.category}` },
        ],
        priorities: [
          {
            rank: 1,
            title: `Protect and promote ${top.product.name}`,
            impactLevel: "High",
            impactLabel: `${money(top.grossProfit)} gross profit engine`,
            action: { label: "View Product Analytics", kind: "view_affected_sales", payload: { productId: top.product.id }, primary: true },
            insightId,
          },
          {
            rank: 2,
            title: "Feature it as the hero SKU in the next campaign",
            impactLevel: "Medium",
            impactLabel: "lifts blended margin",
            action: { label: "Create Campaign", kind: "create_campaign", payload: { audience: "top-margin-products" } },
            insightId,
          },
        ],
      };
    }

    default:
      return null;
  }
}

function avgOf(arr: number[]): number {
  return arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : 0;
}

/** Channel with the largest marketing spend (falls back sensibly). */
function topSpendChannel(ds: BizDataset): string {
  const spend = new Map<string, number>();
  for (const x of ds.marketingSpend) spend.set(x.channel, (spend.get(x.channel) ?? 0) + x.spend);
  return [...spend.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "your best channel";
}

/** Real employee to own a marketing task, derived from the dataset. */
function marketingOwner(ds: BizDataset): string {
  return (
    ds.employees.find((e) => /market/i.test(e.role))?.name ??
    ds.employees.find((e) => /sales/i.test(e.role))?.name ??
    ds.employees[0]?.name ??
    "Marketing lead"
  );
}

/** The flagship multi-cause investigation for the sales-decline alert. */
function salesDeclineWhy(m: Metrics): WhyPack {
  const stock = m.stockouts[0];
  const recovery = m.inactive90.reduce((s, c) => s + c.estRecoveryValue, 0);
  const shareDelta = m.returningShareDropPct ?? 0;
  const trafficChange = m.trafficChangePct ?? 0;
  const adChange = m.adSpendChangePct ?? 0;
  const causes = [
    {
      text: trafficChange < 0 ? "Website traffic declined" : "Website traffic held up",
      delta: `${trafficChange.toFixed(0)}%`,
      direction: trafficChange < 0 ? ("down" as const) : ("up" as const),
    },
    {
      text: `Returning-customer revenue share ${shareDelta <= 0 ? "dropped" : "edged up"}`,
      delta: `${Math.abs(shareDelta).toFixed(1)}%`,
      direction: shareDelta <= 0 ? ("down" as const) : ("up" as const),
    },
    ...(stock
      ? [{ text: `${stock.product.name} was unavailable`, delta: `${stock.product.stockoutDaysLastMonth} days`, direction: "down" as const }]
      : []),
    {
      text: adChange < 0 ? "Advertising spending cut" : "Advertising spending raised",
      delta: `${adChange.toFixed(0)}%`,
      direction: adChange < 0 ? ("down" as const) : ("up" as const),
    },
  ];

  const priorities: PriorityItem[] = [];
  let rank = 1;
  if (stock)
    priorities.push({
      rank: rank++,
      title: `Restore ${stock.product.name} inventory`,
      impactLevel: "High",
      impactLabel: `${money(stock.estLostRevenue)} expected impact`,
      action: { label: "Fix Inventory Issue", kind: "fix_inventory", payload: { productId: stock.product.id, qty: 60 }, primary: true },
      insightId: "risk_sales_decline",
    });
  priorities.push(
    {
      rank: rank++,
      title: "Contact inactive customers",
      impactLevel: "High",
      impactLabel: `${money(Math.round(recovery * 0.6))} potential recovery`,
      action: { label: "Create Campaign", kind: "create_campaign", payload: { audience: "inactive90" }, primary: true },
      insightId: "risk_sales_decline",
    },
    {
      rank: rank++,
      title: "Restore marketing budget on best-ROAS channel",
      impactLevel: "Medium",
      impactLabel: "stabilises traffic",
      action: { label: "Restore Budget Plan", kind: "restore_budget", payload: {} },
      insightId: "risk_sales_decline",
    }
  );

  return {
    insightId: "risk_sales_decline",
    summary:
      "The decline is not one problem — it is three measurable leaks compounding: fewer visitors (spend cuts), weaker repeat revenue (lapsed contacts), and a hero-product stockout removing supply exactly when buyers wanted it.",
    causes,
    confidence: "High",
    evidence: [
      { source: "Analytics · site traffic", detail: `${trafficChange.toFixed(1)}% vs prior quarter` },
      { source: "Orders · returning share", detail: `Repeat-buyer share of revenue ${shareDelta <= 0 ? "slid" : "rose"} ${Math.abs(shareDelta).toFixed(1)}% across the window` },
      ...(stock
        ? [{ source: "Inventory log", detail: `${stock.product.name}: ${stock.product.stockoutDaysLastMonth}-day stockout, est. loss ${money(stock.estLostRevenue)}` }]
        : []),
      { source: "Ad platforms", detail: `Total spend ${adChange.toFixed(1)}% ${adChange < 0 ? "lower" : "higher"} than previous 3-month average` },
      { source: "CRM", detail: `${m.inactive90.length} proven buyers untouched for 90+ days (${money(recovery)} recovery pool)` },
    ],
    priorities,
    graphPath: stock
      ? [
          { from: `Sales ${(m.revenueChangePct ?? 0).toFixed(0)}%`, via: "product", to: stock.product.name },
          { from: stock.product.name, via: "affected_by", to: "Low Inventory" },
          { from: stock.product.name, via: "bought_by", to: "High-demand segment" },
        ]
      : undefined,
  };
}
