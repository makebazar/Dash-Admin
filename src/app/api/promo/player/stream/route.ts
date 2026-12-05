import { NextResponse } from "next/server";
import { listenChannel } from "@/lib/pg-listen";
import { cookies } from "next/headers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const cookieStore = await cookies();
  const playerId = cookieStore.get("promo_player_id")?.value;
  const activeClubId = cookieStore.get("promo_active_club_id")?.value;

  if (!playerId || !activeClubId) {
    return new Response("Unauthorized", { status: 401 });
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
            `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`,
          ),
        );
      };

      const setupListener = async () => {
        try {
          unlisten = await listenChannel("promo_queue_updates", (payload) => {
          const msg = { payload }
            if (!msg.payload) return;
            // When promo_queue_updates is triggered for this club
            if (msg.payload === String(activeClubId)) {
              sendEvent("update", { ts: Date.now() });
            }
          })
          if (closed) unlisten?.()
          sendEvent("ready", { ok: true });
        } catch (e) {
          console.error("Player SSE Setup Error:", e);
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
