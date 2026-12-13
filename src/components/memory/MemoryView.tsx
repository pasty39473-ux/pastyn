"use client";

import { useEffect, useState } from "react";

interface MemoryData {
  profile: { name: string; industry: string; location: string; foundedYear: number };
  counts: Record<string, number>;
  employees: { id: string; name: string; role: string }[];
  topProducts: { name: string; price: string; revenue: string; inventory: string }[];
  poorProducts: { name: string; trendPct: number }[];
  segments: { segment: string; count: number }[];
  kpis: {
    ytdRevenue: string;
    avgOrderValue: string;
    revenueChangePct: number | null;
    returningShareByMonth: number[];
    trafficChangePct: number | null;
    adSpendChangePct: number | null;
    inactive90Count: number;
  };
  monthlyRevenue: number[];
  months: string[];
  goals: string[];
}

export default function MemoryView() {
  const [data, setData] = useState<MemoryData | null>(null);

  useEffect(() => {
    fetch("/api/memory")
      .then((r) => r.json())
      .then(setData)
      .catch(() => {});
  }, []);

  if (!data)
    return (
      <div className="mono text-[13px] text-[var(--muted)] animate-pulse text-center py-16">
        Loading company data…
      </div>
    );

  const maxRev = Math.max(...data.monthlyRevenue, 1);
  const trendTone = (v: number | null | undefined) => ((v ?? 0) >= 0 ? "good" : "bad");
  const signedPct = (v: number | null | undefined) => `${(v ?? 0) >= 0 ? "+" : ""}${(v ?? 0).toFixed(1)}%`;
  const revenueFalling = (data.kpis.revenueChangePct ?? 0) < 0;
  const kpiCards = [
    { label: "Revenue YTD", value: data.kpis.ytdRevenue, tone: "neutral" },
    { label: "Avg order", value: data.kpis.avgOrderValue, tone: "neutral" },
    { label: "Revenue trend (3 mo)", value: signedPct(data.kpis.revenueChangePct), tone: trendTone(data.kpis.revenueChangePct) },
    { label: "Customers gone 90+ days", value: String(data.kpis.inactive90Count), tone: "warn" },
    { label: "Traffic trend", value: signedPct(data.kpis.trafficChangePct), tone: trendTone(data.kpis.trafficChangePct) },
    { label: "Ad spend trend", value: signedPct(data.kpis.adSpendChangePct), tone: trendTone(data.kpis.adSpendChangePct) },
  ];

  return (
    <div className="max-w-[1000px] mx-auto w-full py-5 flex flex-col gap-4">
      <section className="panel p-5">
        <div className="flex items-start justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-xl font-bold">{data.profile.name}</h1>
            <p className="text-[12.5px] text-[var(--muted)] mt-1">
              {data.profile.industry} · {data.profile.location} · est. {data.profile.foundedYear}
            </p>
            <p className="text-[12px] text-[var(--muted)] mt-2">
              These are the records PASTYN actually reads — every answer, insight and plan is computed from this data.
            </p>
            <div className="flex gap-1.5 mt-2 flex-wrap">
              {data.goals.map((g) => (
                <span key={g} className="chip normal-case tracking-normal">
                  goal · {g}
                </span>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-[12px] mono">
            {Object.entries(data.counts).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4">
                <span className="text-[var(--muted)]">{k}</span>
                <span>{v}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="grid sm:grid-cols-3 md:grid-cols-6 gap-3">
        {kpiCards.map((k) => (
          <div key={k.label} className="panel px-3 py-2.5">
            <div className="text-[9.5px] uppercase tracking-widest text-[var(--muted)]">{k.label}</div>
            <div
              className="mono text-[15px] font-semibold"
              style={{ color: k.tone === "bad" ? "var(--bad)" : k.tone === "warn" ? "var(--warn)" : k.tone === "good" ? "var(--good)" : "var(--text)" }}
            >
              {k.value}
            </div>
          </div>
        ))}
      </div>

      <section className="panel p-5">
        <div className="text-[11px] uppercase tracking-[0.14em] text-[var(--muted)] mb-3">Revenue by month</div>
        <div className="flex items-end gap-2 h-[130px]">
          {data.monthlyRevenue.map((rev, i) => {
            const declining = revenueFalling && i >= data.monthlyRevenue.length - 3;
            return (
              <div key={i} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                <span className="mono text-[9.5px] text-[var(--muted)]">{Math.round(rev / 1000)}k</span>
                <div
                  className="w-full rounded-t-md transition-all"
                  style={{
                    height: `${(rev / maxRev) * 88}%`,
                    background: declining
                      ? "linear-gradient(180deg,#fb7185,#9f1239)"
                      : "linear-gradient(180deg,#22d3ee,#0e7490)",
                  }}
                />
                <span className="mono text-[9px] text-[#4a5a70]">{data.months[i].slice(5)}</span>
              </div>
            );
          })}
        </div>
        <div className="text-[11px] text-[var(--muted)] mt-2">
          Share of revenue from repeat customers by month:{" "}
          <span className="mono">{data.kpis.returningShareByMonth.map((s) => `${s}%`).join(" → ")}</span>
        </div>
      </section>

      <div className="grid md:grid-cols-2 gap-4">
        <section className="panel p-4">
          <div className="text-[11px] uppercase tracking-[0.14em] text-emerald-400/90 mb-3">Best-selling products</div>
          <table className="w-full text-[12.5px]">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-[var(--muted)]">
                <th className="pb-2">Product</th>
                <th className="pb-2">Price</th>
                <th className="pb-2">Revenue</th>
                <th className="pb-2">Stock</th>
              </tr>
            </thead>
            <tbody>
              {data.topProducts.map((p) => (
                <tr key={p.name} className="border-t border-dashed border-[var(--line)]">
                  <td className="py-1.5 pr-2">{p.name}</td>
                  <td className="mono py-1.5">{p.price}</td>
                  <td className="mono py-1.5 text-emerald-300">{p.revenue}</td>
                  <td className="mono py-1.5 text-[var(--muted)]">{p.inventory}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="panel p-4">
          <div className="text-[11px] uppercase tracking-[0.14em] text-[var(--muted)] mb-3">Customers & team</div>
          <div className="flex flex-wrap gap-2 mb-4">
            {data.segments.map((s) => (
              <span key={s.segment} className="chip normal-case tracking-normal">
                {s.segment}: {s.count}
              </span>
            ))}
          </div>
          <div className="flex flex-col gap-1.5">
            {data.employees.map((e) => (
              <div key={e.id} className="text-[12.5px] flex justify-between gap-3 border-b border-dashed border-[var(--line)] pb-1 last:border-0">
                <span>{e.name}</span>
                <span className="text-[var(--muted)] text-[11.5px]">{e.role}</span>
              </div>
            ))}
          </div>
          {data.poorProducts.length > 0 && (
            <>
              <div className="text-[11px] uppercase tracking-widest mt-4 mb-2" style={{ color: "var(--warn)" }}>
                Products slowing down
              </div>
              {data.poorProducts.map((p) => (
                <div key={p.name} className="text-[12.5px]" style={{ color: "var(--bad)" }}>
                  ▼ {p.name} ({p.trendPct}% vs. the previous period)
                </div>
              ))}
            </>
          )}
        </section>
      </div>

      <p className="text-[11px] text-[#4a5a70] text-center pb-4">
        Everything PASTYN shows you is computed against these records — never generic advice.
      </p>
    </div>
  );
}
