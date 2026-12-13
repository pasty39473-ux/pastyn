import { enrichCustomers } from "./seed";
import type { BizDataset, CustomerValue, Metrics } from "./types";

/* ── Data Monitoring Engine ─────────────────────────────────────────────
 * Computes every KPI the Pulse detectors and Assistant rely on, straight
 * from the raw records (orders, customers, marketing, traffic) — nothing
 * is hard-coded, so numbers always agree across the UI.
 * ──────────────────────────────────────────────────────────────────────── */

const pct = (from: number, to: number) => ((to - from) / from) * 100;
const avg = (arr: number[]) => (arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : 0);

export function computeMetrics(ds: BizDataset): Metrics {
  const n = ds.months.length;
  const stats = enrichCustomers(ds);

  /* Recency must be measured against the snapshot's own "today", not the
   * wall clock: a committed dataset built in August would otherwise mark
   * every customer inactive once the app runs a few months later. */
  const snapshotMs = new Date(ds.today).getTime();
  const referenceMs = Number.isFinite(snapshotMs) ? snapshotMs : Date.now();
  const daysBetween = (iso: string) => {
    const t = new Date(iso).getTime();
    if (!Number.isFinite(t)) return 0;
    return Math.max(0, Math.floor((referenceMs - t) / 86400000));
  };

  /* Monthly revenue + orders */
  const monthlyRevenue = Array(n).fill(0) as number[];
  const monthlyOrders = Array(n).fill(0) as number[];
  for (const o of ds.orders) {
    monthlyRevenue[o.monthIndex] += o.revenue;
    monthlyOrders[o.monthIndex] += 1;
  }

  /* Revenue trend: last 3 months vs previous 3 */
  const last3 = avg(monthlyRevenue.slice(n - 3));
  const prev3 = avg(monthlyRevenue.slice(n - 6, n - 3));
  const revenueChangePct = prev3 > 0 ? pct(prev3, last3) : 0;

  /* Returning vs new revenue share per month (repeat buyers = 2+ orders) */
  const repeat = new Set(
    [...stats.entries()].filter(([, s]) => s.ordersCount >= 2).map(([id]) => id)
  );
  const returningShareByMonth = monthlyRevenue.map((rev, m) => {
    if (!rev) return 0;
    let ret = 0;
    for (const o of ds.orders)
      if (o.monthIndex === m && repeat.has(o.customerId)) ret += o.revenue;
    return Math.round((ret / rev) * 1000) / 10;
  });
  const shareLast = avg(returningShareByMonth.slice(n - 2));
  const sharePrev = avg(returningShareByMonth.slice(2, n - 2));
  /* Keep the sign: this is a change, not always a drop. */
  const returningShareDropPct = sharePrev > 0 ? pct(sharePrev, shareLast) : null;

  /* Traffic & ad spend trends */
  const trafficPrev = avg(ds.siteTraffic.slice(2, n - 2));
  const trafficLast = avg(ds.siteTraffic.slice(n - 3));
  const trafficChangePct = trafficPrev > 0 ? pct(trafficPrev, trafficLast) : 0;
  const spendByMonth = ds.months.map((_, m) =>
    ds.marketingSpend.filter((x) => x.monthIndex === m).reduce((s, x) => s + x.spend, 0)
  );
  const spendPrev = avg(spendByMonth.slice(2, n - 2));
  const spendLast = avg(spendByMonth.slice(n - 3));
  const adSpendChangePct = spendPrev > 0 ? pct(spendPrev, spendLast) : 0;

  /* Customer value enrichment */
  const toValue = (c: (typeof ds.customers)[number]): CustomerValue => {
    const s = stats.get(c.id) ?? { ordersCount: 0, totalSpent: 0 };
    const aov = s.ordersCount > 0 ? s.totalSpent / s.ordersCount : 1800;
    const dsc = daysBetween(c.lastContactedAt);
    return {
      ...c,
      ordersCount: s.ordersCount,
      totalSpent: s.totalSpent,
      avgOrderValue: Math.round(aov),
      daysSinceContact: dsc,
      estRecoveryValue: Math.round(aov * 1.6),
    };
  };

  const inactive90 = ds.customers
    .filter((c) => daysBetween(c.lastContactedAt) >= 90 && c.segment !== "new")
    .map(toValue)
    .sort((a, b) => b.totalSpent - a.totalSpent);

  const warm60 = ds.customers
    .filter((c) => {
      const d = daysBetween(c.lastContactedAt);
      return d >= 60 && d < 90 && c.segment !== "new";
    })
    .map(toValue);

  /* Product performance */
  const revenueByProduct = new Map<string, number>();
  const unitsByProductHalf = new Map<string, [number, number]>();
  for (const o of ds.orders) {
    revenueByProduct.set(o.productId, (revenueByProduct.get(o.productId) ?? 0) + o.revenue);
    const half = o.monthIndex < n / 2 ? 0 : 1;
    const cur = unitsByProductHalf.get(o.productId) ?? [0, 0];
    cur[half] += o.qty;
    unitsByProductHalf.set(o.productId, cur);
  }
  const topProducts = [...revenueByProduct.entries()]
    .map(([pid, revenue]) => ({
      product: ds.products.find((p) => p.id === pid)!,
      revenue,
    }))
    .filter((x) => x.product)
    .sort((a, b) => b.revenue - a.revenue);

  /* Gross profit per product: revenue × unit margin (price − unitCost)/price */
  const profitByProduct = new Map<string, number>();
  for (const o of ds.orders) {
    const p = ds.products.find((x) => x.id === o.productId);
    if (!p) continue;
    const margin = p.price > 0 ? (p.price - p.unitCost) / p.price : 0;
    profitByProduct.set(o.productId, (profitByProduct.get(o.productId) ?? 0) + o.revenue * margin);
  }
  const topProfitProducts = [...profitByProduct.entries()]
    .map(([pid, grossProfit]) => ({
      product: ds.products.find((p) => p.id === pid)!,
      revenue: revenueByProduct.get(pid) ?? 0,
      grossProfit,
      marginPct:
        (() => {
          const p = ds.products.find((x) => x.id === pid);
          return p && p.price > 0 ? Math.round(((p.price - p.unitCost) / p.price) * 1000) / 10 : 0;
        })(),
      units: (unitsByProductHalf.get(pid) ?? [0, 0])[0] + (unitsByProductHalf.get(pid) ?? [0, 0])[1],
    }))
    .filter((x) => x.product)
    .sort((a, b) => b.grossProfit - a.grossProfit);

  const poorProducts = topProducts
    .map(({ product }) => {
      const halves = unitsByProductHalf.get(product.id) ?? [0, 0];
      return {
        product,
        trendPct: halves[0] > 0 ? Math.round(pct(halves[0], halves[1])) : 0,
      };
    })
    .filter((x) => x.trendPct < -20)
    .sort((a, b) => a.trendPct - b.trendPct);

  /* Stockout loss estimate: monthly units it was selling before × price × days/30 */
  const halfMonths = Math.max(1, n / 2);
  const stockouts = ds.products
    .filter((p) => p.stockoutDaysLastMonth > 0)
    .map((product) => {
      const halves = unitsByProductHalf.get(product.id) ?? [0, 0];
      const monthlyUnits = Math.max(halves[0], halves[1]) / halfMonths || 8;
      return {
        product,
        estLostRevenue: Math.round(monthlyUnits * product.price * (product.stockoutDaysLastMonth / 30)),
      };
    });

  /* Churn risk: previously valuable customers drifting away */
  const churnRisk = [...inactive90, ...warm60]
    .filter((c) => c.totalSpent > 8000 || c.segment === "vip")
    .slice(0, 12);

  const ytdRevenue = monthlyRevenue.reduce((s, x) => s + x, 0);
  const avgOrderValue = Math.round(ytdRevenue / Math.max(1, ds.orders.length));

  return {
    monthlyRevenue,
    monthlyOrders,
    revenueChangePct: Math.round(revenueChangePct * 10) / 10,
    returningShareByMonth,
    returningShareDropPct:
      returningShareDropPct === null ? null : Math.round(returningShareDropPct * 10) / 10,
    trafficChangePct: Math.round(trafficChangePct * 10) / 10,
    adSpendChangePct: Math.round(adSpendChangePct * 10) / 10,
    inactive90,
    warm60,
    topProducts,
    topProfitProducts,
    poorProducts,
    stockouts,
    avgOrderValue,
    ytdRevenue,
    churnRisk,
  };
}

/* ── Shared formatting helpers ────────────────────────────────────────── */

export function money(amount: number): string {
  return `৳${Math.round(amount).toLocaleString("en-US")}`;
}

export function moneyRange(lo: number, hi: number): string {
  return `${money(lo)} – ${money(hi)}`;
}
