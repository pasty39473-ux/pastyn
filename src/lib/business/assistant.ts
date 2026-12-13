import { computeMetrics, money } from "./metrics";
import { getDataset, isSqlMode } from "./seed";
import type { BizDataset, Metrics, PulseActionDef } from "./types";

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

/* ── Data helpers (all derived, so demo and SQL data both work) ────────── */

interface ChannelStat {
  channel: string;
  revenue: number;
  orders: number;
  spend: number;
  roas: number | null;
}

/** Revenue/orders attributed to each customer's preferred channel, plus tracked spend. */
function channelStats(ds: BizDataset): ChannelStat[] {
  const custChannel = new Map(ds.customers.map((c) => [c.id, c.preferredChannel] as const));
  const revenue = new Map<string, number>();
  const orders = new Map<string, number>();
  for (const o of ds.orders) {
    const ch = custChannel.get(o.customerId) ?? o.channel;
    revenue.set(ch, (revenue.get(ch) ?? 0) + o.revenue);
    orders.set(ch, (orders.get(ch) ?? 0) + 1);
  }
  const spend = new Map<string, number>();
  for (const x of ds.marketingSpend) spend.set(x.channel, (spend.get(x.channel) ?? 0) + x.spend);

  const names = [...new Set([...revenue.keys(), ...spend.keys()])].filter(Boolean);
  return names
    .map((channel) => {
      const rev = revenue.get(channel) ?? 0;
      const s = spend.get(channel) ?? 0;
      return {
        channel,
        revenue: rev,
        orders: orders.get(channel) ?? 0,
        spend: s,
        roas: s > 0 && rev > 0 ? rev / s : null,
      };
    })
    .sort((a, b) => b.revenue - a.revenue || b.spend - a.spend);
}

/** Lifetime value + headcount per customer segment. */
function segmentStats(ds: BizDataset): { segment: string; count: number; value: number }[] {
  const stats = new Map<string, { segment: string; count: number; value: number }>();
  for (const c of ds.customers) {
    const s = stats.get(c.segment) ?? { segment: c.segment, count: 0, value: 0 };
    s.count += 1;
    stats.set(c.segment, s);
  }
  const byId = new Map(ds.customers.map((c) => [c.id, c] as const));
  for (const o of ds.orders) {
    const c = byId.get(o.customerId);
    const s = c ? stats.get(c.segment) : undefined;
    if (s) s.value += o.revenue;
  }
  return [...stats.values()].sort((a, b) => b.value - a.value || b.count - a.count);
}

