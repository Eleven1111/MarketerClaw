"use client";

import type { ReviewRubric } from "@/lib/rubric";
import { cn } from "@/lib/utils";

interface RubricCardProps {
  rubric: ReviewRubric;
}

export function RubricCard({ rubric }: RubricCardProps) {
  const isPass = rubric.verdict === "pass";
  const score = rubric.weightedTotal ?? 0;
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (Math.min(100, Math.max(0, score)) / 100) * circumference;

  return (
    <div className="mb-6 overflow-hidden rounded-2xl border border-hairline bg-paper p-5 sm:p-6">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        {/* Left: Radial Score Gauge + Verdict Stamp */}
        <div className="flex items-center gap-5">
          {rubric.weightedTotal !== null && (
            <div className="relative flex h-[86px] w-[86px] flex-shrink-0 items-center justify-center">
              <svg className="h-full w-full -rotate-90" viewBox="0 0 80 80">
                <circle
                  cx="40"
                  cy="40"
                  r={radius}
                  fill="none"
                  stroke="#E4DFD4"
                  strokeWidth="6"
                />
                <circle
                  cx="40"
                  cy="40"
                  r={radius}
                  fill="none"
                  stroke={isPass ? "#1B7A56" : "#D9411E"}
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  className="transition-all duration-700 ease-out"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-serif text-[26px] font-semibold leading-none tabular-nums text-ink">
                  {score}
                </span>
                <span className="font-mono text-[9px] uppercase tracking-wider text-stone-muted">
                  / 100
                </span>
              </div>
            </div>
          )}

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="editorial-label">MC-REVIEW · 评审意见</span>
              {rubric.fileName && (
                <span className="rounded bg-paper-warm px-1.5 py-0.5 font-mono text-[10.5px] text-ink-muted">
                  {rubric.fileName}
                </span>
              )}
            </div>
            <div className="mt-2 flex items-center gap-3">
              <span
                className={cn(
                  "animate-stamp-in inline-flex items-center gap-1.5 rounded-lg border-2 px-3 py-0.5 font-mono text-[13px] font-bold uppercase tracking-widest",
                  isPass
                    ? "border-verdigris text-verdigris bg-verdigris-soft/70"
                    : "border-vermilion text-vermilion bg-vermilion-soft/70"
                )}
              >
                {isPass ? "✓ PASS" : rubric.verdict === "unknown" ? "结论未识别" : rubric.verdict.toUpperCase()}
              </span>
              {rubric.compliance && (
                <span className="text-[12.5px] font-medium text-ink-soft">
                  合规评语：
                  <span className={isPass ? "text-verdigris font-semibold" : "text-vermilion font-semibold"}>
                    {rubric.compliance === "pass" || rubric.compliance === "通过" ? "通过" : rubric.compliance}
                  </span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right: Individual Dimension Bars */}
        {rubric.dimensions.length > 0 && (
          <div className="min-w-[230px] flex-1 max-w-sm space-y-2.5 border-t border-hairline pt-4 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
            {rubric.dimensions.map((dim) => (
              <div key={dim.label} className="space-y-1">
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="font-medium text-ink-soft">{dim.label}</span>
                  <span className="font-mono font-semibold tabular-nums text-ink">
                    {dim.score}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-paper-deep">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all duration-700",
                      dim.score >= 80
                        ? "bg-verdigris"
                        : dim.score >= 65
                          ? "bg-ochre"
                          : "bg-vermilion"
                    )}
                    style={{ width: `${dim.score}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
