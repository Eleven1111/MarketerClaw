import { taskQueue } from "@/lib/task-queue";
import { rejectForeignRequest, missing, type TaskRoute } from "@/lib/task-http";

export function POST(request: Request, { params }: TaskRoute) {
  const rejected = rejectForeignRequest(request);
  if (rejected) return rejected;
  const queue = taskQueue();
  const task = queue.get(params.id);
  if (!task) return missing();
  if (!queue.cancel(task)) return Response.json({ error: "任务已经结束" }, { status: 409 });
  return Response.json(task);
}
