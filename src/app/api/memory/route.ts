import { NextResponse } from "next/server";
import { computeMetrics, money } from "@/lib/business/metrics";
import { getDataset } from "@/lib/business/seed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/memory — the Business Memory profile: who the company is, in data. */
export async function GET() {
  try {
    const ds = await getDataset();
    const m = computeMetrics(ds);
    const channels = new Set([
      ...ds.marketingSpend.map((x) => x.channel),
      ...ds.customers.map((c) => c.preferredChannel),
    ]);
    return NextResponse.json({
      profile: ds.profile,
      months: ds.months,
      counts: {
        products: ds.products.length,
        customers: ds.customers.length,
        employees: ds.employees.length,
        orders: ds.orders.length,
        channels: channels.size,
      },
      employees: ds.employees,
      topProducts: m.topProducts.slice(0, 5).map((t) => ({
        name: t.product.name,
        price: money(t.product.price),
        revenue: money(t.revenue),
        inventory: `${t.product.inventoryQty}/${t.product.reorderPoint}`,
      })),
      topProfitProducts: m.topProfitProducts.slice(0, 8).map((t) => ({
        name: t.product.name,
        revenue: money(t.revenue),
        grossProfit: money(t.grossProfit),
        marginPct: t.marginPct,
        units: t.units,
      })),
      poorProducts: m.poorProducts.map((p) => ({ name: p.product.name, trendPct: p.trendPct })),
      segments: [...new Set(ds.customers.map((c) => c.segment))].map((s) => ({
        segment: s,
        count: ds.customers.filter((c) => c.segment === s).length,
      })),
      kpis: {
        ytdRevenue: money(m.ytdRevenue),
        avgOrderValue: money(m.avgOrderValue),
        revenueChangePct: m.revenueChangePct,
        returningShareByMonth: m.returningShareByMonth,
        trafficChangePct: m.trafficChangePct,
        adSpendChangePct: m.adSpendChangePct,
        inactive90Count: m.inactive90.length,
      },
      monthlyRevenue: m.monthlyRevenue,
      goals: ds.profile.goals,
    });
  } catch (err) {
    console.error("[memory] failed:", err);
    return NextResponse.json({ error: "Memory failed" }, { status: 500 });
  }
}
