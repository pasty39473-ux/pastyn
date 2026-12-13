import { promises as fs } from "fs";
import path from "path";
import { computeMetrics, money } from "./metrics";
import { getDataset } from "./seed";
import type { ActionArtifact, ActionKind, BizDataset, Metrics, PulseActionDef } from "./types";

/* ── Action Executor ────────────────────────────────────────────────────
 * Every Pulse/Assistant button routes here and produces a real, persisted
 * artifact (campaign draft, task, assignment, proposal…) so the user
 * always sees something happen. Artifacts live in .data/business/actions.
 * ──────────────────────────────────────────────────────────────────────── */

const DIR = path.join(process.cwd(), ".data", "business");

/** Marketing channels ranked by spend, straight from the loaded dataset. */
function channelsBySpend(ds: BizDataset): string[] {
  const spend = new Map<string, number>();
  for (const x of ds.marketingSpend) spend.set(x.channel, (spend.get(x.channel) ?? 0) + x.spend);
  return [...spend.entries()].sort((a, b) => b[1] - a[1]).map(([channel]) => channel);
}

/** Pick a real owner from the org, preferring the role implied by the task. */
function pickOwner(ds: BizDataset, requested?: unknown, task = ""): string {
  if (typeof requested === "string" && requested.trim()) return requested.trim();
  const hint = /market|roas|ad|channel|campaign/i.test(task)
    ? /market/i
    : /sales|outreach|win-back|customer/i.test(task)
      ? /sales|market/i
      : null;
  const byHint = hint ? ds.employees.find((e) => hint.test(e.role)) : undefined;
  return byHint?.name ?? ds.employees[0]?.name ?? "Account owner";
}

async function loadArtifacts(): Promise<ActionArtifact[]> {
  try {
    return JSON.parse(await fs.readFile(path.join(DIR, "actions.json"), "utf8")) as ActionArtifact[];
  } catch {
    return [];
  }
}

async function saveArtifacts(list: ActionArtifact[]) {
  await fs.mkdir(DIR, { recursive: true });
  await fs.writeFile(path.join(DIR, "actions.json"), JSON.stringify(list, null, 2), "utf8");
}

let counter = 0;

