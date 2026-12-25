import { rejectForeignRequest } from "@/lib/task-http";
import { taskQueue } from "@/lib/task-queue";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(taskQueue().list());
}

export async function POST(request: Request) {
  const rejected = rejectForeignRequest(request, { requireJson: true });
  if (rejected) return rejected;
  try {
    const task = taskQueue().create(await request.json());
    return Response.json(task, { status: 202 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "任务创建失败" }, { status: 400 });
  }
}
