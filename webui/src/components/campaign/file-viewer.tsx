"use client";

import { useEffect, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { WORKFLOW_STEPS, type CampaignFile } from "@/lib/types";
import { parseReviewRubric, extractHeadings, documentMetrics } from "@/lib/rubric";
import { cn, formatBytes, relativeTime } from "@/lib/utils";
import { RubricCard } from "./rubric-card";
import { PosterStudio } from "./poster-studio";

interface FileViewerProps {
  campaignSlug: string;
  stepId: string;
  files: CampaignFile[];
}

export function FileViewer({ campaignSlug, stepId, files }: FileViewerProps) {
  const step = WORKFLOW_STEPS.find((s) => s.id === stepId);
  const stepFiles = useMemo(
    () => files.filter((f) => f.stepId === stepId),
    [files, stepId]
  );

  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [content, setContentState] = useState<string | null>(null);
  const [loading, setLoadingState] = useState(false);
  const [error, setErrorState] = useState<string | null>(null);
  const [copiedDoc, setCopiedDoc] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  // Sync selected file whenever stepId or stepFiles changes
  useEffect(() => {
    if (stepFiles.length > 0) {
      setSelectedPath((prev) =>
        prev && stepFiles.some((f) => f.path === prev) ? prev : stepFiles[0].path
      );
    } else {
      setSelectedPath(null);
    }
  }, [stepId, stepFiles]);

  const activeFile = useMemo(
    () => stepFiles.find((f) => f.path === selectedPath) ?? stepFiles[0] ?? null,
    [stepFiles, selectedPath]
  );

  useEffect(() => {
    let stale = false;
    const setContent = (v: string | null) => { if (!stale) setContentState(v); };
    const setError = (v: string | null) => { if (!stale) setErrorState(v); };
    const setLoading = (v: boolean) => { if (!stale) setLoadingState(v); };

    if (!activeFile) {
      setContent(null);
      setError(null);
      setLoading(false);
      return () => { stale = true; };
    }

    setLoading(true);
    setError(null);

    fetch(
      `/api/campaigns/${encodeURIComponent(campaignSlug)}?file=${encodeURIComponent(activeFile.path)}`
    )
      .then((r) => {
        if (!r.ok) throw new Error("Not found");
        return r.json();
      })
      .then((data) => setContent(data.content ?? null))
      .catch(() => {
        setContent(null);
        setError("文件读取失败");
      })
      .finally(() => setLoading(false));

    return () => { stale = true; };
  }, [campaignSlug, activeFile]);

  const isHtml = Boolean(activeFile?.path.toLowerCase().endsWith(".html"));
  const rubric = useMemo(
    () => (content && !isHtml && stepId === "review" ? parseReviewRubric(content) : null),
    [content, isHtml, stepId]
  );
  const headings = useMemo(
    () => (content && !isHtml ? extractHeadings(content) : []),
    [content, isHtml]
  );
  const metrics = useMemo(
    () => (content && !isHtml ? documentMetrics(content) : null),
    [content, isHtml]
  );

  // Empty state: step has not produced files yet
  if (!activeFile && !loading) {
    const invokeCmd = step ? `/${step.skill}` : `/mc-cmo`;
    return (
      <div className="mx-auto max-w-2xl py-16">
        <div className="editorial-card flex flex-col items-center justify-center gap-4 px-8 py-14 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-hairline bg-paper font-mono text-[14px] font-semibold text-vermilion">
            /{step?.name.slice(0, 2).toUpperCase() ?? "MC"}
          </div>
          <div>
            <p className="editorial-label">PENDING DELIVERABLE</p>
            <h3 className="mt-1.5 font-serif text-[24px] font-semibold text-ink">
              {step?.nameCn ?? stepId} 尚未落盘
            </h3>
            <p className="mt-1.5 text-[13.5px] text-ink-muted">
              在终端或对话中触发对应技能后，产物（<code className="font-mono text-ink">{step?.file ?? `${stepId}.md`}</code>）将自动同步至此作战室。
            </p>
          </div>
          <div className="mt-2 flex items-center gap-2 rounded-full border border-hairline bg-paper px-4 py-2">
            <code className="font-mono text-[12.5px] font-medium text-vermilion">
              {invokeCmd}
            </code>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(invokeCmd).catch(() => {});
                setCopiedCmd(true);
                setTimeout(() => setCopiedCmd(false), 1500);
              }}
              className="rounded-full bg-ink px-3 py-1 text-[11px] font-medium text-paper-card transition hover:bg-ink-soft"
            >
              {copiedCmd ? "已复制 ✓" : "复制技能指令"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5 animate-fade-in">
      {/* Multi-file Switcher Bar */}
      {stepFiles.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-hairline pb-3">
          <span className="editorial-label mr-1">DELIVERABLES ({stepFiles.length})</span>
          {stepFiles.map((f) => {
            const active = activeFile?.path === f.path;
            return (
              <button
                key={f.path}
                type="button"
                onClick={() => setSelectedPath(f.path)}
                className={cn(
                  "flex items-center gap-2 rounded-full border px-3.5 py-1 text-[12px] font-medium transition",
                  active
                    ? "border-ink bg-ink text-paper-card"
                    : "border-hairline bg-paper-card text-ink-soft hover:border-hairline-strong hover:text-ink"
                )}
              >
                <span>{f.name}</span>
                <span className={cn("font-mono text-[10px]", active ? "text-paper-warm/75" : "text-stone-muted")}>
                  {formatBytes(f.size)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Document Telemetry Strip */}
      {activeFile && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-paper-card px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2.5 font-mono text-[11.5px] text-ink-muted">
            <span className="font-semibold text-ink">{activeFile.path}</span>
            <span className="text-hairline-strong">·</span>
            <span>{formatBytes(activeFile.size)}</span>
            {metrics && (
              <>
                <span className="text-hairline-strong">·</span>
                <span>约 {metrics.chars.toLocaleString()} 字</span>
                <span className="text-hairline-strong">·</span>
                <span>{metrics.readMinutes} 分钟阅读</span>
              </>
            )}
            <span className="text-hairline-strong">·</span>
            <span>更新于 {relativeTime(activeFile.updatedAt)}</span>
          </div>

          {!isHtml && content && (
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(content).catch(() => {});
                setCopiedDoc(true);
                setTimeout(() => setCopiedDoc(false), 1600);
              }}
              className="btn-ghost py-1 text-[11.5px]"
            >
              {copiedDoc ? "已复制 Markdown ✓" : "复制原文"}
            </button>
          )}
        </div>
      )}

      {/* Loading / Error / Content */}
      {loading ? (
        <div className="editorial-card flex h-64 items-center justify-center font-mono text-[12px] text-ink-muted">
          正在加载交付物...
        </div>
      ) : error || !content ? (
        <div className="editorial-card flex h-64 items-center justify-center text-[13.5px] text-vermilion">
          {error ?? "未能加载内容"}
        </div>
      ) : isHtml && activeFile ? (
        <PosterStudio
          campaignSlug={campaignSlug}
          filePath={activeFile.path}
          htmlContent={content}
        />
      ) : (
        <div className="editorial-card px-6 py-7 sm:px-10 sm:py-9">
          {/* Structured Review Rubric Seal */}
          {rubric && <RubricCard rubric={rubric} />}

          {/* Compact Outline Strip for Long Documents */}
          {headings.length >= 3 && (
            <div className="mb-6 rounded-xl border border-hairline bg-paper/70 px-4 py-3">
              <p className="editorial-label mb-2">文档脉络</p>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                {headings.slice(0, 8).map((h, i) => (
                  <span
                    key={`${h.id}-${i}`}
                    className="text-[12px] text-ink-muted"
                  >
                    <span className="mr-1 font-mono text-[10px] text-stone-muted">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    {h.text}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Editorial Markdown Render */}
          <article className="prose-editorial">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
          </article>
        </div>
      )}
    </div>
  );
}
