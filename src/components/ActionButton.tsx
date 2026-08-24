"use client";

import { useState } from "react";
import type { PulseActionDef } from "@/lib/business/types";

export default function ActionButton({
  action,
  insightId,
  onDone,
}: {
  action: PulseActionDef;
  insightId: string;
  onDone?: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const click = async () => {
    if (busy) return;
    // Informational buttons just show the detail inline.
    if (action.kind === "view_affected_sales") {
      setBusy(true);
      const res = await fetch("/api/pulse/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: action.kind, payload: action.payload ?? {}, insightId }),
      });
      const data = await res.json();
      setBusy(false);
      setDone(true);
      onDone?.(data.message ?? data.detail ?? "Report ready.");
      return;
    }
    if (action.kind === "view_graph") {
      window.dispatchEvent(new CustomEvent("solvox:goto-graph"));
      onDone?.("Opened the Context Graph tab.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/pulse/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: action.kind, payload: action.payload ?? {}, insightId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Action failed");
      setDone(true);
      onDone?.(data.message ?? "✓ Done");
    } catch {
      onDone?.("Action failed — try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      onClick={click}
      disabled={busy}
      type="button"
      className={`px-3.5 py-1.5 rounded-lg text-[12.5px] font-medium transition-all border ${
        done
          ? "border-emerald-500/50 text-emerald-400 bg-emerald-500/10"
          : action.primary
            ? "border-cyan-500/60 text-cyan-300 bg-cyan-500/10 hover:bg-cyan-500/20 hover:brightness-110"
            : "border-[var(--line)] text-[var(--text)] hover:border-[var(--accent)]/50 hover:text-cyan-300"
      } disabled:opacity-60`}
    >
      {done ? `✓ ${action.label}` : busy ? "Working…" : action.label}
    </button>
  );
}
