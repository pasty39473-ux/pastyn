"use client";

import { useState } from "react";
import type { Answer, ProblemObject } from "@/lib/types";

export default function ClarifyPanel({
  problem,
  onSubmit,
}: {
  problem: ProblemObject;
  onSubmit: (answers: Answer[]) => void;
}) {
  const questions = problem.audit?.missing ?? [];
  const [values, setValues] = useState<Record<string, string>>({});

  return (
    <section className="panel p-4 border-amber-500/30">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[11px] uppercase tracking-[0.14em]" style={{ color: "var(--warn)" }}>
          ⏸ SolveX needs your input
        </span>
        <span className="chip">{questions.length} question(s)</span>
      </div>
      <p className="text-[12px] text-[var(--muted)] mb-4">
        Each answer lets the system eliminate a hypothesis with evidence instead of guessing.
      </p>

      <div className="flex flex-col gap-4">
        {questions.map((q) => (
          <div key={q.id}>
            <label className="text-[13px] font-medium block mb-1">
              <span className="mono text-[11px] mr-2 px-1 py-0.5 rounded border border-[var(--line)] text-[var(--warn)]">
                {q.id}
              </span>
              {q.question}
            </label>
            <div className="text-[11px] text-[var(--muted)] mb-2">Why needed: {q.why}</div>
            <input
              value={values[q.id] ?? ""}
              onChange={(e) => setValues((v) => ({ ...v, [q.id]: e.target.value }))}
              placeholder="Type your answer… (leave blank to skip)"
              className="w-full bg-[var(--panel-2)] border border-[var(--line)] rounded-lg px-3 py-2 text-[13px]"
            />
          </div>
        ))}
      </div>

      <button
        onClick={() =>
          onSubmit(
            questions.map((q) => ({
              id: q.id,
              question: q.question,
              text: values[q.id] ?? "",
            }))
          )
        }
        disabled={Object.values(values).every((v) => !v.trim())}
        className="mt-5 w-full py-2.5 rounded-xl font-semibold text-black bg-gradient-to-r from-amber-300 to-cyan-300 disabled:opacity-40 hover:brightness-110 transition-all"
        type="button"
      >
        Submit answers → resume pipeline
      </button>
    </section>
  );
}
