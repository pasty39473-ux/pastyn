"use client";

import type { RefObject } from "react";
import type { TraceLine } from "@/hooks/useSolveSession";

const LEVEL_COLOR: Record<TraceLine["level"], string> = {
  info: "var(--muted)",
  warn: "var(--warn)",
  success: "var(--good)",
};

const AGENT_COLOR: Partial<Record<string, string>> = {
  orchestrator: "var(--accent)",
  classifier: "#7dd3fc",
  planner: "#a5b4fc",
  auditor: "#c4b5fd",
  researcher: "#6ee7b7",
  analyst: "#fda4af",
  simulator: "#fcd34d",
  generator: "#67e8f9",
  verifier: "#86efac",
};

export default function TraceLog({
  trace,
  traceElRef,
}: {
  trace: TraceLine[];
  traceElRef: RefObject<HTMLDivElement | null>;
}) {
  return (
    <section className="panel p-0 flex flex-col min-h-[320px]">
      <div className="px-4 py-3 border-b border-[var(--line)] flex items-center justify-between">
        <span className="text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">
          Execution trace
        </span>
        <span className="chip mono">{trace.length} events</span>
      </div>

      <div ref={traceElRef} className="mono text-[12.5px] leading-relaxed p-4 overflow-y-auto flex-1 max-h-[520px]">
        {trace.length === 0 ? (
          <div className="text-[#3d4d63]">awaiting orchestrator output…</div>
        ) : (
          trace.map((line) => (
            <div key={line.id} className="trace-line">
              {line.agent && (
                <span
                  className="mr-2 px-1.5 py-0.5 rounded border border-[var(--line)] text-[10px]"
                  style={{ color: AGENT_COLOR[line.agent] ?? "var(--accent)" }}
                >
                  {line.agent}
                </span>
              )}
              <span style={{ color: LEVEL_COLOR[line.level] }}>{line.message}</span>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
