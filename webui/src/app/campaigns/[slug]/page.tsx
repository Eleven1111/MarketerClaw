"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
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
  const [refreshToken, setRefreshToken] = useState(0);

  // Shared context between FileViewer and AI Copilot
  const [activeFilePath, setActiveFilePath] = useState<string | null>(null);
  const [activeFileContent, setActiveFileContent] = useState<string | null>(null);
  const [pendingPrompt, setPendingPrompt] = useState<{
    id: number;
    prompt: string;
    targetFile?: string;
  } | null>(null);

  const agentStatus = useAgentStatus(slug);
  const logCount = agentStatus.log?.length ?? 0;

  const fetchCampaign = useCallback(() => {
    fetch(`/api/campaigns/${encodeURIComponent(slug)}`)
      .then((r) => r.json())
      .then((data) => {
        if (!data.error) setCampaign(data);
      })
      .catch(() => {});
  }, [slug]);

  useEffect(() => {
    fetchCampaign();
  }, [fetchCampaign, logCount, refreshToken]);

  const steps: Record<string, StepStatus> = useMemo(
    () => campaign?.steps ?? {},
    [campaign]
  );

  // Respect ?step=<id> from Launchpad Next Best Action, else pick first done step
  useEffect(() => {
    const entries = Object.entries(steps);
    if (entries.length === 0) return;
    if (activeStep && activeStep in steps) return;

    const urlStep =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("step")
        : null;
    if (urlStep && urlStep in steps) {
      setActiveStep(urlStep);
      return;
    }

    const firstDone = entries.find(([, st]) => st === "done")?.[0];
    setActiveStep(firstDone ?? entries[0][0]);
  }, [steps, activeStep]);

  const handleRunAgentPrompt = useCallback((prompt: string, targetFile?: string) => {
    setShowConsole(true);
    setPendingPrompt({ id: Date.now(), prompt, targetFile });
  }, []);

  const handleDiskUpdated = useCallback(() => {
    setRefreshToken((n) => n + 1);
  }, []);

  const pct = completionPercent(steps);
  const isPass = campaign?.reviewVerdict?.toUpperCase() === "PASS";

  return (
    <div className="flex h-[calc(100vh-56px)] flex-col">
      {/* War Room Sub-Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline bg-paper-card/90 px-5 py-3 sm:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/"
            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border border-hairline bg-paper text-ink-muted transition hover:border-hairline-strong hover:text-ink"
            title="返回工作台"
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
              {isPass && (
                <span className="rounded-full border border-verdigris/25 bg-verdigris-soft px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-verdigris">
                  {campaign?.reviewScore !== null ? `${campaign?.reviewScore} · PASS` : "双审 PASS"}
                </span>
              )}
              {campaign?.hasPoster && (
                <span className="rounded-full border border-ochre/25 bg-ochre-soft px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-ochre">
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

        {/* Right Controls: Progress + Copilot Toggle */}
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
            <span>✦</span>
            AI 营销搭档
          </button>
        </div>
      </div>

      {/* 3-Pane Studio Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left: Pipeline Rail */}
        <aside className="w-[240px] flex-shrink-0 overflow-y-auto border-r border-hairline bg-paper-card/85 p-4 scrollbar-thin">
          <WorkflowPipeline
            steps={steps}
            files={campaign?.files ?? []}
            activeStep={activeStep}
            onSelectStep={setActiveStep}
          />
        </aside>

        {/* Center: Editable Studio / Preview / Poster Darkroom */}
        <section className="flex-1 overflow-y-auto px-6 py-6 sm:px-8 scrollbar-thin">
          {campaign && activeStep ? (
            <FileViewer
              campaignSlug={slug}
              stepId={activeStep}
              files={campaign.files}
              refreshToken={refreshToken}
              onActiveFileChange={(p, c) => {
                setActiveFilePath(p);
                setActiveFileContent(c);
              }}
              onFileSaved={handleDiskUpdated}
              onRunAgentPrompt={handleRunAgentPrompt}
            />
          ) : (
            <div className="flex h-64 items-center justify-center font-mono text-[12px] text-ink-muted">
              正在载入战役工作室...
            </div>
          )}
        </section>

        {/* Right: Interactive AI Marketing Copilot (responsive overlay on narrow screens, docked on lg+) */}
        {showConsole && (
          <aside className="fixed inset-y-14 right-0 z-30 w-[340px] max-w-[90vw] flex-shrink-0 border-l border-obsidian-border shadow-2xl lg:static lg:inset-auto lg:z-auto lg:w-[360px] lg:shadow-none">
            <AgentConsole
              campaignSlug={slug}
              agentStatus={agentStatus}
              activeStep={activeStep}
              activeFilePath={activeFilePath}
              activeFileContent={activeFileContent}
              pendingPrompt={pendingPrompt}
              onAppliedToDisk={handleDiskUpdated}
            />
          </aside>
        )}
      </div>
    </div>
  );
}
