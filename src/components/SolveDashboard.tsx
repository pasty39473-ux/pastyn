"use client";

import { useEffect, useRef } from "react";
import ClassificationCard from "@/components/ClassificationCard";
import ClarifyPanel from "@/components/ClarifyPanel";
import FinalReport from "@/components/FinalReport";
import HypothesisBoard from "@/components/HypothesisBoard";
import PipelineGraph from "@/components/PipelineGraph";
import ProblemInput from "@/components/ProblemInput";
import SimulationCard from "@/components/SimulationCard";
import TraceLog from "@/components/TraceLog";
import { useSolveSession } from "@/hooks/useSolveSession";
import { STAGES, STAGE_LABELS } from "@/lib/types";

export default function SolveDashboard({
  autoProblem,
  onAutoConsumed,
}: {
  autoProblem?: string;
  onAutoConsumed?: () => void;
}) {
  const {
    phase,
    mode,
    problem,
    trace,
    traceElRef,
    agentStatus,
    stageStatus,
    error,
    elapsed,
    submit,
    submitAnswers,
    reset,
  } = useSolveSession();

  const consumedRef = useRef(false);
  useEffect(() => {
    if (autoProblem && !consumedRef.current && phase === "idle") {
      consumedRef.current = true;
      submit(autoProblem);
      onAutoConsumed?.();
    }
  }, [autoProblem, phase, submit, onAutoConsumed]);


  const showDashboard = phase !== "idle" && phase !== "creating" && problem;
  const currentStage =
    [...STAGES].reverse().find((st) => stageStatus[st] === "running") ??
    (phase === "done" ? "final_result" : null);

  return (
    <div className="flex flex-col">
      {!showDashboard ? (
        <main className="flex-1 grid place-items-center px-4">
          <div className="w-full">
            <ProblemInput onSubmit={submit} busy={phase === "creating"} />
            {error && (
              <p className="text-center text-sm mt-2" style={{ color: "var(--bad)" }}>
                {error}
              </p>
            )}
          </div>
        </main>
      ) : (
        <main className="flex-1 w-full max-w-[1500px] mx-auto px-4 py-5">
          {/* status bar */}
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <button
              onClick={reset}
              className="chip hover:border-cyan-500/60 hover:text-cyan-300 transition-colors"
              type="button"
            >
              ← solve something else
            </button>
            <span className="panel px-3 py-1.5 text-[12px] flex-1 min-w-0 truncate">
              <span className="text-[var(--muted)] mr-2">your problem:</span>“{problem!.rawProblem}”
            </span>
            {currentStage && (
              <span className="chip" style={{ color: "var(--accent)", borderColor: "rgba(34,211,238,.4)" }}>
                {phase === "running" && <span className="animate-pulse">●</span>}
                now: {STAGE_LABELS[currentStage]}
              </span>
            )}
            {(phase === "running" || phase === "done") && (
              <span className="chip mono">{(elapsed / 1000).toFixed(1)}s</span>
            )}
          </div>

          {error && (
            <div
              className="panel p-3 mb-4 text-[13px]"
              style={{ color: "var(--bad)", borderColor: "rgba(251,113,133,.4)" }}
            >
              {error}
            </div>
          )}

          <div className="grid lg:grid-cols-[270px_1fr_380px] gap-4 items-start">
            {/* LEFT: pipeline */}
            <PipelineGraph
              agentStatus={agentStatus}
              stageStatus={stageStatus as Record<string, "idle" | "running" | "done">}
              awaiting={phase === "awaiting"}
            />

            {/* CENTER: trace + understanding + final */}
            <div className="flex flex-col gap-4 min-w-0">
              <TraceLog trace={trace} traceElRef={traceElRef} />
              <ClassificationCard problem={problem!} />
              {problem!.final && <FinalReport problem={problem!} />}
            </div>

            {/* RIGHT: hypotheses / clarify / simulation */}
            <div className="flex flex-col gap-4 min-w-0">
              {problem!.audit && phase === "awaiting" && (
                <ClarifyPanel problem={problem!} onSubmit={submitAnswers} />
              )}
              {problem!.hypotheses && (
                <HypothesisBoard
                  hypotheses={problem!.hypotheses}
                  updates={problem!.confidenceUpdates ?? []}
                />
              )}
              <SimulationCard problem={problem!} />
            </div>
          </div>
        </main>
      )}
    </div>
  );
}