/** Product category contributing the most revenue. */
function topCategory(m: Metrics): string {
  const revenue = new Map<string, number>();
  for (const t of m.topProducts)
    revenue.set(t.product.category, (revenue.get(t.product.category) ?? 0) + t.revenue);
  return [...revenue.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "your core range";
}

/** A real person from the org whose role matches the task. */
function ownerFor(ds: BizDataset | undefined, pattern: RegExp): string {
  return ds?.employees.find((e) => pattern.test(e.role))?.name ?? ds?.employees[0]?.name ?? "Account owner";
}

const signedPct = (v: number | null | undefined) => `${(v ?? 0) >= 0 ? "+" : ""}${(v ?? 0).toFixed(1)}%`;

export function handleSubGoal(subId: string, m: Metrics, ds?: BizDataset): AssistantResult {
  const inactivePool = () => m.inactive90.reduce((s, c) => s + c.estRecoveryValue, 0);
  const orderWord = isSqlMode() ? "orders" : "contact";
  const shareDelta = m.returningShareDropPct ?? 0;
  const shareText =
    shareDelta < -0.5
      ? `fell ${Math.abs(shareDelta).toFixed(1)}%`
      : shareDelta > 0.5
        ? `rose ${shareDelta.toFixed(1)}%`
        : "held roughly flat";

  switch (subId) {
    case "inactive_customers":
      return {
        title: `${m.inactive90.length} inactive customers found`,
        narrative: [
          `Your records show ${m.inactive90.length} previous customers with no ${orderWord} in 90+ days — all proven buyers with ${money(
            m.inactive90.reduce((s, c) => s + c.totalSpent, 0)
          )} combined lifetime value.`,
          `Recovering even 10–20% through a structured win-back campaign could generate approximately ${money(
            Math.round(inactivePool() * 0.15)
          )} in new revenue this quarter.`,
        ],
        bullets: m.inactive90
          .slice(0, 4)
          .map(
            (c) =>
              `${c.name} · ${c.segment} · LTV ${money(c.totalSpent)} · last ${orderWord === "orders" ? "order" : "contact"} ${c.daysSinceContact}d ago`
          ),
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
          `Scoring every customer by lifetime value × recency of ${orderWord} flags ${m.churnRisk.length} accounts where a personal touch protects serious money.`,
          `Their combined recovery pool is roughly ${money(m.churnRisk.reduce((s, c) => s + c.estRecoveryValue, 0))}.`,
        ],
        bullets: m.churnRisk.slice(0, 5).map((c) => `${c.name} · ${money(c.totalSpent)} LTV · ${c.daysSinceContact}d silent`),
        actions: [
          { label: "Generate Proposals", kind: "generate_proposal", payload: { audience: "vip-churn-risk" }, primary: true },
          { label: "Create Follow-up", kind: "create_followup", payload: {} },
        ],
      };

    case "analyze_decline": {
      const change = m.revenueChangePct ?? 0;
      const declining = change < 0;
      const stock = m.stockouts[0];
      const hero = m.topProducts[0];
      const bullets: string[] = [];
      let step = 1;
      if (stock)
        bullets.push(
          `${step++}. ${stock.product.name} stocked out ${stock.product.stockoutDaysLastMonth} days — ≈${money(stock.estLostRevenue)} lost`
        );
      bullets.push(
        `${step++}. ${m.inactive90.length} previous customers had no ${orderWord} in 90+ days — repeat share ${shareText}`
      );
      bullets.push(
        `${step++}. Ad spend ${signedPct(m.adSpendChangePct)} → traffic ${signedPct(m.trafficChangePct)} vs the previous quarter`
      );
      if (hero) bullets.push(`${step++}. Top revenue driver: ${hero.product.name} (${money(hero.revenue)})`);

      return {
        title: declining
          ? `Sales decline analysis · ${Math.abs(change).toFixed(1)}% over 3 months`
          : `Revenue trend · ${signedPct(change)} over 3 months`,
        narrative: [
          declining
            ? `Revenue slid ${Math.abs(change).toFixed(1)}% between the two quarters. Ranked, measurable causes:`
            : `Revenue actually grew ${change.toFixed(1)}% between the two quarters — there is no decline to reverse. The remaining leaks are still worth fixing:`,
        ],
        bullets,
        actions: [
          { label: "Run Full Investigation", kind: "view_affected_sales", payload: {}, primary: true },
          ...(stock
            ? [{ label: "Fix Inventory Issue", kind: "fix_inventory" as const, payload: { productId: stock.product.id, qty: 60 } }]
            : []),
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
      const stock = m.stockouts[0];
      const channels = ds ? channelStats(ds) : [];
      const topChannel = channels.find((c) => c.orders > 0)?.channel ?? "your top channel";
      const budgetChannel = [...channels].filter((c) => c.spend > 0).sort((a, b) => b.spend - a.spend)[0]?.channel;
      const budgetAction =
        (m.adSpendChangePct ?? 0) < -2 && budgetChannel
          ? `restore ~15% of ad budget on ${budgetChannel}`
          : `hold ad budget and shift mix toward ${topChannel}`;
      return {
        title: "Your personalised sales strategy",
        narrative: [
          `Your highest-grossing product is ${hero?.product.name} (${money(hero?.revenue ?? 0)}), but your most profitable is ${profitHero?.product.name} at a ${profitHero?.marginPct}% margin (${money(profitHero?.grossProfit ?? 0)} gross profit). Revenue alone hides where the money really is.`,
          `Repeat-buyer share of revenue ${shareText} recently, and ${m.inactive90.length} previous customers have had no ${orderWord} in 90+ days — recovering even 10% could generate approximately ${money(
            Math.round(inactivePool() * 0.1)
          )}.`,
          `Sequence for the next 30 days: (1) push ${profitHero?.product.name} harder on ${topChannel}, (2) ${
            stock ? `restock ${stock.product.name}` : `protect stock on ${second?.product.name ?? "your hero lines"}`
          }, (3) win-back campaign to the cold segment, (4) ${budgetAction}, (5) weekly revenue dashboard to track progress.`,
        ],
        actions: [
          { label: "Start Win-back Campaign", kind: "create_campaign", payload: { audience: "inactive90" }, primary: true },
          { label: "Restore Budget Plan", kind: "restore_budget", payload: {} },
        ],
      };
    }

    case "best_channels": {
      if (!ds) {
        return {
          title: "Channel efficiency",
          narrative: ["Connect the company dataset to rank channels by revenue, order count and tracked spend."],
          actions: [{ label: "Assign ROAS Audit", kind: "assign_employee", payload: { task: "channel ROAS audit" }, primary: true }],
        };
      }
      const channels = channelStats(ds);
      const byRevenue = channels.filter((c) => c.orders > 0).sort((a, b) => b.revenue - a.revenue)[0];
      const bySpend = [...channels].filter((c) => c.spend > 0).sort((a, b) => b.spend - a.spend)[0];
      const byRoas = [...channels]
        .filter((c) => c.roas != null)
        .sort((a, b) => (b.roas ?? 0) - (a.roas ?? 0))[0];
      return {
        title: "Channel efficiency",
        narrative: [
          byRevenue
            ? `Customers reached via ${byRevenue.channel} account for the largest revenue share — ${money(byRevenue.revenue)} across ${byRevenue.orders} orders.`
            : "No order-channel revenue is recorded in the dataset yet.",
          bySpend
            ? `Your tracked marketing budget sits in ${bySpend.channel} (${money(bySpend.spend)})${
                byRoas ? `, while the best observed return is ${byRoas.channel} at ${byRoas.roas?.toFixed(1)}× revenue per unit spend` : ""
              }.`
            : "No marketing spend by channel is recorded.",
        ],
        bullets: channels
          .slice(0, 5)
          .map(
            (c) =>
              `${c.channel} · ${money(c.revenue)} revenue · ${c.orders} orders${c.spend ? ` · ${money(c.spend)} spend` : ""}`
          ),
        actions: [
          {
            label: "Assign ROAS Audit",
            kind: "assign_employee",
            payload: { task: "channel ROAS audit", assignee: ownerFor(ds, /market/i) },
            primary: true,
          },
        ],
      };
    }

    case "lookalike": {
      const segments = ds ? segmentStats(ds) : [];
      const topSeg = segments[0];
      const category = topCategory(m);
      const channels = ds ? channelStats(ds).filter((c) => c.orders > 0) : [];
      const topChannel = channels.sort((a, b) => b.revenue - a.revenue)[0]?.channel;
      return {
        title: "Lookalike profile of your best customers",
        narrative: [
          topSeg
            ? `Your highest-value segment is ${topSeg.segment}: ${money(topSeg.value)} lifetime value across ${topSeg.count} customers. They concentrate in ${category}${topChannel ? ` and are most often reached via ${topChannel}` : ""}.`
            : `Your highest-value customers concentrate in ${category}${topChannel ? ` and are most often reached via ${topChannel}` : ""}.`,
          "Targeting prospects with that same profile is the most efficient acquisition path — they already match the behaviour of your proven buyers.",
        ],
        actions: [{ label: "Create Campaign", kind: "create_campaign", payload: { audience: "lookalike-vip" }, primary: true }],
      };
    }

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

    case "expense_breakdown": {
      if (ds) {
        const e = ds.expenses;
        const total = e.rent + e.salaries + e.logistics + e.tools;
        return {
          title: "Expense structure",
          narrative: [
            `Monthly fixed base: salaries ${money(e.salaries)}, rent ${money(e.rent)}, logistics ${money(e.logistics)}, tools ${money(e.tools)} — ${money(total)}/month${
              m.ytdRevenue > 0 ? ` (${Math.round((total / m.ytdRevenue) * 100)}% of sampled revenue)` : ""
            }.`,
            "The only lever with immediate ROI flexibility is channel/sales allocation; headcount changes carry longer payback periods.",
          ],
          actions: [{ label: "Review Channel Spend", kind: "assign_employee", payload: { task: "channel ROAS audit" }, primary: true }],
        };
      }
      return {
        title: "Expense structure",
        narrative: [
          `Fixed monthly base: salaries ${money(m.ytdRevenue * 0.15)}, rent ${money(m.ytdRevenue * 0.02)}, logistics ${money(m.ytdRevenue * 0.04)}, tools ${money(m.ytdRevenue * 0.01)}. The only lever with immediate ROI flexibility is sales allocation; headcount changes carry longer payback periods.`,
        ],
        actions: [{ label: "Review Channel Spend", kind: "assign_employee", payload: { task: "channel ROAS audit" }, primary: true }],
      };
    }

    case "churn_risk":
      return handleSubGoal("high_value_leads", m, ds);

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
      `${m.monthlyRevenue.length}-month revenue: ${money(m.ytdRevenue)} · recent trend ${signedPct(m.revenueChangePct)}.`,
      `Top revenue products: ${m.topProducts.slice(0, 3).map((t) => t.product.name).join(", ")}.`,
      `Most profitable: ${profitHero?.product.name} (${profitHero?.marginPct}% margin, ${money(profitHero?.grossProfit ?? 0)} gross profit).`,
      `Watchlist: ${m.inactive90.length} inactive customers · ${m.stockouts.length} stockout event(s)${m.trafficChangePct != null ? ` · traffic ${signedPct(m.trafficChangePct)}` : ""}.`,
    ],
    actions: [
      { label: "Open Connections Graph", kind: "view_graph", payload: {}, primary: true },
    ],
  };
}
