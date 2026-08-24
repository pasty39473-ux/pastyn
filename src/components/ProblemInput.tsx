"use client";

import { useState } from "react";

const EXAMPLES = [
  "My company's sales have dropped by 30% in the last 3 months.",
  "Our API p99 latency tripled after last week's deploy.",
  "I can't stay focused while studying for my certification exam.",
];

export default function ProblemInput({
  onSubmit,
  busy,
}: {
  onSubmit: (text: string) => void;
  busy: boolean;
}) {
  const [text, setText] = useState("");

  return (
    <div className="fade-in w-full max-w-2xl mx-auto flex flex-col gap-6 py-10">
      <div className="text-center">
        <h1 className="text-3xl font-bold tracking-tight">
          Give SolveX a <span className="text-cyan-400">real problem</span>.
        </h1>
        <p className="text-[var(--muted)] mt-2 max-w-xl mx-auto">
          It will classify it, plan the work, generate competing hypotheses, gather evidence,
          test candidate solutions and return an actionable plan — with every step traced.
        </p>
      </div>

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={"Describe the problem…\ne.g. \"My company's sales have dropped by 30% in the last 3 months.\""}
        rows={4}
        className="panel w-full p-4 resize-none text-[15px] leading-relaxed placeholder:text-[#4a5a70] transition-all"
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && text.trim().length >= 10 && !busy)
            onSubmit(text.trim());
        }}
      />

      <div className="flex flex-wrap items-center justify-center gap-2">
        {EXAMPLES.map((ex) => (
          <button
            key={ex}
            onClick={() => setText(ex)}
            className="chip hover:border-cyan-500/60 hover:text-cyan-300 transition-colors"
            type="button"
          >
            {ex.length > 42 ? ex.slice(0, 42) + "…" : ex}
          </button>
        ))}
      </div>

      <button
        onClick={() => text.trim().length >= 10 && onSubmit(text.trim())}
        disabled={busy || text.trim().length < 10}
        className="mx-auto px-8 py-3 rounded-xl font-semibold text-black bg-gradient-to-r from-cyan-400 to-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed hover:brightness-110 transition-all"
        type="button"
      >
        {busy ? "Orchestrator working…" : "Process this problem →"}
      </button>

      <p className="text-center text-xs text-[var(--muted)]">
        Pipeline: Intake → Classifier → Planner → Audit → Hypotheses → Research/Analysis/Simulation →
        Generator ⇄ Verifier → Final Plan
      </p>
    </div>
  );
}
