"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { WorkflowPipeline } from "@/components/campaign/workflow-pipeline";
import { FileViewer } from "@/components/campaign/file-viewer";
import { AgentConsole } from "@/components/campaign/agent-console";
import { useAgentStatus } from "@/hooks/use-agent-status";
import { completionPercent, slugToName, relativeTime, cn } from "@/lib/utils";
import type { CampaignDetail, StepStatus } from "@/lib/types";

export default function CampaignPage() {
  const { slug } = useParams<{ slug: string }>();
  const [campaign, setCampaign] = useState<CampaignDetail | null>(null);
  const [activeStep, setActiveStep] = useState<string | null>(null);
  const [showConsole, setShowConsole] = useState(true);
  const agentStatus = useAgentStatus(slug);

  // Refetch whenever the agent logs a new entry so the pipeline follows the run.
  const logCount = agentStatus.log?.length ?? 0;
  useEffect(() => {
    fetch(`/api/campaigns/${encodeURIComponent(slug)}`)
      .then((r) => r.json())
      .then((data) => {
        if (!data.error) setCampaign(data);
      })
      .catch(() => {});
  }, [slug, logCount]);

  const steps: Record<string, StepStatus> = useMemo(
    () => campaign?.steps ?? {},
    [campaign]
  );

  // Smart default: select first "done" step so the user immediately sees real content
  useEffect(() => {
    const entries = Object.entries(steps);
    if (entries.length === 0) return;
    if (activeStep && activeStep in steps) return;
    const firstDone = entries.find(([, st]) => st === "done")?.[0];
    setActiveStep(firstDone ?? entries[0][0]);
  }, [steps, activeStep]);

  const pct = completionPercent(steps);

  return (
    <div className="flex h-[calc(100vh-56px)] flex-col">
      {/* War Room Sub-Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline bg-paper-card/90 px-5 py-3 sm:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/"
            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border border-hairline bg-paper text-ink-muted transition hover:border-hairline-strong hover:text-ink"
            title="返回作战总览"
          >
            <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
          </Link>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="truncate font-serif text-[21px] font-semibold leading-tight text-ink">
                {slugToName(slug)}
              </h1>
              {campaign?.reviewVerdict === "pass" && (
                <span className="rounded-full border border-verdigris/25 bg-verdigris-soft px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-verdigris">
                  {campaign.reviewScore !== null ? `${campaign.reviewScore} · PASS` : "双审 PASS"}
                </span>
              )}
              {campaign?.hasPoster && (
                <span className="rounded-full border border-cobalt/20 bg-cobalt-soft px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-cobalt">
                  HTML 海报
                </span>
              )}
            </div>
            <div className="mt-0.5 flex items-center gap-2 font-mono text-[11px] text-stone-muted">
              <span>campaigns/{slug}</span>
              {campaign && (
                <>
                  <span>·</span>
                  <span>{campaign.files.length} 份交付物</span>
                  <span>·</span>
                  <span>更新于 {relativeTime(campaign.updatedAt)}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right Controls: Progress + Console Toggle */}
        <div className="flex items-center gap-4">
          <div className="hidden items-center gap-2.5 sm:flex">
            <div className="h-1.5 w-28 overflow-hidden rounded-full bg-paper-deep">
              <div
                className={cn(
                  "h-full rounded-full transition-all duration-500",
                  pct === 100 ? "bg-verdigris" : "bg-vermilion"
                )}
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="font-mono text-[11.5px] font-semibold tabular-nums text-ink">
              {pct}%
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowConsole((v) => !v)}
            className={cn(
              "inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[12.5px] font-medium transition",
              showConsole
                ? "border-obsidian bg-obsidian text-paper-card"
                : "border-hairline bg-paper-card text-ink-soft hover:border-hairline-strong"
            )}
          >
            <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            战术控制台
          </button>
        </div>
      </div>

      {/* 3-Pane War Room Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left: Pipeline Rail */}
        <aside className="w-[250px] flex-shrink-0 overflow-y-auto border-r border-hairline bg-paper-card/85 p-4 scrollbar-thin">
          <WorkflowPipeline
            steps={steps}
            files={campaign?.files ?? []}
            activeStep={activeStep}
            onSelectStep={setActiveStep}
          />
        </aside>

        {/* Center: Document Reader / Poster Studio */}
        <section className="flex-1 overflow-y-auto px-6 py-6 sm:px-8 scrollbar-thin">
          {campaign && activeStep ? (
            <FileViewer
              campaignSlug={slug}
              stepId={activeStep}
              files={campaign.files}
            />
          ) : (
            <div className="flex h-64 items-center justify-center font-mono text-[12px] text-ink-muted">
              正在载入战役作战室...
            </div>
          )}
        </section>

        {/* Right: Obsidian Tactical Console */}
        {showConsole && (
          <aside className="hidden w-[340px] flex-shrink-0 border-l border-obsidian-border lg:block">
            <AgentConsole campaignSlug={slug} agentStatus={agentStatus} />
          </aside>
        )}
      </div>
    </div>
  );
}
