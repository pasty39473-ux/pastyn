import { getDataset, isSqlMode } from "./seed";
import { computeMetrics, money } from "./metrics";
import type { BizDataset } from "./types";

/* ── Business Context Graph ─────────────────────────────────────────────
 * Entities and typed relationships instead of isolated tables:
 *   customer ─bought→ product          customer ─contacted_by→ employee
 *   customer ─belongs_to→ segment      order ─via→ channel
 *   product ─generates→ revenue        product ─affected_by→ inventory
 * The graph lets PASTYN connect dots across hops (sales drop → product →
 * low inventory + high demand) that plain per-table queries would miss.
 * ──────────────────────────────────────────────────────────────────────── */

export type NodeType = "product" | "customer" | "employee" | "channel" | "segment";

export interface GraphNode {
  id: string;
  type: NodeType;
  label: string;
  meta?: Record<string, string | number>;
}

export interface GraphEdge {
  from: string;
  to: string;
  rel: string;
  weight?: number;
}

export interface GraphBundle {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

/** Stable id for a channel label (handles names like "COD+Credit"). */
const channelId = (channel: string) => `ch_${channel.replace(/[^a-zA-Z0-9]+/g, "_")}`;

export function buildGraph(ds: BizDataset): GraphBundle {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];

  for (const p of ds.products)
    nodes.push({
      id: p.id,
      type: "product",
      label: p.name,
      meta: {
        price: p.price,
        inventory: p.inventoryQty,
        reorderPoint: p.reorderPoint,
        stockoutDays: p.stockoutDaysLastMonth,
      },
    });
  for (const c of ds.customers) nodes.push({ id: c.id, type: "customer", label: c.name });
  for (const e of ds.employees) nodes.push({ id: e.id, type: "employee", label: e.name, meta: { role: e.role } });

  /* Channels and segments are derived from the dataset — never a demo list —
   * otherwise edges point at nodes that don't exist. */
  const channels = [
    ...new Set([
      ...ds.customers.map((c) => c.preferredChannel),
      ...ds.marketingSpend.map((x) => x.channel),
    ]),
  ].filter(Boolean);
  for (const ch of channels) nodes.push({ id: channelId(ch), type: "channel", label: ch });

  const segments = [...new Set(ds.customers.map((c) => c.segment))];
  for (const s of segments)
    nodes.push({ id: `seg_${s}`, type: "segment", label: s[0].toUpperCase() + s.slice(1) });

  for (const c of ds.customers) {
    edges.push({ from: c.id, to: `seg_${c.segment}`, rel: "belongs_to" });
    edges.push({ from: c.id, to: c.assignedEmployeeId, rel: "contacted_by" });
    edges.push({
      from: c.id,
      to: channelId(c.preferredChannel),
      rel: "reached_via",
    });
  }
  for (const o of ds.orders)
    edges.push({ from: o.customerId, to: o.productId, rel: "bought", weight: o.revenue });

  return { nodes, edges };
}

export interface EntityDetail {
  node: GraphNode;
  neighbors: { node: GraphNode; rel: string; detail?: string }[];
  summary: string;
}

