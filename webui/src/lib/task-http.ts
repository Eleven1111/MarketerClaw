import { taskQueue } from "./task-queue";

export type TaskRoute = { params: { id: string } };
export const missing = () => Response.json({ error: "任务不存在" }, { status: 404 });

// Local task mutations can start a CLI or spend API credits.
export function foreignOrigin(request: Request) {
  const origin = request.headers?.get?.("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== request.headers.get("host");
  } catch {
    return true;
  }
}

export function rejectForeignRequest(request: Request, { requireJson = false } = {}): Response | null {
  if (foreignOrigin(request)) {
    return Response.json({ error: "不允许跨站请求" }, { status: 403 });
  }
  if (requireJson && request.headers?.get) {
    const contentType = request.headers.get("content-type") ?? "";
    if (!/^application\/json\b/i.test(contentType.trim())) {
      return Response.json({ error: "仅支持 application/json 请求" }, { status: 415 });
    }
  }
  return null;
}

export function snapshots(request: Request, id?: string) {
  const queue = taskQueue();
  if (id && !queue.get(id)) return missing();
  const encoder = new TextEncoder();
  let dispose: () => void;
  const stream = new ReadableStream({
    start(controller) {
      const send = (data: string) => {
        try {
          controller.enqueue(encoder.encode(data));
        } catch {
          dispose();
        }
      };
      const snapshot = () => {
        const value = id ? queue.get(id) : queue.list();
        send(`data: ${JSON.stringify(value)}\n\n`);
        if (id && !["queued", "running"].includes(queue.get(id)!.status)) dispose();
      };
      const unsubscribe = queue.subscribe((changed, outputOnly) => {
        if (id ? changed === id : !outputOnly) snapshot();
      });
      const heartbeat = setInterval(() => send(": heartbeat\n\n"), 15000);
      dispose = () => {
        unsubscribe();
        clearInterval(heartbeat);
        request.signal.removeEventListener("abort", dispose);
        try { controller.close(); } catch { /* Already disconnected. */ }
      };
      if (request.signal.aborted) return dispose();
      request.signal.addEventListener("abort", dispose, { once: true });
      snapshot();
    },
    cancel() { dispose(); },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
