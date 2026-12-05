"use client";

import Link from "next/link";
import type { CampaignMeta } from "@/lib/types";
import { WORKFLOW_STEPS } from "@/lib/types";
import { completionPercent, relativeTime, slugToName, cn } from "@/lib/utils";

interface CampaignCardProps {
  campaign: CampaignMeta;
  index: number;
}

export function CampaignCard({ campaign, index }: CampaignCardProps) {
  const pct = completionPercent(campaign.steps);
  const doneCount = Object.values(campaign.steps).filter((s) => s === "done").length;
  const totalCount = Object.values(campaign.steps).length;
  const isRunning = Object.values(campaign.steps).some((s) => s === "running");
  const reviewPassed = campaign.reviewVerdict === "pass";

  return (
    <Link
      href={`/campaigns/${campaign.slug}`}
      className="group block animate-reveal-up"
      style={{ animationDelay: `${Math.min(index * 45, 280)}ms` }}
    >
      <article className="editorial-card-interactive relative flex h-full flex-col justify-between overflow-hidden p-5">
        {/* Top subtle accent bar on hover */}
        <div className="absolute inset-x-0 top-0 h-[2.5px] bg-gradient-to-r from-vermilion via-vermilion/60 to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100" />

        <div>
          {/* Meta Strip */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10.5px] font-medium text-stone-muted">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="text-hairline-strong">·</span>
              <span className="font-mono text-[11px] text-ink-muted">
                {relativeTime(campaign.updatedAt)}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {campaign.hasPoster && (
                <span className="rounded-full border border-cobalt/20 bg-cobalt-soft px-2 py-0.5 font-mono text-[10px] font-medium text-cobalt">
                  HTML 海报
                </span>
              )}
              {reviewPassed && (
                <span className="rounded-full border border-verdigris/25 bg-verdigris-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-verdigris">
                  {campaign.reviewScore !== null ? `${campaign.reviewScore} · PASS` : "双审 PASS"}
                </span>
              )}
              {isRunning && (
                <span className="inline-flex items-center gap-1 rounded-full border border-ochre/25 bg-ochre-soft px-2 py-0.5 font-mono text-[10px] font-medium text-ochre">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ochre" />
                  RUN
                </span>
              )}
            </div>
          </div>

          {/* Title & Slug */}
          <div className="mt-3">
            <h3 className="font-serif text-[21px] font-semibold leading-snug tracking-tight text-ink transition-colors group-hover:text-vermilion">
              {slugToName(campaign.slug)}
            </h3>
            <p className="mt-0.5 truncate font-mono text-[11px] text-stone-muted">
              campaigns/{campaign.slug}
            </p>
          </div>

          {/* Real Excerpt */}
          {campaign.excerpt && (
            <p className="mt-3 line-clamp-2 text-[13px] leading-relaxed text-ink-muted">
              {campaign.excerpt}
            </p>
          )}
        </div>

        {/* Bottom Telemetry */}
        <div className="mt-5 space-y-3 border-t border-hairline/80 pt-3.5">
          {/* Platforms + File Count */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1">
              {campaign.platforms.length > 0 ? (
                campaign.platforms.map((p) => (
                  <span
                    key={p}
                    className="rounded-md border border-hairline bg-paper px-2 py-0.5 text-[11px] font-medium text-ink-soft"
                  >
                    {p}
                  </span>
                ))
              ) : (
                <span className="font-mono text-[11px] text-stone-muted">
                  {campaign.fileCount} 份交付物
                </span>
              )}
            </div>
            <span className="flex-shrink-0 font-mono text-[11px] font-medium tabular-nums text-ink-muted">
              {doneCount}/{totalCount} 步 · {pct}%
            </span>
          </div>

          {/* Segmented Step Bar */}
          <div className="flex gap-1">
            {Object.entries(campaign.steps).map(([stepId, status]) => {
              const stepMeta = WORKFLOW_STEPS.find((s) => s.id === stepId);
              return (
                <div
                  key={stepId}
                  title={`${stepMeta?.nameCn ?? stepId} (${status})`}
                  className={cn(
                    "h-1.5 flex-1 rounded-full transition-colors",
                    status === "done"
                      ? "bg-verdigris"
                      : status === "running"
                        ? "bg-ochre animate-pulse"
                        : status === "error"
                          ? "bg-vermilion"
                          : "bg-paper-deep"
                  )}
                />
              );
            })}
          </div>
        </div>
      </article>
    </Link>
  );
}
