"use client";

import { useCallback, useEffect, useState } from "react";

interface GraphNode {
  id: string;
  type: string;
  label: string;
  meta?: Record<string, string | number>;
}
interface Neighbor {
  node: GraphNode;
  rel: string;
  detail?: string;
}
interface EntityDetail {
  node: GraphNode;
  neighbors: Neighbor[];
  summary: string;
}
interface Discovery {
  path: string;
  finding: string;
}

const TYPE_COLOR: Record<string, string> = {
  product: "var(--accent)",
  customer: "#a5b4fc",
  employee: "#fbbf24",
  channel: "#6ee7b7",
  segment: "#f0abfc",
};

export default function GraphExplorer() {
  const [nodes, setNodes] = useState<GraphNode[]>([]);
  const [discoveries, setDiscoveries] = useState<Discovery[]>([]);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [detail, setDetail] = useState<EntityDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  useEffect(() => {
    fetch("/api/graph")
      .then((r) => r.json())
      .then((d) => {
        setNodes(d.nodes ?? []);
        setDiscoveries(d.discoveries ?? []);
        // Auto-select a real product so the detail panel is never empty.
        const list = (d.nodes as GraphNode[]) ?? [];
        const product = list.find((n) => n.type === "product");
        if (product) select(product.id);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const goto = () => setFilter("product");
    window.addEventListener("pastyn:goto-graph", goto);
    return () => window.removeEventListener("pastyn:goto-graph", goto);
  }, []);

  const select = useCallback(async (id: string) => {
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/graph?entity=${encodeURIComponent(id)}`);
      const data = await res.json();
      setDetail(res.ok ? data : null);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const types = ["all", "product", "customer", "employee", "segment", "channel"];
  const visible = nodes.filter(
    (n) =>
      (filter === "all" || n.type === filter) &&
      (!query || n.label.toLowerCase().includes(query.toLowerCase()))
  );
  const knownIds = new Set(nodes.map((n) => n.id));

  return (
    <div className="max-w-[1200px] mx-auto w-full py-5">
      <h1 className="text-xl font-bold mb-1">
        How everything <span className="text-cyan-400">connects</span>
      </h1>
      <p className="text-[12px] text-[var(--muted)] mb-5">
        Customers, products, team and channels — and the links between them. PASTYN uses these
        connections to find answers the tables alone don't show. Pick something on the left to explore.
      </p>

      {discoveries.length > 0 && (
        <section className="panel p-4 mb-4" style={{ borderColor: "rgba(192,132,252,.35)" }}>
          <div className="text-[11px] uppercase tracking-[0.14em] text-purple-300/90 mb-3">
            Hidden connections found
          </div>
          <div className="flex flex-col gap-3">
            {discoveries.map((d) => (
              <div key={d.path}>
                <div className="mono text-[12px] text-purple-200">{d.path}</div>
                <div className="text-[12.5px] text-[var(--muted)] mt-1 leading-relaxed">{d.finding}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid md:grid-cols-[320px_1fr] gap-4 items-start">
        <section className="panel p-3">
          <div className="flex flex-wrap gap-1.5 mb-2">
            {types.map((t) => (
              <button
                key={t}
                onClick={() => setFilter(t)}
                type="button"
                className={`chip transition-colors ${filter === t ? "!text-cyan-300 !border-cyan-500/60" : ""}`}
              >
                {t}
              </button>
            ))}
          </div>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search entities…"
            className="w-full bg-[var(--panel-2)] border border-[var(--line)] rounded-lg px-3 py-2 text-[12.5px] mb-2 placeholder:text-[#4a5a70]"
          />
          <div className="max-h-[520px] overflow-y-auto flex flex-col gap-1 pr-1">
            {visible.map((n) => (
              <button
                key={n.id}
                onClick={() => select(n.id)}
                type="button"
                className={`text-left px-2.5 py-1.5 rounded-md text-[12.5px] border transition-all ${
                  detail?.node.id === n.id
                    ? "border-cyan-500/60 bg-cyan-500/10"
                    : "border-transparent hover:border-[var(--line)]"
                }`}
              >
                <span
                  className="inline-block w-1.5 h-1.5 rounded-full mr-2"
                  style={{ background: TYPE_COLOR[n.type] ?? "var(--muted)" }}
                />
                {n.label}
                <span className="mono text-[10px] text-[#4a5a70] ml-2">{n.type}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="panel p-4 min-h-[400px]">
          {loadingDetail ? (
            <div className="mono text-[13px] text-[var(--muted)] animate-pulse">Loading…</div>
          ) : detail ? (
            <>
              <div className="flex items-center gap-2 mb-2">
                <span
                  className="inline-block w-2 h-2 rounded-full"
                  style={{ background: TYPE_COLOR[detail.node.type] }}
                />
                <h2 className="font-semibold text-[16px]">{detail.node.label}</h2>
                <span className="chip">{detail.node.type}</span>
              </div>
              <p className="mono text-[12px] text-[var(--muted)] border-b border-[var(--line)] pb-3 mb-3 leading-relaxed">
                {detail.summary}
              </p>

              <div className="text-[11px] uppercase tracking-widest text-[var(--muted)] mb-2">
                Connections ({detail.neighbors.length})
              </div>
              <div className="flex flex-col gap-1.5 max-h-[420px] overflow-y-auto pr-1">
                {detail.neighbors.map((nb, i) => (
                  <div
                    key={`${nb.node.id}-${i}`}
                    className="rounded-lg border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 flex items-center gap-2 flex-wrap"
                  >
                    <span className="text-[12.5px] font-medium">{nb.node.label}</span>
                    <span className="mono text-[10.5px]" style={{ color: TYPE_COLOR[nb.node.type] }}>
                      ─{nb.rel}→
                    </span>
                    {nb.detail && (
                      <span className="text-[11.5px] text-[var(--muted)] ml-auto">{nb.detail}</span>
                    )}
                    {nb.node.type !== "customer" && knownIds.has(nb.node.id) && (
                      <button
                        onClick={() => select(nb.node.id)}
                        type="button"
                        className="ml-auto chip hover:border-cyan-500/60 hover:text-cyan-300"
                        style={nb.detail ? { marginLeft: 8 } : undefined}
                      >
                        explore
                      </button>
                    )}
                  </div>
                ))}
                {detail.neighbors.length === 0 && (
                  <div className="text-[12.5px] text-[var(--muted)]">No connections found in the sample.</div>
                )}
              </div>
            </>
          ) : (
            <div className="text-[13px] text-[var(--muted)]">Pick a product, customer or team member from the list.</div>
          )}
        </section>
      </div>
    </div>
  );
}
