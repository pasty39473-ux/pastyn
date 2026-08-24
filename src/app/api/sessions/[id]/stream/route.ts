import { runPhase2 } from "@/lib/orchestrator";
import type { StreamEvent } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/sessions/[id]/stream — SOLUTION WORKFLOW over Server-Sent Events.
 * Streams every Orchestrator decision live: research → analysis →
 * simulation → generation ⇄ verification → final plan.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (event: StreamEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          closed = true;
        }
      };

      try {
        await runPhase2(id, send);
      } catch (err) {
        console.error(`[stream ${id}] pipeline failed:`, err);
        send({ t: "error", message: err instanceof Error ? err.message : "Pipeline failure" });
      } finally {
        send({ t: "done" });
        closed = true;
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
