import { NextResponse } from "next/server";
import { buildGraph, discoveries, ensurePrimed, inspectEntity } from "@/lib/business/graph";
import { getDataset } from "@/lib/business/seed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/graph            → full context graph + auto-discoveries
 * GET /api/graph?entity=id  → one entity's neighborhood
 */
export async function GET(req: Request) {
  try {
    await ensurePrimed();
    const entity = new URL(req.url).searchParams.get("entity");

    if (entity) {
      const detail = inspectEntity(entity);
      if (!detail) return NextResponse.json({ error: "Entity not found" }, { status: 404 });
      return NextResponse.json(detail);
    }

    const ds = await getDataset();
    const graph = buildGraph(ds);
    // Keep the default view readable: all products/employees/channels/segments,
    // but only a sample of customers.
    const customerIds = new Set(ds.customers.slice(0, 24).map((c) => c.id));
    const nodes = graph.nodes.filter((n) => n.type !== "customer" || customerIds.has(n.id));
    const nodeIds = new Set(nodes.map((n) => n.id));
    const edges = graph.edges.filter(
      (e) =>
        nodeIds.has(e.from) &&
        nodeIds.has(e.to) &&
        !(e.rel === "contacted_by" && !customerIds.has(e.from)) &&
        e.rel !== "reached_via"
    );
    return NextResponse.json({ nodes, edges, discoveries: discoveries() });
  } catch (err) {
    console.error("[graph] failed:", err);
    return NextResponse.json({ error: "Graph failed" }, { status: 500 });
  }
}
