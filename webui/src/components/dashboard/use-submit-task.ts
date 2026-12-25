"use client";

import { useState } from "react";
import { useWorkspaceUI } from "@/components/layout/app-shell";
import type { TaskInput } from "@/lib/task-types";

export function useSubmitTask() {
  const { notifyTaskSubmitted } = useWorkspaceUI();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function submit(input: TaskInput) {
    if (submitting) return false;
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const task = await response.json();
      if (!response.ok) throw new Error(task.error || "任务提交失败");
      notifyTaskSubmitted(task);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "无法连接后台服务");
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  return { submit, submitting, error };
}
