import { listenChannel } from "@/lib/pg-listen";
import { cookies } from "next/headers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ matchId: string }> }
) {
  const { matchId } = await params;
  const parsedMatchId = parseInt(matchId);
  if (isNaN(parsedMatchId)) {
    return new Response("Invalid match ID", { status: 400 });
  }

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
            `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`
          )
        );
      };

      const setupListener = async () => {
        try {
          unlisten = await listenChannel("match_lobby_updates", (payload) => {
          const msg = { payload }
            if (!msg.payload) return;
            // Notify if update pertains to THIS match
            if (msg.payload === String(parsedMatchId)) {
              sendEvent("update", { ts: Date.now() });
            }
          })
          if (closed) unlisten?.()
          
          // Send initial event
          sendEvent("ready", { ok: true });
        } catch (e) {
          console.error("Match SSE Setup Error:", e);
          sendEvent("ready", { ok: false });
        }
      };

      setupListener();

      // Regular ping to keep connection alive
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
