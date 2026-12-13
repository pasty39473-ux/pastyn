"use client";

import type { ProblemObject } from "@/lib/types";

export default function ClassificationCard({ problem }: { problem: ProblemObject }) {
  const cls = problem.classification;
  const plan = problem.plan;
  const audit = problem.audit;
  if (!cls) return null;

  return (
    <section className="panel p-4">
      <div className="flex items-center justify-between mb-3">
        <span className="text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">
          What PASTYN understood
        </span>
        <div className="flex gap-1.5">
          <span className="chip" style={{ color: "var(--accent)", borderColor: "rgba(34,211,238,.4)" }}>
            {cls.category}
          </span>
          <span className="chip">{cls.complexity}</span>
        </div>
      </div>

      <p className="text-[13px] leading-relaxed mb-2">{cls.summary}</p>
      <p className="text-[12px] text-[var(--muted)] italic mb-3">{plan?.approach}</p>

      {cls.signals.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-3">
          {cls.signals.map((sig) => (
            <span key={sig} className="chip normal-case tracking-normal text-[11px]">
              {sig}
            </span>
          ))}
        </div>
      )}

      {(audit?.knownFacts?.length || audit?.assumptions?.length) && (
        <div className="border-t border-[var(--line)] pt-3 grid sm:grid-cols-2 gap-3 text-[12px]">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-emerald-400/80 mb-1.5">
              Facts we're using
            </div>
            <ul className="space-y-1 text-[var(--muted)]">
              {audit.knownFacts.map((f) => (
                <li key={f}>✓ {f}</li>
              ))}
            </ul>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-widest text-amber-400/80 mb-1.5">
              What we're assuming
            </div>
            <ul className="space-y-1 text-[var(--muted)]">
              {audit.assumptions.map((a) => (
                <li key={a}>~ {a}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
