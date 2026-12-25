import { NextRequest } from "next/server";
import { rejectForeignRequest } from "@/lib/task-http";
import { prepareRun, type RunRequestBody } from "@/lib/agent-runner";

export const dynamic = "force-dynamic";

function sendSse(controller: ReadableStreamDefaultController, payload: Record<string, unknown>) {
  const encoder = new TextEncoder();
  controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
}

export async function POST(request: NextRequest) {
  const rejected = rejectForeignRequest(request, { requireJson: true });
  if (rejected) return rejected;
  const body = (await request.json()) as RunRequestBody;
  if (!body.prompt || !body.prompt.trim()) {
    return new Response(JSON.stringify({ error: "prompt 不能为空" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  let run;
  try {
    run = prepareRun(body);
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "无法读取资料" }, { status: 400 });
  }

  const stream = new ReadableStream({
    async start(controller) {
      try {
        await run(event => sendSse(controller, event), request.signal);
      } catch (err) {
        sendSse(controller, {
          type: "error",
          message: err instanceof Error ? err.message : "Agent 执行失败",
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
