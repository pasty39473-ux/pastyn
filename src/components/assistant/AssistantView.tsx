"use client";

import { useEffect, useState } from "react";
import ActionButton from "@/components/ActionButton";
import type { AssistantResult } from "@/lib/business/assistant";
import type { PulseActionDef } from "@/lib/business/types";

interface Goal {
  id: string;
  label: string;
  subs: { id: string; label: string }[];
}

export default function AssistantView({
  onSolveHandoff,
}: {
  onSolveHandoff: (problemText: string) => void;
}) {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [activeGoal, setActiveGoal] = useState<Goal | null>(null);
  const [result, setResult] = useState<AssistantResult | null>(null);
  const [freeText, setFreeText] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/assistant", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
      .then((r) => r.json())
      .then((d) => setGoals(d.goals ?? []))
      .catch(() => {});
  }, []);

  const pickGoal = async (goal: Goal) => {
    setActiveGoal(goal);
    setResult(null);
    if (goal.subs.length === 1) await runSub(goal.subs[0].id);
  };

  const runSub = async (subId: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subGoal: subId }),
      });
      const data = await res.json();
      setResult(data.mode === "result" ? data.result : null);
    } finally {
      setBusy(false);
    }
  };

  const askFree = async () => {
    const text = freeText.trim();
    if (text.length < 10 || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ freeText: text }),
      });
      const data = await res.json();
      if (data.mode === "solve") {
        setResult({
          title: "Routed to the SolveX pipeline",
          narrative: [data.message ?? "Processing your question as a full problem."],
          actions: [],
        });
        setTimeout(() => onSolveHandoff(data.problem ?? text), 900);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-[860px] mx-auto w-full py-5">
      <h1 className="text-xl font-bold mb-1">
        SolveX <span className="text-cyan-400">Assistant</span>
      </h1>
      <p className="text-[12px] text-[var(--muted)] mb-5">
        Your AI Business Manager — answers computed from your own records, never generic advice.
      </p>

      <section className="panel p-5">
        <div className="text-[15px] font-semibold mb-4">What do you want to achieve?</div>

        <div className="flex flex-col gap-2 mb-2">
          {goals.map((g) => (
            <div key={g.id}>
              <button
                onClick={() => pickGoal(g)}
                type="button"
                className={`w-full text-left px-4 py-2.5 rounded-lg border text-[14px] transition-all flex items-center gap-3 ${
                  activeGoal?.id === g.id
                    ? "border-cyan-500/60 bg-cyan-500/10 text-cyan-200"
                    : "border-[var(--line)] hover:border-cyan-500/40 hover:bg-cyan-500/5"
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${activeGoal?.id === g.id ? "bg-cyan-400" : "bg-[#2a3a52]"}`}
                />
                {g.label}
              </button>
              {activeGoal?.id === g.id && g.subs.length > 1 && (
                <div className="ml-6 mt-2 flex flex-col gap-1.5 fade-in">
                  {g.subs.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => runSub(s.id)}
                      disabled={busy}
                      type="button"
                      className="px-3.5 py-2 rounded-lg border border-[var(--line)] text-left text-[13px] hover:border-emerald-500/50 hover:text-emerald-300 transition-all disabled:opacity-50"
                    >
                      → {s.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="mt-5 pt-4 border-t border-[var(--line)] flex gap-2">
          <input
            value={freeText}
            onChange={(e) => setFreeText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && askFree()}
            placeholder="Or ask anything about your business…"
            className="flex-1 bg-[var(--panel-2)] border border-[var(--line)] rounded-lg px-3.5 py-2.5 text-[13.5px] placeholder:text-[#4a5a70]"
          />
          <button
            onClick={askFree}
            disabled={busy || freeText.trim().length < 10}
            type="button"
            className="px-5 py-2.5 rounded-lg font-semibold text-[13px] text-black bg-gradient-to-r from-cyan-400 to-emerald-400 disabled:opacity-40"
          >
            Ask
          </button>
        </div>
      </section>

      {(busy || result) && (
        <section className="panel p-5 mt-4 fade-in">
          {busy ? (
            <div className="mono text-[13px] text-[var(--muted)] animate-pulse">
              Querying Business Memory · orders, customers, marketing…
            </div>
          ) : result ? (
            <>
              <h2 className="font-semibold text-[16px] mb-3">{result.title}</h2>
              {result.narrative.map((n, i) => (
                <p key={i} className="text-[13.5px] leading-relaxed text-[var(--muted)] mb-2 last:mb-0">
                  {n}
                </p>
              ))}
              {result.bullets && result.bullets.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {result.bullets.map((b) => (
                    <li key={b} className="text-[13px]">
                      <span className="text-cyan-400 mr-2">◆</span>
                      {b}
                    </li>
                  ))}
                </ul>
              )}
              {result.actions.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-4 pt-4 border-t border-[var(--line)]">
                  {result.actions.map((a: PulseActionDef, i: number) => (
                    <ActionButton
                      key={a.label + a.kind + i}
                      action={a}
                      insightId={`assistant:${a.kind}`}
                      onDone={() => {}}
                    />
                  ))}
                </div>
              )}
            </>
          ) : null}
        </section>
      )}
    </div>
  );
}
