"use client";

import { useCallback, useEffect, useState } from "react";
import ActionButton from "@/components/ActionButton";
import { moneyRange } from "@/lib/format";
import type {
  ActionArtifact,
  EvidenceLine,
  Insight,
  Metrics,
  PriorityItem,
  WhyPack,
} from "@/lib/business/types";

const SEVERITY_COLOR: Record<Insight["severity"], string> = {
  critical: "var(--bad)",
  high: "var(--warn)",
  medium: "var(--accent)",
  low: "var(--muted)",
};

const KIND_LABEL: Record<Insight["kind"], string> = {
  opportunity: "Opportunity",
  risk: "Problem",
  trend: "Trend",
};

function WhyPanel({ insight, onAction }: { insight: Insight; onAction: (m: string) => void }) {
  const [pack, setPack] = useState<WhyPack | null>(null);
  const [loading, setLoading] = useState(false);
  const [showEvidence, setShowEvidence] = useState(false);

  useEffect(() => {
    let live = true;
    setLoading(true);
    fetch("/api/pulse/why", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ insightId: insight.id }),
    })
      .then((r) => r.json())
      .then((d) => live && setPack(d.error ? null : d))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [insight.id]);

  if (loading)
    return (
      <div className="mono text-[12px] text-[var(--muted)] mt-3 animate-pulse">
        PASTYN is investigating — tracing possible causes…
      </div>
    );
  if (!pack) return null;

  return (
    <div className="mt-4 border-t border-[var(--line)] pt-4 fade-in">
      <p className="text-[13px] leading-relaxed mb-3">{pack.summary}</p>

      <div className="text-[11px] uppercase tracking-widest text-[var(--muted)] mb-2">Possible causes</div>
      <div className="flex flex-col gap-1.5 mb-4">
        {pack.causes.map((c) => (
          <div key={c.text} className="flex items-center gap-2 text-[13px]">
            <span style={{ color: c.direction === "down" ? "var(--bad)" : c.direction === "up" ? "var(--warn)" : "var(--good)" }}>
              ✓
            </span>
            <span>{c.text}</span>
            <span className="mono ml-auto text-[11px]" style={{ color: "var(--muted)" }}>
              {c.delta}
            </span>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-3 mb-3">
        <span className="text-[12px] text-[var(--muted)]">How sure:</span>
        <span
          className="chip"
          style={{
            color: pack.confidence === "High" ? "var(--good)" : "var(--warn)",
            borderColor: pack.confidence === "High" ? "rgba(52,211,153,.5)" : "rgba(251,191,36,.5)",
          }}
        >
          {pack.confidence}
        </span>
        <button
          onClick={() => setShowEvidence((v) => !v)}
          type="button"
          className="chip hover:border-cyan-500/60 hover:text-cyan-300 transition-colors"
        >
          {showEvidence ? "Hide Evidence" : "See the data"}
        </button>
      </div>

      {showEvidence && (
        <div className="rounded-lg border border-[var(--line)] bg-[var(--panel-2)] p-3 mb-4 flex flex-col gap-1.5 fade-in">
          {(pack.evidence as EvidenceLine[]).map((e, i) => (
            <div key={i} className="text-[12px]">
              <span className="mono text-cyan-400 mr-2">[{e.source}]</span>
              <span className="text-[var(--muted)]">{e.detail}</span>
            </div>
          ))}
        </div>
      )}

      {pack.graphPath && (
        <div className="mb-4 rounded-lg border border-[var(--line)] p-3">
          <div className="text-[10px] uppercase tracking-widest text-purple-300/80 mb-1.5">How we connected the dots</div>
          {pack.graphPath.map((h, i) => (
            <div key={i} className="mono text-[11.5px] text-[var(--muted)]">
              {h.from} <span className="text-purple-300">─{h.via}→</span> {h.to}
            </div>
          ))}
        </div>
      )}

      <div className="text-[11px] uppercase tracking-widest text-emerald-400/90 mb-2">Recommended priority</div>
      <div className="flex flex-col gap-2">
        {pack.priorities.map((p: PriorityItem) => (
          <div key={p.rank} className="rounded-lg border border-[var(--line)] bg-[var(--panel-2)] p-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="w-5 h-5 rounded-full bg-gradient-to-br from-cyan-400 to-emerald-400 text-black grid place-items-center mono text-[11px] font-bold shrink-0">
              {p.rank}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium">{p.title}</div>
              <div className="text-[12px] text-[var(--muted)]">
                Expected impact: <span style={{ color: p.impactLevel === "High" ? "var(--good)" : "var(--warn)" }}>{p.impactLevel}</span> · {p.impactLabel}
              </div>
            </div>
            <ActionButton action={p.action} insightId={p.insightId || insight.id} onDone={onAction} />
          </div>
        ))}
      </div>
    </div>
  );
}

function InsightCard({
  insight,
  log,
  onLog,
}: {
  insight: Insight;
  log?: string;
  onLog: (m: string) => void;
}) {
  const [openWhy, setOpenWhy] = useState(false);
  const accent = SEVERITY_COLOR[insight.severity];

  return (
    <article
      className="panel p-4 fade-in"
      style={{ borderLeft: `3px solid ${accent}` }}
    >
      <div className="flex items-start justify-between gap-3 mb-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-lg shrink-0" style={{ color: accent }}>
            {insight.icon}
          </span>
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-[0.14em]" style={{ color: accent }}>
              {KIND_LABEL[insight.kind]} · {insight.title}
            </div>
            <h3 className="font-semibold text-[15px] leading-snug mt-0.5">{insight.headline}</h3>
          </div>
        </div>
      </div>

      {insight.amountRange && (
        <div className="inline-flex items-baseline gap-2 rounded-lg px-3 py-1.5 mb-2" style={{ background: "rgba(52,211,153,.08)", border: "1px solid rgba(52,211,153,.3)" }}>
          <span className="text-[11px] uppercase tracking-wider" style={{ color: "var(--good)" }}>
            {insight.metricLabel ?? "Potential value"}:
          </span>
          <span className="mono text-[14px] font-semibold" style={{ color: "var(--good)" }}>
            {moneyRange(insight.amountRange[0], insight.amountRange[1])}
          </span>
        </div>
      )}

      <p className="text-[13px] text-[var(--muted)] leading-relaxed">{insight.description}</p>

      <div className="flex flex-wrap gap-2 mt-3">
        {insight.actions
          .filter((a) => a.label !== "Why?")
          .map((a, idx) => (
            <ActionButton
              key={a.label + a.kind}
              action={{ ...a, primary: idx === 0 }}
              insightId={insight.id}
              onDone={onLog}
            />
          ))}
        <button
          onClick={() => setOpenWhy((v) => !v)}
          type="button"
          className={`px-3.5 py-1.5 rounded-lg text-[12.5px] font-medium border transition-all ${
            openWhy
              ? "border-purple-400/60 text-purple-300 bg-purple-400/10"
              : "border-purple-400/40 text-purple-300 hover:bg-purple-400/10"
          }`}
        >
          {openWhy ? "Close Investigation" : "Why?"}
        </button>
      </div>

      {openWhy && <WhyPanel insight={insight} onAction={onLog} />}

      {log && (
        <div className="mono text-[12px] mt-3 pt-2 border-t border-dashed border-[var(--line)]" style={{ color: "var(--good)" }}>
          {log}
        </div>
      )}
    </article>
  );
}

export default function PulseView() {
  const [insights, setInsights] = useState<Insight[]>([]);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [actions, setActions] = useState<ActionArtifact[]>([]);
  const [logLines, setLogLines] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [priorityOpen, setPriorityOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/pulse");
    const data = await res.json();
    setInsights(data.insights ?? []);
    setMetrics(data.metrics ?? null);
    setActions(data.actions ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleLog = useCallback(
    (message: string) => {
      setToast(message);
      setTimeout(() => setToast(null), 4200);
      fetch("/api/pulse")
        .then((r) => r.json())
        .then((d) => setActions(d.actions ?? []))
        .catch(() => {});
    },
    []
  );

  const trendTone = (v: number | null | undefined) => ((v ?? 0) >= 0 ? "good" : "bad");
  const signedPct = (v: number | null | undefined) => `${(v ?? 0) >= 0 ? "+" : ""}${(v ?? 0).toFixed(1)}%`;
  const months = metrics?.monthlyRevenue.length ?? 0;

  const kpis = metrics
    ? [
        { label: `Revenue (${months} mo)`, value: `৳${Math.round(metrics.ytdRevenue / 1000)}k`, tone: "neutral" },
        { label: "Revenue trend", value: signedPct(metrics.revenueChangePct), tone: trendTone(metrics.revenueChangePct) },
        { label: "Gone 90+ days", value: String(metrics.inactive90.length), tone: "warn" },
        { label: "Traffic trend", value: signedPct(metrics.trafficChangePct), tone: trendTone(metrics.trafficChangePct) },
        { label: "Ad spend trend", value: signedPct(metrics.adSpendChangePct), tone: trendTone(metrics.adSpendChangePct) },
      ]
    : [];

  const prioritySource = insights.find((i) => i.id === "risk_sales_decline");

  return (
    <div className="max-w-[1000px] mx-auto w-full flex flex-col gap-4 py-5 relative">
      {/* header */}
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-xl font-bold">
            Your business at a <span className="text-cyan-400">glance</span>
          </h1>
          <p className="text-[12px] text-[var(--muted)] mt-0.5">
            PASTYN watches your records, spots what changed, and tells you what to do about it.
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {kpis.map((k) => (
            <div key={k.label} className="panel px-3 py-1.5">
              <div className="text-[9.5px] uppercase tracking-widest text-[var(--muted)]">{k.label}</div>
              <div
                className="mono text-[14px] font-semibold"
                style={{
                  color:
                    k.tone === "bad"
                      ? "var(--bad)"
                      : k.tone === "warn"
                        ? "var(--warn)"
                        : k.tone === "good"
                          ? "var(--good)"
                          : "var(--text)",
                }}
              >
                {k.value}
              </div>
            </div>
          ))}
        </div>
      </div>

      {toast && (
        <div
          className="panel px-4 py-2.5 text-[13px] sticky top-16 z-10 fade-in"
          style={{ borderColor: "rgba(52,211,153,.5)", color: "var(--good)", background: "rgba(52,211,153,.08)" }}
        >
          {toast}
        </div>
      )}

      {loading ? (
        <div className="mono text-[13px] text-[var(--muted)] animate-pulse py-10 text-center">
          Checking sales · customers · inventory · marketing…
        </div>
      ) : (
        <>
          {/* pinned recommended-priority strip for the critical alert */}
          {prioritySource && (
            <section className="panel p-4" style={{ borderColor: "rgba(251,113,133,.45)" }}>
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2">
                  <span style={{ color: "var(--bad)" }}>⚠</span>
                  <div>
                    <div className="font-semibold text-[14px]">{prioritySource.headline}</div>
                    <div className="text-[11.5px] text-[var(--muted)]">Here's what to do first — ranked by expected impact.</div>
                  </div>
                </div>
                <button
                  onClick={() => setPriorityOpen((v) => !v)}
                  type="button"
                  className="px-4 py-1.5 rounded-lg text-[13px] font-semibold border"
                  style={{ borderColor: "var(--bad)", color: "var(--bad)" }}
                >
                  {priorityOpen ? "Hide plan" : "See the plan"}
                </button>
              </div>
              {priorityOpen && (
                <div className="mt-4 fade-in">
                  <WhyPanel insight={prioritySource} onAction={handleLog} />
                </div>
              )}
            </section>
          )}

          <div className="grid md:grid-cols-2 gap-4 items-start">
            {insights.map((i) => (
              <InsightCard
                key={i.id}
                insight={i}
                log={logLines[i.id]}
                onLog={(m) => {
                  setLogLines((prev) => ({ ...prev, [i.id]: m }));
                  handleLog(m);
                }}
              />
            ))}
          </div>

          {actions.length > 0 && (
            <section className="panel p-4">
              <div className="text-[11px] uppercase tracking-[0.14em] text-[var(--muted)] mb-3">
                Actions taken ({actions.length})
              </div>
              <div className="flex flex-col gap-2 max-h-[260px] overflow-y-auto pr-1">
                {[...actions].reverse().slice(0, 12).map((a) => (
                  <div key={a.id} className="text-[12.5px] border-b border-dashed border-[var(--line)] pb-2 last:border-0">
                    <span className="text-emerald-400 mr-2">✓</span>
                    <span className="font-medium">{a.title}</span>
                    <div className="text-[var(--muted)] text-[11.5px] mt-0.5">{a.detail}</div>
                    <div className="mono text-[10px] text-[#4a5a70] mt-0.5">
                      {new Date(a.createdAt).toLocaleString()}
                      {a.assignee ? ` · owner ${a.assignee}` : ""}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
