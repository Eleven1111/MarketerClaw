import { taskQueue } from "@/lib/task-queue";
import { missing, type TaskRoute } from "@/lib/task-http";

export const dynamic = "force-dynamic";

export function GET(_: Request, { params }: TaskRoute) {
  const task = taskQueue().get(params.id);
  return task ? Response.json(task) : missing();
}
