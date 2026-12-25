import { snapshots, type TaskRoute } from "@/lib/task-http";

export const dynamic = "force-dynamic";

export function GET(request: Request, { params }: TaskRoute) {
  return snapshots(request, params.id);
}
