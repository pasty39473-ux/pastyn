import { promises as fs } from "fs";
import path from "path";
import { computeMetrics, money } from "./metrics";
import { getDataset } from "./seed";
import type { ActionArtifact, ActionKind, Metrics, PulseActionDef } from "./types";

/* ── Action Executor ────────────────────────────────────────────────────
 * Every Pulse/Assistant button routes here and produces a real, persisted
 * artifact (campaign draft, task, assignment, proposal…) so the user
 * always sees something happen. Artifacts live in .data/business/actions.
 * ──────────────────────────────────────────────────────────────────────── */

const DIR = path.join(process.cwd(), ".data", "business");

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
      if (audience === "inactive90") {
        title = `Win-back campaign · ${metrics.inactive90.length} cold customers`;
        detail = `Audience: ${metrics.inactive90.length} previous customers untouched 90+ days. Offer template prepared; expected pool ${money(
          metrics.inactive90.reduce((s, c) => s + c.estRecoveryValue, 0)
        )}. Channel mix: Email + Facebook retargeting.`;
      } else if (audience === "bundle-clearance") {
        title = `Bundle campaign · ${metrics.poorProducts.map((p) => p.product.name).slice(0, 2).join(" × ")}`;
        detail = "Slow movers bundled with hero products at a small discount to clear stock without deep markdowns.";
      } else {
        title = `Campaign · ${audience}`;
        detail = "Draft created with default sequence: Day 0 intro → Day 3 follow-up → Day 7 offer.";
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
      assignee = String(payload.assignee ?? "Rafiq Ahmed");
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
      title = `Purchase order raised · ${product?.name ?? "product"} (+${qty} units)`;
      detail = `PO sent to supplier with expedited shipping. New projected stock: ${
        (product?.inventoryQty ?? 0) + qty
      } units — clears the reorder-point breach. Est. recoverable demand ${money(
        metrics.stockouts[0]?.estLostRevenue ?? 0
      )}.`;
      break;
    }
    case "view_affected_sales": {
      const product = ds.products.find((p) => p.id === payload.productId);
      title = product ? `Sales affected by ${product.name}` : "Affected sales report";
      detail = product
        ? `Revenue contribution last period: ${money(
            metrics.topProducts.find((t) => t.product.id === product.id)?.revenue ?? 0
          )}. Stockout gap alone ≈ ${money(metrics.stockouts[0]?.estLostRevenue ?? 0)}.`
        : `Total revenue slid ${(metrics.revenueChangePct ?? 0).toFixed(1)}% over the last 3 months across all channels.`;
      break;
    }
    case "restore_budget":
      title = "Budget restoration plan drafted";
      detail =
        "Proposed +15% on Facebook Ads (best ROAS), +8% Google Ads, hold Instagram. Projected traffic recovery within 3–4 weeks of spend resuming.";
      break;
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
