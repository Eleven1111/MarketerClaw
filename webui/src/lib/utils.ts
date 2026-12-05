import type { StepStatus } from "./types";

export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}

export function statusColor(status: StepStatus): string {
  switch (status) {
    case "done":
      return "text-verdigris bg-verdigris/10 border-verdigris/25";
    case "running":
      return "text-ochre bg-ochre/10 border-ochre/25";
    case "error":
      return "text-vermilion bg-vermilion/10 border-vermilion/25";
    default:
      return "text-stone-muted bg-paper-warm border-hairline";
  }
}

export function statusDot(status: StepStatus): string {
  switch (status) {
    case "done":
      return "bg-verdigris";
    case "running":
      return "bg-ochre animate-pulse";
    case "error":
      return "bg-vermilion";
    default:
      return "bg-hairline-strong";
  }
}

export function statusLabel(status: StepStatus): string {
  switch (status) {
    case "done":
      return "已落盘";
    case "running":
      return "执行中";
    case "error":
      return "需修订";
    default:
      return "待触发";
  }
}

export function relativeTime(dateStr: string): string {
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  if (Number.isNaN(then) || then <= 0) return "未知";
  const diff = Math.max(0, now - then);

  const minute = 60_000;
  const hour = 3_600_000;
  const day = 86_400_000;

  if (diff < minute) return "刚刚";
  if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`;
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`;
  if (diff < day * 30) return `${Math.floor(diff / day)} 天前`;
  return new Date(dateStr).toLocaleDateString("zh-CN");
}

export function slugToName(slug: string): string {
  return slug
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function completionPercent(steps: Record<string, StepStatus>): number {
  const vals = Object.values(steps);
  if (vals.length === 0) return 0;
  const done = vals.filter((s) => s === "done").length;
  return Math.round((done / vals.length) * 100);
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
