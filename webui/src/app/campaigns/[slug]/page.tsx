"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { VideoStudio } from "@/components/dashboard/video-studio";
import { WorkflowPipeline } from "@/components/campaign/workflow-pipeline";
import { FileViewer } from "@/components/campaign/file-viewer";
import { AgentConsole } from "@/components/campaign/agent-console";
import type { ResearchLevel } from "@/lib/task-types";
import { useAgentStatus } from "@/hooks/use-agent-status";
import { completionPercent, relativeTime, cn } from "@/lib/utils";
import { WORKFLOW_STEPS, type CampaignDetail, type StepStatus } from "@/lib/types";

export default function CampaignPage() {
  const { slug } = useParams<{ slug: string }>();
  const [campaign, setCampaign] = useState<CampaignDetail | null>(null);
  const [activeStep, setActiveStep] = useState<string | null>(null);
  const [showVideo, setShowVideo] = useState(false);
  const [showConsole, setShowConsole] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);
  const [selectedLevel, setSelectedLevel] = useState<ResearchLevel>();
  const researchLevel = activeStep === "research"
    ? (campaign?.researchLevelLocked ? campaign.researchLevel : selectedLevel ?? campaign?.researchLevel)
    : undefined;
  useEffect(() => setSelectedLevel(undefined), [slug, activeStep]);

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
    if (activeStep) return;

    const urlStep =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("step")
        : null;
    if (urlStep && WORKFLOW_STEPS.some(step=>step.id===urlStep)) {
      setActiveStep(urlStep);
      return;
    }

    const firstDone = entries.find(([, st]) => st === "done")?.[0];
    setActiveStep(campaign?.resumeStep ?? firstDone ?? entries[0][0]);
  }, [steps, activeStep, campaign?.resumeStep]);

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
    <div className="flex h-[calc(100dvh-56px)] flex-col">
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
                {campaign?.name ?? "正在打开项目…"}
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

              {campaign && (
                <>
                  <span>{campaign.files.length} 份文件</span>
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
        <aside className="hidden md:block w-[220px] flex-shrink-0 overflow-y-auto border-r border-hairline bg-paper-card/85 p-4 scrollbar-thin">
          <WorkflowPipeline
            steps={steps}
            files={campaign?.files ?? []}
            activeStep={activeStep}
            onSelectStep={setActiveStep}
          />
        </aside>

        {/* Center: Editable Studio / Preview / Poster Darkroom */}
        <section className="min-w-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6 scrollbar-thin">
          {campaign && <label className="mb-4 flex items-center gap-3 text-sm md:hidden">
            项目步骤
            <select className="min-w-0 flex-1 rounded-xl border border-hairline bg-paper-card p-2"
              value={activeStep ?? ""} onChange={e=>setActiveStep(e.target.value)}>
              {WORKFLOW_STEPS.map(step=><option key={step.id} value={step.id}>
                {step.nameCn}{campaign.files.some(f=>f.draft && f.stepId===step.id)?" · 草稿":steps[step.id]==="done"?" · 已完成":""}
              </option>)}
            </select>
          </label>}
          {activeStep==="brief" && campaign?.files.length===1 &&
            <div className="mx-auto mb-4 flex max-w-4xl flex-wrap items-center justify-between gap-2 rounded-xl bg-verdigris-soft p-4 text-sm">
              <span>先点「直接改稿」补充目标和受众。确认后就能开始策划。</span>
              <button className="font-medium text-verdigris underline" onClick={()=>setActiveStep("strategy")}>下一步 · 推广策略 →</button>
            </div>}
          {campaign && activeStep === "aigc" && (
            <div className="mx-auto mb-4 flex max-w-4xl flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-paper-card px-4 py-3 text-sm">
              <span>从样本标注、原创脚本到成交复核</span>
              <button className="btn-primary" onClick={() => setShowVideo(true)}>打开短视频研究</button>
            </div>
          )}
          {showVideo && campaign && campaign.slug === slug && (
            <VideoStudio key={slug} campaigns={[campaign]} initialSlug={slug} initial="" close={() => setShowVideo(false)} />
          )}
          {campaign && activeStep ? (
            <FileViewer
              campaignSlug={slug}
              stepId={activeStep}
              researchLevel={researchLevel}
              researchLevelLocked={campaign.researchLevelLocked}
              researchLevelWarning={campaign.researchLevelWarning}
              onResearchLevelChange={setSelectedLevel}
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
              正在打开项目...
            </div>
          )}
        </section>

        {/* Right: Interactive AI Marketing Copilot (responsive overlay on narrow screens, docked on lg+) */}
        {(showConsole || pendingPrompt) && (
          <aside hidden={!showConsole} className="fixed bottom-0 top-14 right-0 z-30 w-[340px] max-w-[90vw] flex-shrink-0 border-l border-obsidian-border shadow-2xl xl:static xl:inset-auto xl:z-auto xl:w-[360px] xl:shadow-none">
            <button type="button" className="absolute right-2 top-14 z-10 rounded-full bg-paper px-3 py-1 text-xs xl:hidden" onClick={()=>setShowConsole(false)}>关闭搭档</button>
            <AgentConsole
              campaignSlug={slug}
              agentStatus={agentStatus}
              activeStep={activeStep}
              activeFilePath={activeFilePath}
              researchLevel={researchLevel}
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
