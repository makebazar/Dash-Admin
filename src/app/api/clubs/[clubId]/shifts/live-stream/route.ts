import { syncSmartShellShifts } from "@/lib/smartshell/shift-sync";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  const { clubId } = await params;
  const encoder = new TextEncoder();

  let interval: NodeJS.Timeout | null = null;
  let closed = false;

  const stream = new ReadableStream({
    async start(controller) {
      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (interval) {
          clearInterval(interval);
          interval = null;
        }
        try {
          controller.close();
        } catch {
          // Controller already closed
        }
      };

      request.signal.addEventListener("abort", cleanup);

      let lastFingerprint = "";

      const runSync = async () => {
        if (closed) return;
        try {
          const result = await syncSmartShellShifts(clubId);
          if (closed) return;

          // Вычисление фингерпринта для отправки только изменившихся данных
          const fingerprint = JSON.stringify({
            synced: result.synced,
            shiftId: result.activeShift?.id || null,
            created: result.activeShift?.created_at || null,
            finished: result.activeShift?.finished_at || null,
            cash: result.activeShift?.money?.sum?.cash || 0,
            card: result.activeShift?.money?.sum?.card || 0,
            total: result.activeShift?.money?.sum?.total || 0,
            paymentsCount: Array.isArray(result.activeShift?.payments) ? result.activeShift.payments.length : 0,
            dbShiftId: result.dbShiftId || null,
            message: result.message || "",
          });

          if (fingerprint !== lastFingerprint) {
            lastFingerprint = fingerprint;
            const eventData = `data: ${JSON.stringify(result)}\n\n`;
            try {
              controller.enqueue(encoder.encode(eventData));
            } catch {
              cleanup();
            }
          }
        } catch (error: any) {
          if (!closed) console.error("SSE Sync Error:", error);
        }
      };

      // Первичная синхронизация при подключении клиента
      await runSync();
      if (closed) return;

      // Живая проверка смены каждые 10 секунд
      interval = setInterval(() => {
        if (closed) {
          cleanup();
          return;
        }
        void runSync();
      }, 10000);
    },
    cancel() {
      closed = true;
      if (interval) {
        clearInterval(interval);
        interval = null;
      }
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
