/* ── Tool Manager · manifest ─────────────────────────────────────────────
 * Client-safe registry metadata (name + description). Kept separate from
 * tools.ts so the server-only data tools (fs/SQL) never reach the client
 * bundle — the Header renders the count from this module.
 * ──────────────────────────────────────────────────────────────────────── */

export interface ToolMeta {
  name: string;
  description: string;
  serverOnly: boolean;
}

export const TOOL_MANIFEST: ToolMeta[] = [
  {
    name: "business-memory",
    description: "Reads the actual business dataset (customers, products, orders, trends) from Business Memory / SQL sources.",
    serverOnly: true,
  },
  {
    name: "metrics-analyzer",
    description: "Extracts numeric signals (% changes, durations) from the problem statement.",
    serverOnly: false,
  },
  {
    name: "cause-checklist",
    description: "Ranked common-root-cause checklist tailored to the problem category.",
    serverOnly: false,
  },
  {
    name: "benchmark-recall",
    description: "Reference benchmarks used to calibrate hypothesis confidences.",
    serverOnly: false,
  },
];

export function listToolsMeta(): ToolMeta[] {
  return TOOL_MANIFEST;
}