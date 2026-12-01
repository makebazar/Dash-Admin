import { NextResponse } from "next/server";
import {
  ChatAccessError,
  getChatMemberContext,
  subscribeChatEvents,
} from "@/lib/chat-server";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  let ctx;
  try {
    const { clubId } = await params;
    ctx = await getChatMemberContext(clubId);
  } catch (err) {
    if (err instanceof ChatAccessError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;

      const send = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };

      send(`:${" ".repeat(2048)}\nevent: ready\ndata: ${JSON.stringify({ clubId: ctx.clubId })}\n\n`);

      const unsubscribe = subscribeChatEvents(ctx.clubId, (event) => {
        send(`data: ${JSON.stringify(event)}\n\n`);
      });

      const heartbeat = setInterval(() => {
        send(`event: ping\ndata: {}\n\n`);
      }, 15000);

      request.signal.addEventListener("abort", () => {
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
