"use client";

import { listToolsMeta } from "@/lib/tools-manifest";
import type { Phase } from "@/hooks/useSolveSession";

export default function Header({ mode, phase }: { mode: "live" | "simulated"; phase: Phase }) {
  const tools = listToolsMeta().length;
  return (
    <header className="border-b border-[var(--line)] px-6 py-3 flex items-center justify-between sticky top-0 z-20 backdrop-blur bg-[rgba(7,10,16,0.8)]">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-cyan-400 to-emerald-400 grid place-items-center font-black text-black text-lg">
          S
        </div>
        <div>
          <div className="font-bold tracking-wide leading-none">
            Solve<span className="text-cyan-400">X</span>
          </div>
          <div className="text-[11px] text-[var(--muted)] mt-0.5">
            problem-processing system · not a chatbot
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <span className="chip">{tools} tools registered</span>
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
          {mode === "live" ? "Azure OpenAI · live" : "Simulated brain"}
        </span>
      </div>
    </header>
  );
}
