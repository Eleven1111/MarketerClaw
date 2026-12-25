"use client";

import { useState } from "react";
import { WORKFLOW_STEPS, type CampaignFile, type StepStatus } from "@/lib/types";
import { cn, statusLabel } from "@/lib/utils";

interface WorkflowPipelineProps {
  steps: Record<string, StepStatus>;
  files: CampaignFile[];
  activeStep: string | null;
  onSelectStep: (stepId: string) => void;
}

export function WorkflowPipeline({
  steps,
  files,
  activeStep,
  onSelectStep,
}: WorkflowPipelineProps) {
  const [showAllNodes, setShowAllNodes] = useState(false);

  const visibleSteps = showAllNodes
    ? WORKFLOW_STEPS
    : WORKFLOW_STEPS.filter((step) => step.id in steps || step.id === activeStep);

  const doneCount = Object.values(steps).filter((s) => s === "done").length;

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="mb-3 flex items-center justify-between px-1">
        <div>
          <p className="editorial-label">项目步骤</p>
          <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
            已完成 {doneCount} / {Object.keys(steps).length}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAllNodes((v) => !v)}
          className="rounded-full border border-hairline bg-paper px-2.5 py-0.5 font-mono text-[10px] font-medium text-ink-muted transition hover:border-hairline-strong hover:text-ink"
        >
          {showAllNodes ? "仅当前" : "全部步骤"}
        </button>
      </div>

      {/* Step List */}
      <div className="space-y-1">
        {visibleSteps.map((step, idx) => {
          const status: StepStatus = steps[step.id] ?? "pending";
          const isActive = activeStep === step.id;
          const isLast = idx === visibleSteps.length - 1;
          const stepFiles = files.filter((f) => f.stepId === step.id);

          return (
            <div key={step.id} className="relative">
              {/* Vertical Rail */}
              {!isLast && (
                <div
                  className={cn(
                    "absolute left-[18px] top-[34px] h-[calc(100%-10px)] w-px",
                    status === "done" ? "bg-verdigris/45" : "bg-hairline"
                  )}
                />
              )}

              <button
                type="button"
                onClick={() => onSelectStep(step.id)}
                className={cn(
                  "group relative flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-all",
                  isActive
                    ? "bg-ink text-paper-card shadow-sm"
                    : "hover:bg-paper-warm/80",
                  status === "pending" && !isActive && "opacity-65 hover:opacity-100"
                )}
              >
                {/* Status Node */}
                <div
                  className={cn(
                    "relative z-10 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border font-mono text-[10px] font-semibold transition-colors",
                    isActive
                      ? "border-vermilion bg-vermilion text-white"
                      : status === "done"
                        ? "border-verdigris/40 bg-verdigris-soft text-verdigris"
                        : status === "running"
                          ? "border-ochre/40 bg-ochre-soft text-ochre"
                          : status === "error"
                            ? "border-vermilion/40 bg-vermilion-soft text-vermilion"
                            : "border-hairline-strong bg-paper text-stone-muted"
                  )}
                >
                  {status === "done" ? "✓" : String(idx + 1).padStart(2, "0")}
                </div>

                {/* Label & Meta */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      className={cn(
                        "truncate text-[13px] font-medium",
                        isActive ? "text-paper-card" : "text-ink"
                      )}
                    >
                      {step.nameCn}
                    </span>
                    {stepFiles.length > 0 && (
                      <span
                        className={cn(
                          "rounded px-1.5 py-0.5 font-mono text-[9.5px] font-medium",
                          isActive
                            ? "bg-white/15 text-paper-card"
                            : "bg-paper-warm text-ink-muted"
                        )}
                      >
                        {stepFiles.length}
                      </span>
                    )}
                  </div>

                  <div className="mt-0.5 flex items-center gap-1.5">
                    <span
                      className={cn(
                        "font-mono text-[10px]",
                        isActive ? "text-paper-warm/75" : "text-stone-muted"
                      )}
                    >
                      {stepFiles.some(f=>f.draft) ? "有草稿" : status === "pending" ? "待开始" : "项目文件"}
                    </span>
                    {status !== "pending" && (
                      <span
                        className={cn(
                          "text-[10px]",
                          isActive
                            ? "text-[#7CE8BE]"
                            : status === "done"
                              ? "text-verdigris"
                              : status === "running"
                                ? "text-ochre"
                                : "text-vermilion"
                        )}
                      >
                        · {status === "done" ? "已完成" : statusLabel(status)}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
