"use client";

import { useEffect, useState } from "react";
import AssistantView from "@/components/assistant/AssistantView";
import GraphExplorer from "@/components/graph/GraphExplorer";
import MemoryView from "@/components/memory/MemoryView";
import PulseView from "@/components/pulse/PulseView";
import SolveDashboard from "@/components/SolveDashboard";
import Header from "@/components/Header";

type Tab = "pulse" | "assistant" | "memory" | "graph" | "solve";

const TABS: { id: Tab; label: string }[] = [
  { id: "pulse", label: "Dashboard" },
  { id: "assistant", label: "Ask PASTYN" },
  { id: "memory", label: "Company data" },
  { id: "graph", label: "Connections" },
  { id: "solve", label: "Solve a problem" },
];

export default function Home() {
  const [tab, setTab] = useState<Tab>("pulse");
  const [autoProblem, setAutoProblem] = useState<string | undefined>(undefined);

  /* Action buttons anywhere in the app can request the Connections tab.
   * The listener lives here so it works even when GraphExplorer is unmounted. */
  useEffect(() => {
    const gotoGraph = () => setTab("graph");
    window.addEventListener("pastyn:goto-graph", gotoGraph);
    return () => window.removeEventListener("pastyn:goto-graph", gotoGraph);
  }, []);

  return (
    <div className="min-h-screen flex flex-col">
      <Header mode="simulated" phase="idle" />

      <nav className="tab-nav border-b px-6 py-2 flex gap-1 overflow-x-auto sticky top-[68px] z-10 backdrop-blur">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            type="button"
            className={`tab-button px-4 py-1.5 rounded-lg text-[13px] font-medium whitespace-nowrap transition-all border ${
              tab === t.id
                ? t.id === "pulse"
                  ? "border-cyan-500/60 text-cyan-300 bg-cyan-500/10"
                  : "border-emerald-500/50 text-emerald-300 bg-emerald-500/10"
                : "border-transparent text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--line)]"
            }`}
          >
            {t.label}
            {t.id === "pulse" && (
              <span className="tab-pulse ml-2 inline-block w-1.5 h-1.5 rounded-full align-middle animate-pulse" style={{ background: "var(--bad)" }} />
            )}
          </button>
        ))}
      </nav>

      <main className="flex-1 px-4">
        {tab === "pulse" && <PulseView />}
        {tab === "assistant" && (
          <AssistantView
            onSolveHandoff={(problem) => {
              setAutoProblem(problem);
              setTab("solve");
            }}
          />
        )}
        {tab === "memory" && <MemoryView />}
        {tab === "graph" && <GraphExplorer />}
        {tab === "solve" && <SolveDashboard autoProblem={autoProblem} onAutoConsumed={() => setAutoProblem(undefined)} />}
      </main>

      <footer className="app-footer border-t px-6 py-3 text-[11px] text-[var(--muted)] flex justify-between gap-4 flex-wrap">
        <span>PASTYN · your business runs on your data, PASTYN reads it for you</span>
        <span className="mono">watch → notice → understand → act</span>
      </footer>
    </div>
  );
}
