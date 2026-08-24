"use client";

import type { AgentId } from "@/lib/types";
import type { StatusMap } from "@/hooks/useSolveSession";

function Node({
  label,
  sub,
  status,
  accent,
}: {
  label: string;
  sub?: string;
  status?: "idle" | "running" | "done";
  accent?: "cyan" | "amber" | "rose" | "emerald";
}) {
  const color =
    accent === "amber"
      ? "var(--warn)"
      : accent === "rose"
        ? "var(--bad)"
        : accent === "emerald"
          ? "var(--good)"
          : "var(--accent)";
  const dot =
    status === "done" ? "●" : status === "running" ? "◐" : "○";
  return (
    <div className={`node ${status === "running" ? "running" : status === "done" ? "done" : ""}`}>
      <div className="flex items-center gap-2 justify-between">
        <span>{label}</span>
        <span style={{ color }} className="text-xs">
          {dot}
        </span>
      </div>
      {sub && (
        <div className="text-[11px] text-[var(--muted)] mt-0.5 leading-tight">{sub}</div>
      )}
    </div>
  );
}

const Conn = ({ active }: { active?: boolean }) => (
  <div className={`connector ${active ? "active" : ""}`} />
);

export default function PipelineGraph({
  agentStatus,
  stageStatus,
  awaiting,
}: {
  agentStatus: StatusMap<AgentId>;
  stageStatus: Record<string, "idle" | "running" | "done">;
  awaiting: boolean;
}) {
  const s = (id: AgentId) => agentStatus[id] ?? "idle";
  const st = (id: string) => stageStatus[id] ?? "idle";

  return (
    <aside className="panel p-4 h-fit lg:sticky lg:top-20">
      <div className="text-[11px] uppercase tracking-[0.14em] text-[var(--muted)] mb-3">
        SolveX Brain · live pipeline
      </div>

      <Node
        label="Orchestrator"
        sub="router · memory · tools"
        status={s("orchestrator")}
      />
      <Conn active={st("understanding") === "running"} />

      <div className="grid grid-cols-2 gap-2">
        <Node label="Classifier" status={s("classifier")} />
        <Node label="Planner" status={s("planner")} />
      </div>
      <Conn active={st("information_gathering") === "running"} />

      <Node label="What do we know?" sub="audit · missing-data detector" status={s("auditor")} />
      <Conn />

      {awaiting ? (
        <>
          <Node
            label="Ask user questions"
            sub="waiting for clarifications…"
            status="running"
            accent="amber"
          />
          <Conn active />
          <Node label="Solution workflow" sub="queued until answers arrive" />
        </>
      ) : (
        <Node
          label="Solution workflow"
          sub="research · analysis · simulation"
          status={
            st("analysis") === "running"
              ? "running"
              : st("solution_testing") === "done"
                ? "done"
                : st("information_gathering") === "done"
                  ? "running"
                  : "idle"
          }
        />
      )}
      <Conn active={st("analysis") === "running" || st("solution_testing") === "running"} />

      <div className="grid grid-cols-3 gap-2">
        <Node label="Research" sub="tools" status={s("researcher")} />
        <Node label="Analysis" sub="evidence" status={s("analyst")} />
        <Node label="Simulate" sub="scenarios" status={s("simulator")} />
      </div>
      <Conn active={st("solution_testing") === "running"} />

      <Node label="Generator" sub="actionable plan" status={s("generator")} />
      <Conn active={st("solution_testing") === "running"} />

      <div className="grid grid-cols-[1fr_auto] gap-2 items-center">
        <Node
          label="Verifier"
          sub="PASS / RETRY loop"
          status={s("verifier")}
          accent={
            agentStatus.verifier === "done" && !stageStatus.final_result
              ? "amber"
              : undefined
          }
        />
        {agentStatus.verifier === "done" && (
          <span className="chip" style={{ color: "var(--good)", borderColor: "rgba(52,211,153,.5)" }}>
            PASS ✓
          </span>
        )}
      </div>
      <Conn active={st("final_result") === "running"} />

      <Node
        label="Final Plan"
        sub="traceable problem object"
        status={st("final_result") === "done" ? "done" : "idle"}
        accent="emerald"
      />
    </aside>
  );
}
