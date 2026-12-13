"use client";

import { listToolsMeta } from "@/lib/tools-manifest";
import type { Phase } from "@/hooks/useSolveSession";

export default function Header({ mode, phase }: { mode: "live" | "simulated"; phase: Phase }) {
  const tools = listToolsMeta().length;
  return (
    <header className="app-header border-b px-6 py-3 flex items-center justify-between sticky top-0 z-20 backdrop-blur">
      <div className="flex items-center gap-3">
        <div className="brand-mark w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-300 via-sky-400 to-emerald-400 grid place-items-center font-black text-black text-lg">
          P
        </div>
        <div className="brand-copy">
          <div className="font-bold tracking-wide leading-none">
            PAST<span className="text-cyan-400">YN</span>
          </div>
          <div className="text-[11px] text-[var(--muted)] mt-0.5">
            reads your business data · finds problems · suggests fixes
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <span className="chip">{tools} AI tools</span>
        <span
          className="chip"
          style={{
            borderColor: mode === "live" ? "rgba(52,211,153,.5)" : "rgba(251,191,36,.5)",
            color: mode === "live" ? "var(--good)" : "var(--warn)",
          }}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${phase === "running" ? "animate-pulse" : ""}`}
            style={{ background: mode === "live" ? "var(--good)" : "var(--warn)" }}
          />
          {mode === "live" ? "Live AI" : "Simulated AI"}
        </span>
      </div>
    </header>
  );
}
