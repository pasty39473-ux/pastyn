"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AgentId,
  Answer,
  ProblemObject,
  ProblemStage,
} from "@/lib/types";

export type Phase = "idle" | "creating" | "awaiting" | "running" | "done" | "error";

export interface TraceLine {
  id: number;
  agent?: AgentId;
  message: string;
  level: "info" | "warn" | "success";
}

type NodeStatus = "idle" | "running" | "done";
export type StatusMap<T extends string> = Partial<Record<T, NodeStatus>>;

let traceId = 0;

export function useSolveSession() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [mode, setMode] = useState<"live" | "simulated">("simulated");
  const [problem, setProblem] = useState<ProblemObject | null>(null);
  const [trace, setTrace] = useState<TraceLine[]>([]);
  const [agentStatus, setAgentStatus] = useState<StatusMap<AgentId>>({});
  const [stageStatus, setStageStatus] = useState<StatusMap<ProblemStage>>({});
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);

  const esRef = useRef<EventSource | null>(null);
  const startedAtRef = useRef<number>(0);
  const traceElRef = useRef<HTMLDivElement | null>(null);

  const addTrace = useCallback(
    (message: string, level: TraceLine["level"] = "info", agent?: AgentId) => {
      setTrace((prev) => [...prev.slice(-400), { id: ++traceId, message, level, agent }]);
    },
    []
  );

  /* autoscroll the trace console */
  useEffect(() => {
    traceElRef.current?.scrollTo({ top: traceElRef.current.scrollHeight });
  }, [trace]);

  /* elapsed timer while running */
  useEffect(() => {
    if (phase !== "running") return;
    const t0 = startedAtRef.current || Date.now();
    const iv = setInterval(() => setElapsed(Date.now() - t0), 200);
    return () => clearInterval(iv);
  }, [phase]);

  const startStream = useCallback(
    (sessionId: string) => {
      esRef.current?.close();
      startedAtRef.current = Date.now();
      setPhase("running");
      setError(null);
      setElapsed(0);

      const es = new EventSource(`/api/sessions/${sessionId}/stream`);
      esRef.current = es;

      es.onmessage = (msg) => {
        let evt: import("@/lib/types").StreamEvent;
        try {
          evt = JSON.parse(msg.data);
        } catch {
          return;
        }
        switch (evt.t) {
          case "stage":
            setStageStatus((s) => ({ ...s, [evt.stage]: evt.status === "start" ? "running" : "done" }));
            break;
          case "agent":
            setAgentStatus((a) => ({ ...a, [evt.agent]: evt.status }));
            if (evt.status === "running")
              addTrace(`${evt.agent} ▶ ${evt.note ?? "working…"}`, "info", evt.agent);
            break;
          case "log":
            addTrace(evt.message, evt.level ?? "info");
            break;
          case "snapshot":
            setProblem(evt.problem);
            break;
          case "hypothesis-update": {
            const dir = evt.update.after >= evt.update.before ? "▲" : "▼";
            addTrace(
              `Evidence revision: ${evt.update.id} ${dir} ${evt.update.before}% → ${evt.update.after}%`,
              evt.update.after >= evt.update.before ? "info" : "warn"
            );
            break;
          }
          case "final":
            setProblem((p) =>
              p
                ? { ...p, stage: "final_result", final: evt.final }
                : p
            );
            break;
          case "error":
            setError(evt.message);
            break;
          case "done":
            es.close();
            setAgentStatus((a) => ({ ...a, verifier: "done" }));
            setStageStatus((s) => ({ ...s, final_result: "done" }));
            setPhase(error ? "error" : "done");
            break;
        }
      };

      es.onerror = () => {
        // The server closes the stream on completion; only surface real errors.
        if (es.readyState === EventSource.CLOSED) return;
        es.close();
        setError("Stream connection lost.");
        setPhase("error");
      };
    },
    [addTrace]
  );

  const submit = useCallback(
    async (text: string) => {
      setPhase("creating");
      setError(null);
      setTrace([]);
      setAgentStatus({});
      setStageStatus({});
      setProblem(null);
      addTrace("PROBLEM INTAKE received — waking the Orchestrator…");

      try {
        const res = await fetch("/api/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ problem: text }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to create session");

        setMode(data.mode ?? "simulated");
        setProblem(data.session as ProblemObject);
        setStageStatus({ created: "done", understanding: "done", hypothesis_generation: "done" });
        setAgentStatus({
          orchestrator: "done",
          classifier: "done",
          planner: "done",
          auditor: "done",
        });
        addTrace(`Classified as ${data.session.classification.category} · ${data.session.classification.complexity}`);
        addTrace(`Hypothesis Engine produced ${data.session.hypotheses.length} competing explanations`);
        const missing = data.session.audit.missing.length;
        addTrace(
          data.needsInput
            ? `Audit complete — ${missing} clarifying question(s) needed`
            : `Audit complete — no clarification needed, answered from Business Memory`,
          data.needsInput ? "warn" : "success"
        );

        if (data.needsInput) {
          setPhase("awaiting");
          addTrace("PAUSED — SolveX needs your answers before analysis.", "warn");
        } else {
          startStream(data.session.id);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Unexpected error");
        setPhase("error");
      }
    },
    [addTrace, startStream]
  );

  const submitAnswers = useCallback(
    async (answers: Answer[]) => {
      if (!problem) return;
      setPhase("creating");
      try {
        const res = await fetch(`/api/sessions/${problem.id}/answers`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answers }),
        });
        if (!res.ok) throw new Error("Failed to submit answers");
        addTrace(`${answers.filter((a) => a.text.trim()).length} answer(s) merged into the Problem Object`, "success");
        startStream(problem.id);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to submit answers");
        setPhase("error");
      }
    },
    [problem, addTrace, startStream]
  );

  const reset = useCallback(() => {
    esRef.current?.close();
    setPhase("idle");
    setProblem(null);
    setTrace([]);
    setAgentStatus({});
    setStageStatus({});
    setError(null);
  }, []);

  useEffect(() => () => esRef.current?.close(), []);

  return {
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
  };
}