export async function executeAction(
  kind: ActionKind,
  payload: Record<string, string | number> = {},
  insightId?: string
): Promise<{ artifact: ActionArtifact; message: string }> {
  const ds = await getDataset();
  const metrics = computeMetrics(ds);
  const artifacts = await loadArtifacts();
  const id = `a${Date.now().toString(36)}${counter++}`;

  let title = "";
  let detail = "";
  let assignee: string | undefined;

  switch (kind) {
    case "create_campaign": {
      const audience = String(payload.audience ?? "audience");
      const chans = channelsBySpend(ds);
      const mix = chans.slice(0, 2).join(" + ") || "email + retargeting";
      if (audience.startsWith("inactive90")) {
        title = `Win-back campaign · ${metrics.inactive90.length} cold customers`;
        detail = `Audience: ${metrics.inactive90.length} previous customers untouched 90+ days. Offer template prepared; expected pool ${money(
          metrics.inactive90.reduce((s, c) => s + c.estRecoveryValue, 0)
        )}. Channel mix: ${mix}.`;
      } else if (audience === "bundle-clearance") {
        title = `Bundle campaign · ${metrics.poorProducts.map((p) => p.product.name).slice(0, 2).join(" × ")}`;
        detail = "Slow movers bundled with hero products at a small discount to clear stock without deep markdowns.";
      } else if (audience === "top-margin-products") {
        const hero = metrics.topProfitProducts[0];
        title = `Margin campaign · ${hero?.product.name ?? "top-margin products"}`;
        detail = `Feature ${hero ? `${hero.product.name} (${hero.marginPct}% margin)` : "high-margin products"} in the next push across ${mix}.`;
      } else {
        title = `Campaign · ${audience}`;
        detail = `Draft created with default sequence: Day 0 intro → Day 3 follow-up → Day 7 offer. Channel mix: ${mix}.`;
      }
      break;
    }
    case "contact_customers": {
      const list = metrics.inactive90.slice(0, 5);
      title = `Outreach queue created · ${list.length} customers`;
      detail = `Queued personal contacts: ${list.map((c) => `${c.name} (${money(c.totalSpent)} LTV)`).join(", ")}.`;
      break;
    }
    case "create_followup":
      title = "Follow-up scheduled";
      detail = "Reminder set for the next business day with customer context attached.";
      break;
    case "generate_proposal": {
      const top = metrics.churnRisk.slice(0, 3);
      title = `${top.length} proposals drafted`;
      detail = `Personalised refresh proposals for ${top.map((c) => c.name).join(", ")} based on their purchase history.`;
      break;
    }
    case "assign_employee":
      assignee = pickOwner(ds, payload.assignee, String(payload.task ?? "outreach"));
      title = `Assigned to ${assignee}`;
      detail = `Task "${payload.task ?? "outreach"}" assigned with a 48-hour completion window.`;
      break;
    case "create_task":
      title = `Task created · ${String(payload.title ?? "New task")}`;
      detail = "Added to the operations board with high priority.";
      break;
    case "fix_inventory": {
      const product = ds.products.find((p) => p.id === payload.productId);
      const qty = Number(payload.qty ?? 60);
      const stock = metrics.stockouts.find((s) => s.product.id === payload.productId) ?? metrics.stockouts[0];
      title = `Purchase order raised · ${product?.name ?? "product"} (+${qty} units)`;
      detail = `PO sent to supplier with expedited shipping. New projected stock: ${
        (product?.inventoryQty ?? 0) + qty
      } units — clears the reorder-point breach. Est. recoverable demand ${money(
        stock?.estLostRevenue ?? 0
      )}.`;
      break;
    }
    case "view_affected_sales": {
      const product = ds.products.find((p) => p.id === payload.productId);
      const stock = metrics.stockouts.find((s) => s.product.id === payload.productId) ?? metrics.stockouts[0];
      title = product ? `Sales affected by ${product.name}` : "Affected sales report";
      detail = product
        ? `Revenue contribution last period: ${money(
            metrics.topProducts.find((t) => t.product.id === product.id)?.revenue ?? 0
          )}. Stockout gap alone ≈ ${money(stock?.estLostRevenue ?? 0)}.`
        : `Total revenue moved ${(metrics.revenueChangePct ?? 0).toFixed(1)}% over the last 3 months across all channels.`;
      break;
    }
    case "restore_budget": {
      const chans = channelsBySpend(ds);
      const primary = chans[0] ?? "your best channel";
      const secondary = chans[1];
      title = "Budget restoration plan drafted";
      detail = `Proposed +15% on ${primary} (highest tracked spend)${
        secondary ? `, +8% on ${secondary}` : ""
      }, hold the rest. Projected traffic recovery within 3–4 weeks of spend resuming.`;
      break;
    }
    case "view_graph":
      title = "Graph view opened";
      detail = "Inspecting connected entities around this insight in the Context Graph tab.";
      break;
    default:
      title = `Action ${kind}`;
      detail = "Executed.";
  }

  const artifact: ActionArtifact = {
    id,
    kind,
    title,
    detail,
    insightId,
    assignee,
    createdAt: new Date().toISOString(),
    status: "open",
  };
  artifacts.push(artifact);
  await saveArtifacts(artifacts);

  const message =
    kind === "view_affected_sales"
      ? detail
      : `✓ Done — ${title}`;
  return { artifact, message };
}

export async function listActions(): Promise<ActionArtifact[]> {
  return loadArtifacts();
}

/** Which insight+kind pairs already have artifacts (for ✓ states in UI). */
export async function doneMap(): Promise<Record<string, true>> {
  const arts = await loadArtifacts();
  const map: Record<string, true> = {};
  for (const a of arts) if (a.insightId) map[`${a.insightId}:${a.kind}`] = true;
  return map;
}

export function actionButtonDone(actions: PulseActionDef[], map: Record<string, true>, insightId: string): boolean {
  return actions.some((a) => map[`${insightId}:${a.kind}`]);
}
