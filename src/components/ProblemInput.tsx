"use client";

import { useState } from "react";

const EXAMPLES = [
  "Revenue dropped about 15% in the last 3 months — why?",
  "Our app got much slower after last week's update.",
  "I can't seem to focus when I study for exams.",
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
          Tell SolveX about a <span className="text-cyan-400">problem</span>.
        </h1>
        <p className="text-[var(--muted)] mt-2 max-w-xl mx-auto">
          SolveX looks at your data and your description, works out the likely causes,
          and hands you a practical action plan — with every step shown as it happens.
        </p>
      </div>

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={"Describe the problem…\ne.g. \"Revenue dropped about 15% in the last 3 months — why?\""}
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
        {busy ? "Working…" : "Analyze this problem →"}
      </button>

      <p className="text-center text-xs text-[var(--muted)]">
        In a minute SolveX will show: what it understood → the likely causes → the evidence →
        a plan you can act on.
      </p>
    </div>
  );
}
