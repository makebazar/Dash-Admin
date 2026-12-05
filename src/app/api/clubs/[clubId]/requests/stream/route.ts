import { NextResponse } from "next/server";
import { listenChannel } from "@/lib/pg-listen";
import { requireClubApiAccess } from "@/lib/club-api-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  const { clubId } = await params;
  await requireClubApiAccess(clubId);

  const encoder = new TextEncoder();
  let closed = false;
  let unlisten: (() => void) | null = null
  let pingTimer: NodeJS.Timeout | null = null;

  const stream = new ReadableStream({
    start(controller) {
      const sendEvent = (event: string, payload: unknown) => {
        if (closed) return;
        controller.enqueue(
          encoder.encode(
            `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`,
          ),
        );
      };

      const setupListener = async () => {
        try {
          unlisten = await listenChannel("employee_requests_updates", (payload) => {
          const msg = { payload }
            if (!msg.payload) return;
            if (msg.payload === clubId) {
              sendEvent("update", { ts: Date.now() });
            }
          })
          if (closed) unlisten?.()
          sendEvent("ready", { ok: true });
        } catch {
          sendEvent("ready", { ok: false });
        }
      };

      setupListener();
      pingTimer = setInterval(() => {
        if (!closed) sendEvent("ping", { ts: Date.now() });
      }, 15000);
    },
    async cancel() {
      closed = true;
      if (pingTimer) clearInterval(pingTimer);
      unlisten?.()
      unlisten = null
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