export function inspectEntity(id: string): EntityDetail | null {
  const ds = sync();
  const graph = buildGraph(ds);
  const node = graph.nodes.find((x) => x.id === id);
  if (!node) return null;

  const metrics = computeMetrics(ds);
  const neighbors: EntityDetail["neighbors"] = [];

  if (node.type === "product") {
    const product = ds.products.find((p) => p.id === id)!;
    const buyers = ds.customers.filter((c) =>
      ds.orders.some((o) => o.customerId === c.id && o.productId === id)
    );
    const revenue = metrics.topProducts.find((t) => t.product.id === id)?.revenue ?? 0;
    for (const b of buyers.slice(0, 40))
      neighbors.push({
        node: { id: b.id, type: "customer", label: b.name },
        rel: "bought_by",
        detail: `${b.segment} · via ${b.preferredChannel}`,
      });
    neighbors.push({
      node: { id: `inv_${id}`, type: "channel", label: `Inventory: ${product.inventoryQty} units` },
      rel: "affected_by",
      detail:
        product.inventoryQty <= product.reorderPoint
          ? `LOW — below reorder point ${product.reorderPoint}`
          : `healthy vs reorder point ${product.reorderPoint}`,
    });
    neighbors.push({
      node: { id: `rev_${id}`, type: "channel", label: money(revenue) },
      rel: "generates",
      detail: `${metrics.monthlyOrders.length}-month cumulative revenue`,
    });
    const empSet = new Map<string, number>();
    for (const b of buyers) empSet.set(b.assignedEmployeeId, (empSet.get(b.assignedEmployeeId) ?? 0) + 1);
    for (const [eid, cnt] of [...empSet.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)) {
      const emp = ds.employees.find((e) => e.id === eid)!;
      neighbors.push({ node: { id: eid, type: "employee", label: emp.name }, rel: "sold_via", detail: `${cnt} customers` });
    }
    return {
      node,
      neighbors,
      summary: `${product.name} (${product.category}) · ${money(product.price)} · ${
        buyers.length
      } distinct buyers · inventory ${product.inventoryQty}/${product.reorderPoint}${
        product.stockoutDaysLastMonth ? ` · ⚠ ${product.stockoutDaysLastMonth} days stocked out last month` : ""
      }`,
    };
  }

  if (node.type === "customer") {
    const cust = ds.customers.find((c) => c.id === id)!;
    const theirOrders = ds.orders.filter((o) => o.customerId === id);
    const spent = theirOrders.reduce((s, o) => s + o.revenue, 0);
    const productsBought = [...new Set(theirOrders.map((o) => o.productId))]
      .map((pid) => ds.products.find((p) => p.id === pid)!)
      .filter(Boolean);
    const emp = ds.employees.find((e) => e.id === cust.assignedEmployeeId)!;
    for (const p of productsBought)
      neighbors.push({ node: { id: p.id, type: "product", label: p.name }, rel: "bought" });
    neighbors.push({ node: { id: emp.id, type: "employee", label: emp.name }, rel: "contacted_by", detail: emp.role });
    neighbors.push({ node: { id: `seg_${cust.segment}`, type: "segment", label: cust.segment }, rel: "belongs_to" });
    return {
      node,
      neighbors,
      summary: `${cust.name} · segment ${cust.segment} · lifetime value ${money(spent)} · last contact ${new Date(
        cust.lastContactedAt
      ).toLocaleDateString()} · channel ${cust.preferredChannel}`,
    };
  }

  // employee / channel / segment: aggregate views
  if (node.type === "employee") {
    const custs = ds.customers.filter((c) => c.assignedEmployeeId === id);
    for (const c of custs.slice(0, 30))
      neighbors.push({
        node: { id: c.id, type: "customer", label: c.name },
        rel: "manages",
        detail: `${c.segment} · LTV ${money(ds.orders.filter((o) => o.customerId === c.id).reduce((s, o) => s + o.revenue, 0))}`,
      });
    const emp = ds.employees.find((e) => e.id === id)!;
    return { node, neighbors, summary: `${emp.name} · ${emp.role} · owns ${custs.length} customer relationships` };
  }

  if (node.type === "segment") {
    const seg = id.replace("seg_", "");
    const custs = ds.customers.filter((c) => c.segment === seg);
    for (const c of custs.slice(0, 30))
      neighbors.push({ node: { id: c.id, type: "customer", label: c.name }, rel: "contains" });
    return { node, neighbors, summary: `${custs.length} customers in "${seg}" segment` };
  }

  if (node.type === "channel") {
    const label = node.label;
    const custs = ds.customers.filter((c) => c.preferredChannel === label);
    const orderCount = ds.orders.filter((o) => o.channel === label).length;
    const spend = ds.marketingSpend
      .filter((x) => x.channel === label)
      .reduce((s, x) => s + x.spend, 0);
    for (const c of custs.slice(0, 30))
      neighbors.push({
        node: { id: c.id, type: "customer", label: c.name },
        rel: "reached_via",
        detail: `${c.segment} · LTV ${money(
          ds.orders.filter((o) => o.customerId === c.id).reduce((s, o) => s + o.revenue, 0)
        )}`,
      });
    return {
      node,
      neighbors,
      summary: `${label} channel · ${custs.length} customers prefer it · ${orderCount} orders recorded${
        spend ? ` · ${money(spend)} tracked spend` : ""
      }`,
    };
  }

  return { node, neighbors, summary: `${node.label}` };
}

