export type TaskStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled" | "interrupted";
export type TaskScenario = "custom" | "copy" | "poster";
export type ResearchLevel = "quick" | "standard" | "deep" | "exhaustive";

export interface TaskInput {
  prompt: string;
  copyVariants?: boolean;
  rewrite?: { original: string; feedback: string };
  topic: string;
  scenario: TaskScenario;
  platform?: string;
  skillId?: string;
  mode?: "landing" | "alternatives" | "video-research";
  researchLevel?: ResearchLevel;
  slug?: string;
  file?: string;
}

export interface TaskSummary extends Omit<TaskInput, "prompt" | "rewrite"> {
  id: string;
  status: TaskStatus;
  engine: "cli" | "api";
  provider?: string;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  updatedAt: string;
  message: string;
  error?: string;
  retryOf?: string;
}

export interface TaskDetail extends TaskSummary {
  rewrite?: TaskInput["rewrite"];
  prompt: string;
  output: string;
  logs: string[];
}
