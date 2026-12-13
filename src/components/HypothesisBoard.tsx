"use client";

import type { ConfidenceUpdate, Hypothesis } from "@/lib/types";

export default function HypothesisBoard({
  hypotheses,
  updates,
}: {
  hypotheses: Hypothesis[];
  updates: ConfidenceUpdate[];
}) {
  const byId = new Map(updates.map((u) => [u.id, u]));
  const sorted = [...hypotheses].sort((a, b) => {
    const ua = byId.get(a.id)?.after ?? a.confidence;
    const ub = byId.get(b.id)?.after ?? b.confidence;
    return ub - ua;
  });

  return (
    <section className="panel p-4">
      <div className="flex items-center justify-between mb-3">
        <span className="text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">
          Possible causes
        </span>
        <span className="chip">
          {updates.length > 0 ? "after checking data" : "first guesses"}
        </span>
      </div>

      <div className="flex flex-col gap-4">
        {sorted.map((h) => {
          const u = byId.get(h.id);
          const before = h.confidence;
          const after = u?.after ?? before;
          const delta = after - before;
          const cls =
            delta > 2 ? "hot" : delta < -2 ? "cold" : "";

          return (
            <div key={h.id}>
              <div className="flex items-baseline justify-between gap-3 mb-1.5">
                <div className="text-[13px] leading-snug">
                  <span
                    className="mono text-[11px] mr-2 px-1 py-0.5 rounded border border-[var(--line)] text-[var(--accent)]"
                  >
                    {h.id}
                  </span>
                  {h.statement}
                </div>
                <div className="mono text-sm shrink-0 flex items-center gap-2">
                  {u && (
                    <span className="text-[10px] text-[var(--muted)]">{before}%</span>
                  )}
                  <span
                    style={{
                      color:
                        delta > 2 ? "var(--good)" : delta < -2 ? "var(--bad)" : "var(--text)",
                    }}
                  >
                    {after}%
                  </span>
                  {u && delta !== 0 && (
                    <span
                      className="text-[10px]"
                      style={{ color: delta > 0 ? "var(--good)" : "var(--bad)" }}
                    >
                      {delta > 0 ? `▲+${delta}` : `▼${delta}`}
                    </span>
                  )}
                </div>
              </div>

              <div className="bar-track">
                <div className={`bar-fill ${cls}`} style={{ width: `${after}%` }} />
              </div>

              <div className="text-[11px] text-[var(--muted)] mt-1 leading-snug">
                {u ? (
                  <span>⚡ {u.reasoning}</span>
                ) : (
                  <span>
                    Why we think so: {h.rationale} · What would prove it: {h.evidenceNeeded.join(", ") || "—"}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {updates.length === 0 && (
        <p className="text-[11px] text-[#3d4d63] mt-3">
          The percentages update automatically as PASTYN checks your data.
        </p>
      )}
    </section>
  );
}
