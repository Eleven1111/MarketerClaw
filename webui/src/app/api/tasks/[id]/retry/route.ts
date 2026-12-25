import { taskQueue } from "@/lib/task-queue";
import { rejectForeignRequest, missing, type TaskRoute } from "@/lib/task-http";

export function POST(request: Request, { params }: TaskRoute) {
  const rejected = rejectForeignRequest(request);
  if (rejected) return rejected;
  const queue = taskQueue();
  const task = queue.get(params.id);
  if (!task) return missing();
  if (task.status === "running" || task.status === "queued")
    return Response.json({ error: "任务尚未结束" }, { status: 409 });
  return Response.json(queue.create(task, task.id), { status: 202 });
}
