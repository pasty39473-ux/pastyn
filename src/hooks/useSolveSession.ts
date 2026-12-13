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
  const erroredRef = useRef(false);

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
      erroredRef.current = false;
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
              addTrace(evt.note ?? "working…", "info", evt.agent);
            break;
          case "log":
            addTrace(evt.message, evt.level ?? "info");
            break;
          case "snapshot":
            setProblem(evt.problem);
            break;
          case "hypothesis-update": {
            const direction = evt.update.after >= evt.update.before ? "rose" : "fell";
            addTrace(
              `Evidence ${direction}: ${evt.update.id} ${evt.update.before}% → ${evt.update.after}%`,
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
            erroredRef.current = true;
            setError(evt.message);
            setPhase("error");
            break;
          case "done":
            es.close();
            setAgentStatus((a) => ({ ...a, verifier: "done" }));
            setStageStatus((s) => ({ ...s, final_result: "done" }));
            setPhase(erroredRef.current ? "error" : "done");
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
      addTrace("Problem received — let's dig in.");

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
        addTrace(`This looks like a ${data.session.classification.category} problem (${data.session.classification.complexity}).`);
        addTrace(`Listed ${data.session.hypotheses.length} possible causes to investigate.`);
        const missing = data.session.audit.missing.length;
        addTrace(
          data.needsInput
            ? `We've ${missing} question(s) for you to answer before continuing.`
            : `No questions needed — answered from your company data.`,
          data.needsInput ? "warn" : "success"
        );

        if (data.needsInput) {
          setPhase("awaiting");
          addTrace("A few quick questions first.", "warn");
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
        addTrace(`${answers.filter((a) => a.text.trim()).length} answer(s) saved — continuing.`, "success");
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