/** Synchronous accessor after first load (routes await getDataset first). */
let memo: BizDataset | null = null;
export function primeSync(ds: BizDataset) {
  memo = ds;
}
function sync(): BizDataset {
  if (!memo) throw new Error("Dataset not primed");
  return memo;
}
export async function ensurePrimed() {
  if (!memo) primeSync(await getDataset());
}

/* Curated multi-hop discoveries the detectors found through the graph. */
export function discoveries(): { path: string; finding: string }[] {
  const ds = sync();
  const m = computeMetrics(ds);
  const out: { path: string; finding: string }[] = [];

  // Stockout discovery
  const stockout = m.stockouts[0];
  if (stockout) {
    const rank = m.topProducts.findIndex((t) => t.product.id === stockout.product.id) + 1;
    out.push({
      path: `Sales dropped → ${stockout.product.name} → Low Inventory + High Demand`,
      finding: `${stockout.product.name}${rank > 0 ? ` (revenue rank #${rank})` : ""} sold out for ${
        stockout.product.stockoutDaysLastMonth
      } days last month while demand stayed high. Estimated lost revenue ${money(
        stockout.estLostRevenue
      )}. Restocking converts existing demand back into sales fastest.`,
    });
  }

  // Inactive customers discovery
  if (m.inactive90.length > 0) {
    const inactiveWord = isSqlMode() ? "had no order in 90+ days" : "have had no contact in 90+ days";
    const segmentNames = [...new Set(ds.customers.map((c) => c.segment))].join(" / ");
    out.push({
      path: "Returning customers ↓ → cold contacts → inactive90 segment",
      finding: `${m.inactive90.length} previous customers worth ${money(
        m.inactive90.reduce((s, c) => s + c.estRecoveryValue, 0)
      )} in potential recovery ${inactiveWord} — they sit across your ${segmentNames} segments.`,
    });
  }

  // Revenue decline discovery
  if ((m.revenueChangePct ?? 0) < -1) {
    out.push({
      path: "Revenue trend → monthly performance comparison",
      finding: `Revenue is down ${Math.abs(m.revenueChangePct ?? 0).toFixed(1)}% over the last 3 months. Top products: ${m.topProducts.slice(0, 2).map((t) => t.product.name).join(", ")}.`,
    });
  }

  // Depot/territory discovery (SQL mode specific)
  if (isSqlMode()) {
    out.push({
      path: "Multi-depot distribution → territory performance",
      finding: `${ds.profile.name} operates across multiple depots. ${ds.customers.length} active customers generate ${money(m.ytdRevenue)} over ${m.monthlyRevenue.length} months. Top product: ${m.topProducts[0]?.product.name ?? "N/A"}.`,
    });
  }

  // Traffic/marketing discovery
  if (m.trafficChangePct != null && Math.abs(m.trafficChangePct) > 2) {
    const down = m.trafficChangePct < 0;
    out.push({
      path: down ? "Ad spend ↓ → traffic ↓ → new-customer inflow ↓" : "Ad spend → traffic ↑ → new-customer inflow ↑",
      finding: down
        ? `Marketing budget cuts coincide with ${Math.abs(m.trafficChangePct).toFixed(0)}% lower site traffic; fewer new buyers are entering the top of the funnel.`
        : `Site traffic is up ${m.trafficChangePct.toFixed(0)}% over the period — more new buyers are entering the top of the funnel.`,
    });
  }

  return out;
}
