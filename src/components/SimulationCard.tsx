"use client";

import type { ProblemObject } from "@/lib/types";

export default function SimulationCard({ problem }: { problem: ProblemObject }) {
  const scenarios = problem.simulation;
  if (!scenarios?.length) return null;

  return (
    <section className="panel p-4">
      <div className="flex items-center justify-between mb-3">
        <span className="text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">
          Solution testing · scenarios
        </span>
        <span className="chip">simulator</span>
      </div>

      <div className="flex flex-col gap-3">
        {scenarios.map((s) => (
          <div key={s.name}>
            <div className="flex justify-between items-baseline mb-1 text-[13px]">
              <span className="font-medium">{s.name}</span>
              <span className="mono text-[12px] text-[var(--muted)]">{s.probability}%</span>
            </div>
            <div className="bar-track">
              <div
                className={`bar-fill ${s.name === "Best case" ? "hot" : s.name === "Worst case" ? "cold" : ""}`}
                style={{ width: `${s.probability}%` }}
              />
            </div>
            <p className="text-[11.5px] text-[var(--muted)] mt-1 leading-snug">{s.outcome}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
