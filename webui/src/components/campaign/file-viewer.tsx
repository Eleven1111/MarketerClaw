"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ResearchLevel } from "@/lib/task-types";
import { ResearchLevelSelect } from "@/components/research-level-select";
import { WORKFLOW_STEPS, type CampaignFile } from "@/lib/types";
import { parseReviewRubric, extractHeadings, documentMetrics } from "@/lib/rubric";
import { cn, formatBytes, relativeTime } from "@/lib/utils";
import { useWorkspaceUI } from "@/components/layout/app-shell";
import { RubricCard } from "./rubric-card";
import { PosterStudio } from "./poster-studio";

interface FileViewerProps {
  campaignSlug: string;
  stepId: string;
  researchLevel?: ResearchLevel;
  researchLevelLocked?: boolean;
  researchLevelWarning?: string;
  onResearchLevelChange: (level: ResearchLevel) => void;
  files: CampaignFile[];
  refreshToken?: number;
  onActiveFileChange?: (filePath: string | null, content: string | null) => void;
  onFileSaved?: () => void;
  onRunAgentPrompt?: (prompt: string, targetFile?: string) => void;
}

type ViewMode = "doc" | "edit" | "xhs" | "wechat";

interface ComplianceFinding {
  severity: "blocker" | "warning";
  category: string;
  message: string;
  matched?: string;
  line?: number;
}

interface ComplianceReport {
  ok: boolean;
  checks?: { structure: string; claims: string; evidence: string };
  blockerCount: number;
  warningCount: number;
  findings: ComplianceFinding[];
}

function extractTitleAndBody(md: string) {
  const lines = md.split(/\r?\n/);
  const headingLine = lines.find((l) => /^#{1,3}\s+/.test(l.trim()));
  const title = headingLine
    ? headingLine.replace(/^#{1,3}\s+/, "").replace(/\*\*/g, "").trim()
    : "精选内容预览";
  const tags = Array.from(md.matchAll(/#([^\s#.,!?;:，。！？]{2,18})/g))
    .map((m) => `#${m[1]}`)
    .slice(0, 6);
  const cleanedLines = lines
    .filter((l) => !/^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(l)) // drop markdown table separator lines
    .map((l) => {
      const trimmed = l.trim();
      if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
        const cells = trimmed
          .slice(1, -1)
          .split("|")
          .map((c) => c.trim())
          .filter(Boolean);
        return cells.length > 0 ? `• ${cells.join(" · ")}` : "";
      }
      return l.replace(/^#{1,6}\s+/, "").replace(/[*_`>]/g, "");
    });
  const plain = cleanedLines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { title, tags, plain };
}

export function FileViewer({
  campaignSlug,
  stepId,
  researchLevel, researchLevelLocked, researchLevelWarning, onResearchLevelChange,
  files,
  refreshToken = 0,
  onActiveFileChange,
  onFileSaved,
  onRunAgentPrompt,
}: FileViewerProps) {
  const step = WORKFLOW_STEPS.find((s) => s.id === stepId);
  const isCopy = ["copy", "content", "livestream"].includes(stepId);
  const stepFiles = useMemo(
    () => files.filter((f) => f.stepId === stepId),
    [files, stepId]
  );

  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [content, setContentState] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("doc");
  const [loading, setLoadingState] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [error, setErrorState] = useState<string | null>(null);
  const [copiedDoc, setCopiedDoc] = useState(false);
  const [copiedRich, setCopiedRich] = useState(false);

  // Compliance scan state
  const [scanning, setScanning] = useState(false);
  const [compliance, setCompliance] = useState<ComplianceReport | null>(null);
  const preservedComplianceRef = useRef<{ path: string; report: ComplianceReport } | null>(null);
  const pendingSavedPathRef = useRef<string | null>(null);
  const wechatRef = useRef<HTMLDivElement | null>(null);

  // In-place live generation state for empty steps
  const { engineLabel, openEngineSettings } = useWorkspaceUI();
  const [generating, setGenerating] = useState(false);
  const [genElapsed, setGenElapsed] = useState(0);
  const [genStatus, setGenStatus] = useState("");
  const [genLogs, setGenLogs] = useState<string[]>([]);
  const [genOutput, setGenOutput] = useState("");
  const [genError, setGenError] = useState<string | null>(null);
  const genAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!generating) {
      setGenElapsed(0);
      return;
    }
    const start = Date.now();
    const t = setInterval(() => {
      setGenElapsed(Math.floor((Date.now() - start) / 1000));
    }, 500);
    return () => clearInterval(t);
  }, [generating]);

  // Reset inline generation state when switching steps
  useEffect(() => {
    genAbortRef.current?.abort();
    setGenerating(false);
    setGenStatus("");
    setGenLogs([]);
    setGenOutput("");
    setGenError(null);
  }, [stepId, campaignSlug]);

  // Reset view mode & compliance banner only when switching step or campaign
  useEffect(() => {
    setViewMode("doc");
    setCompliance(null);
    preservedComplianceRef.current = null;
    pendingSavedPathRef.current = null;
  }, [stepId, campaignSlug]);

  // Sync selected file whenever stepId or stepFiles changes
  useEffect(() => {
    if (stepFiles.length > 0) {
      setSelectedPath((prev) =>
        (prev && prev === pendingSavedPathRef.current) ||
        (prev && stepFiles.some((f) => f.path === prev))
          ? prev
          : stepFiles[0].path
      );
    } else {
      setSelectedPath(null);
    }
  }, [stepId, stepFiles]);

  const activeFile = useMemo(
    () => stepFiles.find((f) => f.path === selectedPath) ?? stepFiles[0] ?? null,
    [stepFiles, selectedPath]
  );
  const activeFilePath = activeFile?.path ?? null;

  useEffect(() => {
    let stale = false;
    const setContent = (v: string | null) => {
      if (!stale) {
        setContentState(v);
        setDraft(v ?? "");
        onActiveFileChange?.(activeFilePath, v);
      }
    };
    const setError = (v: string | null) => { if (!stale) setErrorState(v); };
    const setLoading = (v: boolean) => { if (!stale) setLoadingState(v); };

    if (!activeFilePath) {
      setContent(null);
      setError(null);
      setLoading(false);
      return () => { stale = true; };
    }
    if (pendingSavedPathRef.current && activeFilePath !== pendingSavedPathRef.current) {
      return () => { stale = true; };
    }
    pendingSavedPathRef.current = null;

    setLoading(true);
    setError(null);
    const normalizedPath = activeFilePath.replace(/^\.drafts\//, "");
    if (preservedComplianceRef.current?.path === normalizedPath) {
      setCompliance(preservedComplianceRef.current.report);
      preservedComplianceRef.current = null;
    } else {
      setCompliance(null);
    }

    fetch(
      `/api/campaigns/${encodeURIComponent(campaignSlug)}?file=${encodeURIComponent(activeFilePath)}`
    )
      .then((r) => {
        if (!r.ok) throw new Error("Not found");
        return r.json();
      })
      .then((data) => {
        if (!stale && normalizedPath === "research.md" && data.researchLevel) onResearchLevelChange(data.researchLevel);
        setContent(data.content ?? null);
      })
      .catch(() => {
        setContent(null);
        setError("文件读取失败");
      })
      .finally(() => setLoading(false));

    return () => { stale = true; };
  }, [campaignSlug, activeFilePath, refreshToken]);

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

  const targetPath = activeFile?.path.replace(/^\.drafts\//, "");
  const handleSave = async (asDraft = true) => {
    if (!activeFile || !targetPath) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/campaigns/${encodeURIComponent(campaignSlug)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file: targetPath, content: draft, draft: asDraft, researchLevel }),
      });
      if (res.ok) {
        const payload = await res.json();
        const decision = asDraft ? null : payload.report?.decision;
        if (decision && !decision.ok && Array.isArray(decision.issues)) {
          const decisionReport: ComplianceReport = {
            ok: true,
            blockerCount: 0,
            warningCount: decision.issues.length,
            findings: decision.issues.map((message: string) => ({
              severity: "warning" as const,
              category: "决策复核 · 暂缓采用",
              message,
            })),
          };
          preservedComplianceRef.current = { path: targetPath, report: decisionReport };
          setCompliance(decisionReport);
        }
        const savedPath = asDraft ? ".drafts/" + targetPath : targetPath;
        pendingSavedPathRef.current = savedPath;
        setContentState(draft);
        setSelectedPath(savedPath);
        onActiveFileChange?.(targetPath, draft);
        onFileSaved?.();
        setSaveToast(asDraft ? "草稿已保存" : decision && !decision.ok
          ? "已保存，暂缓采用。已在下方展开决策复核意见"
          : decision ? "已交付，执行前请人工核实证据和假设" : "校验通过，已交付");
        setTimeout(() => setSaveToast(null), decision && !decision.ok ? 5000 : 2200);
      } else {
        const failure = await res.json();
        setSaveToast(failure.blockers?.map((b: { detail: string }) => b.detail).join(" · ") || failure.error || "未能保存");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRunCompliance = async () => {
    const textToScan = viewMode === "edit" ? draft : content;
    if (!textToScan || !activeFile) return;
    setScanning(true);
    try {
      const res = await fetch("/api/compliance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: textToScan,
          filePath: targetPath,
          campaignSlug,
          researchLevel,
        }),
      });
      if (res.ok) {
        setCompliance((await res.json()) as ComplianceReport);
      } else {
        setCompliance(null);
        setSaveToast((await res.json()).error || "暂时无法检查，请重试");
      }
    } finally {
      setScanning(false);
    }
  };

  const handleDownloadMd = () => {
    if (!content || !activeFile) return;
    const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = activeFile.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleCopyWechatRich = async () => {
    const el = wechatRef.current;
    if (!el || !content) return;
    try {
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        const htmlBlob = new Blob([el.innerHTML], { type: "text/html" });
        const textBlob = new Blob([content], { type: "text/plain" });
        await navigator.clipboard.write([
          new ClipboardItem({ "text/html": htmlBlob, "text/plain": textBlob }),
        ]);
      } else {
        await navigator.clipboard.writeText(content);
      }
      setCopiedRich(true);
      setTimeout(() => setCopiedRich(false), 1800);
    } catch {
      navigator.clipboard?.writeText(content).catch(() => {});
      setCopiedRich(true);
      setTimeout(() => setCopiedRich(false), 1800);
    }
  };

  const handleInlineGenerate = async (targetFile: string) => {
    if (isCopy) {
      onRunAgentPrompt?.(`请根据项目简报和品牌资料，起草完整的「${step?.nameCn}」文案。`, targetFile);
      return;
    }
    if (generating) return;
    genAbortRef.current?.abort();
    const controller = new AbortController();
    genAbortRef.current = controller;

    setGenerating(true);
    setGenError(null);
    setGenOutput("");
    setGenLogs([]);
    setGenStatus("正在读取品牌大脑与战役简报...");

    const promptText = `请基于当前战役简报与品牌档案，为我完成「${step?.nameCn ?? stepId}」环节的完整交付物（目标文件：${targetFile}）。请直接输出可直接落盘的高质量正文内容，不要包含多余寒暄。`;

    let accumulated = "";
    try {
      const res = await fetch("/api/agent/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: promptText,
          campaignSlug,
          skillId: step?.skill,
          targetFile,
          researchLevel,
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const txt = await res.text();
        throw new Error(txt || `请求失败 (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";
        for (const ev of events) {
          const line = ev.trim();
          if (!line.startsWith("data:")) continue;
          try {
            const payload = JSON.parse(line.slice(5).trim()) as {
              type: string;
              text?: string;
              message?: string;
              outputText?: string;
            };
            if (payload.type === "status" && payload.message) {
              setGenStatus(payload.message);
            } else if (payload.type === "log" && payload.message) {
              const firstLine = payload.message.split("\n")[0].trim();
              if (firstLine) {
                setGenStatus(firstLine.slice(0, 80));
                setGenLogs((prev) =>
                  prev[prev.length - 1] === firstLine.slice(0, 100)
                    ? prev
                    : [...prev.slice(-4), firstLine.slice(0, 100)]
                );
              }
            } else if (payload.type === "chunk" && payload.text) {
              accumulated += payload.text;
              setGenOutput(accumulated);
              setGenStatus("正在实时输出正文...");
            } else if (payload.type === "error" && payload.message) {
              setGenError(payload.message);
            } else if (payload.type === "done") {
              const finalContent = (payload.outputText || accumulated).trim();
              if (finalContent) {
                setGenStatus(`生成完成，正在自动保存到 ${targetFile}...`);
                const saveRes = await fetch(
                  `/api/campaigns/${encodeURIComponent(campaignSlug)}`,
                  {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ file: targetFile, content: finalContent, draft: true, researchLevel }),
                  }
                );
                if (saveRes.ok) {
                  setGenStatus(`已保存草稿到 ${targetFile}`);
                  onFileSaved?.();
                } else {
                  setGenOutput(finalContent);
                  setGenError("生成完成，但草稿保存失败，请重试");
                }
              }
            }
          } catch {
            // ignore
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setGenError(err instanceof Error ? err.message : "Agent 执行失败");
      }
    } finally {
      setGenerating(false);
    }
  };

  const levelControl = stepId !== "research" ? null : researchLevelWarning
    ? <p className="text-sm text-vermilion-deep" role="alert">{researchLevelWarning}</p>
    : researchLevel && <ResearchLevelSelect value={researchLevel} locked={researchLevelLocked}
      disabled={saving || loading || scanning || generating} onChange={level => {
        setCompliance(null);
        setSaveToast(null);
        onResearchLevelChange(level);
      }} />;

  // Empty state: 1-click IN-PLACE AI generation with live feedback
  if (!activeFile && !loading) {
    const defaultTarget = step?.file?.endsWith("/")
      ? `${step.file}draft.md`
      : step?.file ?? `${stepId}.md`;

    if (generating || genOutput || genError) {
      return (
        <div className="mx-auto max-w-3xl space-y-4 py-4 animate-fade-in">
          {/* Live Status Banner */}
          <div className="overflow-hidden rounded-2xl border border-obsidian-border bg-obsidian p-5 text-paper-card shadow-obsidian-float">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="relative flex h-3 w-3">
                  {generating && (
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-vermilion opacity-75" />
                  )}
                  <span
                    className={cn(
                      "relative inline-flex h-3 w-3 rounded-full",
                      genError
                        ? "bg-vermilion"
                        : generating
                          ? "bg-vermilion"
                          : "bg-verdigris"
                    )}
                  />
                </span>
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-white/55">
                    {generating
                      ? `AI 正在生成 ${defaultTarget} · 已耗时 ${genElapsed}s`
                      : genError
                        ? "生成中断"
                        : `已完成 · ${defaultTarget}`}
                  </p>
                  <p className="mt-0.5 text-[13.5px] font-medium text-white">
                    {genStatus || `引擎：${engineLabel}`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={openEngineSettings}
                  className="rounded-full border border-white/15 bg-white/5 px-3 py-1 font-mono text-[11px] text-white/75 hover:bg-white/10"
                >
                  {engineLabel}
                </button>
                {generating ? (
                  <button
                    type="button"
                    onClick={() => {
                      genAbortRef.current?.abort();
                      setGenerating(false);
                      setGenStatus("已手动停止生成");
                    }}
                    className="rounded-full bg-vermilion px-3.5 py-1 text-[12px] font-medium text-white hover:bg-vermilion-deep"
                  >
                    停止生成
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleInlineGenerate(defaultTarget)}
                    className="rounded-full bg-vermilion px-3.5 py-1 text-[12px] font-medium text-white hover:bg-vermilion-deep"
                  >
                    重新生成
                  </button>
                )}
              </div>
            </div>

            {/* Real-time CLI / API activity trace */}
            {genLogs.length > 0 && (
              <div className="mt-3.5 rounded-xl bg-white/[0.05] px-3.5 py-2.5 font-mono text-[11px] leading-relaxed text-white/65">
                {genLogs.map((l, idx) => (
                  <div key={idx} className="truncate">
                    › {l}
                  </div>
                ))}
              </div>
            )}
          </div>

          {genError && (
            <div className="rounded-2xl border border-vermilion/30 bg-vermilion-soft px-4 py-3 text-[13px] text-vermilion">
              <p>{genError}</p>
              <button
                type="button"
                onClick={openEngineSettings}
                className="mt-2 rounded-full bg-vermilion px-3 py-1 text-[11.5px] font-medium text-white"
              >
                切换执行引擎 / 检查配置
              </button>
            </div>
          )}

          {/* Live Streaming Canvas */}
          <div className="editorial-card min-h-[300px] px-6 py-7 sm:px-8">
            {genOutput ? (
              <article className="prose-editorial">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{genOutput}</ReactMarkdown>
              </article>
            ) : (
              <div className="flex h-52 flex-col items-center justify-center gap-3 text-center">
                <div className="flex items-center gap-1.5">
                  <span className="h-2 w-2 animate-bounce rounded-full bg-vermilion [animation-delay:-0.2s]" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-vermilion [animation-delay:-0.1s]" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-vermilion" />
                </div>
                <p className="text-[13.5px] font-medium text-ink">
                  正在根据本次可用资料构思「{step?.nameCn ?? stepId}」...
                </p>
                <p className="font-mono text-[11.5px] text-ink-muted">
                  完成后会自动保存为草稿，你可以继续修改
                </p>
              </div>
            )}
          </div>
        </div>
      );
    }

    return (
      <div className="mx-auto max-w-2xl py-14">
        <div className="editorial-card flex flex-col items-center justify-center gap-4 px-8 py-14 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-hairline bg-paper font-mono text-[14px] font-semibold text-vermilion">
            ✦
          </div>
          <div>

            <h3 className="mt-1.5 font-serif text-[25px] font-semibold text-ink">
              {step?.nameCn ?? stepId} 尚未生成
            </h3>
            <p className="mt-1.5 max-w-md text-[13.5px] leading-relaxed text-ink-muted">
              {isCopy ? "AI 会写出 3 种不同风格的完整文案，选中一版后再保存为草稿。" : "AI 会参考项目简报和品牌资料，生成可编辑的草稿。确认后再定稿。"}
              <span className="mt-2 block text-xs">{engineLabel}</span>
            </p>
          </div>
          {levelControl}
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => handleInlineGenerate(defaultTarget)}
              className="btn-vermilion px-5 py-2.5 text-[13px]"
            >
              ✦ {isCopy ? "生成 3 版文案" : `用 AI 起草${step?.nameCn ?? "本环节"}`}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const previewMeta = content ? extractTitleAndBody(content) : null;
  const hasDecisionHold = Boolean(
    compliance?.ok && compliance.findings.some((f) => f.category.includes("暂缓采用"))
  );

  return (
    <div className="mx-auto max-w-4xl space-y-4 animate-fade-in">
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
                <span>{f.draft ? "草稿 · " : ""}{f.name}</span>
                <span className={cn("font-mono text-[10px]", active ? "text-paper-warm/75" : "text-stone-muted")}>
                  {formatBytes(f.size)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {levelControl && <div className="rounded-xl bg-verdigris-soft px-4 py-3">{levelControl}</div>}
      {saveToast && <div role="status" className="text-sm text-ink">{saveToast}</div>}
      {activeFile?.draft && (
        <div className="flex items-center justify-between rounded-xl bg-paper-card p-3 text-sm">
          <span>{step?.nameCn}草稿 · 尚未定稿</span>
          <button className="btn-vermilion" disabled={saving || loading || !content || draft !== content}
            onClick={() => handleSave(false)}>检查并定稿</button>
        </div>
      )}
      {isCopy && activeFile && !isHtml && onRunAgentPrompt && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>{draft !== content ? "请先保存修改再重写" : "重写时保留原稿，采纳后写入草稿。"}</span>
          <button type="button" className="btn-vermilion" disabled={loading || saving || !content || draft !== content}
            onClick={() => onRunAgentPrompt("根据当前原稿，保留事实和核心诉求，重写完整文案。", activeFile.path)}>
            ✦ 重写 3 版
          </button>
        </div>
      )}
      {/* Actionable Studio Toolbar */}
      {activeFile && !isHtml && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-hairline bg-paper-card px-4 py-2.5">
          {/* Segmented View Mode */}
          <div className="flex items-center rounded-full bg-paper-warm p-0.5">
            {(
              [
                { id: "doc", label: "阅读" },
                { id: "edit", label: "直接改稿" },
                { id: "xhs", label: "小红书预览" },
                { id: "wechat", label: "公众号预览" },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setViewMode(m.id)}
                className={cn(
                  "rounded-full px-3 py-1 text-[12px] font-medium transition",
                  viewMode === m.id
                    ? "bg-paper-card text-ink shadow-sm"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Right Quick Tools */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleRunCompliance}
              disabled={scanning || !content}
              className="rounded-full border border-verdigris/30 bg-verdigris-soft px-3 py-1 text-[12px] font-medium text-verdigris transition hover:opacity-90 disabled:opacity-50"
            >
              {scanning ? "体检中..." : "🛡️ 一键合规体检"}
            </button>
            <button
              type="button"
              onClick={handleDownloadMd}
              disabled={!content}
              className="btn-ghost py-1 text-[11.5px]"
            >
              下载原稿
            </button>
            <button
              type="button"
              onClick={() => {
                if (!content) return;
                navigator.clipboard?.writeText(content).catch(() => {});
                setCopiedDoc(true);
                setTimeout(() => setCopiedDoc(false), 1600);
              }}
              className="btn-ghost py-1 text-[11.5px]"
            >
              {copiedDoc ? "已复制 ✓" : "复制原文"}
            </button>
          </div>
        </div>
      )}

      {/* Telemetry Subtitle */}
      {activeFile && !isHtml && (
        <div className="flex flex-wrap items-center gap-2 px-1 font-mono text-[11px] text-ink-muted">
          <span title={activeFile.path} className="font-semibold text-ink">{step?.nameCn ?? activeFile.name}</span>
          {metrics && (
            <>
              <span>·</span>
              <span>约 {metrics.chars.toLocaleString()} 字</span>
              <span>·</span>
              <span>{metrics.readMinutes} 分钟阅读</span>
            </>
          )}
          <span>·</span>
          <span>更新于 {relativeTime(activeFile.updatedAt)}</span>
        </div>
      )}

      {/* Inline Compliance Banner */}
      {compliance && (
        <div
          className={cn(
            "rounded-2xl border p-4 animate-fade-in",
            !compliance.ok
              ? "border-vermilion/30 bg-vermilion-soft/55"
              : hasDecisionHold
                ? "border-ochre/30 bg-ochre-soft/55"
                : "border-verdigris/30 bg-verdigris-soft/55"
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold",
                  !compliance.ok
                    ? "bg-vermilion text-white"
                    : hasDecisionHold
                      ? "bg-ochre text-white"
                      : "bg-verdigris text-white"
                )}
              >
                {!compliance.ok
                  ? `✕ 发现 ${compliance.blockerCount} 处阻断风险`
                  : hasDecisionHold
                    ? "⚠ 决策复核 · 暂缓采用"
                    : "初筛未发现阻断项"}
              </span>
              {compliance.checks && (
                <span className="text-xs text-ink-muted">
                  结构 · {compliance.checks.structure}　宣称 · {compliance.checks.claims}　证据 · {compliance.checks.evidence}
                </span>
              )}
              {compliance.warningCount > 0 && (
                <span className="font-mono text-[11px] text-ochre">
                  另有 {compliance.warningCount} 条待复核提示
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {!compliance.ok && onRunAgentPrompt && activeFile && (
                <button
                  type="button"
                  onClick={() =>
                    onRunAgentPrompt(
                      `请修复当前文档中的所有合规阻断项与禁用词，保持原有结构与卖点，直接输出修改后的完整正文：\n${compliance.findings.map((f) => `- [${f.category}] ${f.message}`).join("\n")}`,
                      activeFile.path
                    )
                  }
                  className="rounded-full bg-vermilion px-3 py-1 text-[11.5px] font-medium text-white hover:bg-vermilion-deep"
                >
                  ✦ 让 AI 一键改写过审
                </button>
              )}
              <button
                type="button"
                onClick={() => setCompliance(null)}
                className="text-[12px] text-ink-muted hover:text-ink"
              >
                ✕
              </button>
            </div>
          </div>

          {compliance.findings.length > 0 && (
            <div className="mt-3 space-y-1.5">
              {compliance.findings.slice(0, 8).map((f, i) => (
                <div
                  key={i}
                  className="rounded-xl bg-paper-card/85 px-3 py-2 text-[12px] text-ink-soft"
                >
                  <span
                    className={cn(
                      "mr-2 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold",
                      f.severity === "blocker"
                        ? "bg-vermilion text-white"
                        : "bg-ochre text-white"
                    )}
                  >
                    {f.category}
                  </span>
                  {f.line && (
                    <span className="mr-1.5 font-mono text-[10.5px] text-ink-faint">
                      L{f.line}
                    </span>
                  )}
                  <span>{f.message}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Content Stage */}
      {loading ? (
        <div className="editorial-card flex h-64 items-center justify-center font-mono text-[12px] text-ink-muted">
          正在加载交付物...
        </div>
      ) : error || content === null ? (
        <div className="editorial-card flex h-64 items-center justify-center text-[13.5px] text-vermilion">
          {error ?? "未能加载内容"}
        </div>
      ) : isHtml && activeFile ? (
        <PosterStudio
          campaignSlug={campaignSlug}
          filePath={activeFile.path}
          htmlContent={content}
          onRequestAiEdit={
            onRunAgentPrompt
              ? (p) => onRunAgentPrompt(p, activeFile.path)
              : undefined
          }
        />
      ) : viewMode === "edit" ? (
        <div className="editorial-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="editorial-label text-vermilion">INLINE EDITOR · ⌘S 快速保存</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setDraft(content);
                  setViewMode("doc");
                }}
                className="btn-ghost py-1 text-[12px]"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => handleSave()}
                disabled={saving}
                className="btn-vermilion py-1 text-[12px]"
              >
                {saving ? "保存中..." : "保存草稿"}
              </button>
            </div>
          </div>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
                e.preventDefault();
                handleSave();
              }
            }}
            rows={26}
            className="w-full rounded-2xl border border-hairline bg-paper p-4 font-mono text-[13px] leading-relaxed text-ink focus:border-ink focus:outline-none"
          />
        </div>
      ) : viewMode === "xhs" && previewMeta ? (
        /* Authentic Mobile Xiaohongshu Card Preview */
        <div className="flex justify-center py-4">
          <div className="w-[375px] overflow-hidden rounded-[38px] border-[8px] border-obsidian bg-white shadow-2xl">
            {/* Phone Status Bar */}
            <div className="flex items-center justify-between bg-white px-6 py-2.5 text-[11px] font-semibold text-neutral-800">
              <span>9:41</span>
              <span className="h-4 w-20 rounded-full bg-obsidian" />
              <span>5G 100%</span>
            </div>
            {/* Cover 3:4 */}
            <div className="flex aspect-[4/3] flex-col justify-between bg-gradient-to-br from-[#1C1A17] via-[#2D2620] to-[#D9411E] p-6 text-white">
              <span className="w-fit rounded-full bg-white/15 px-2.5 py-0.5 font-mono text-[10px] tracking-wider">
                小红书封面预览
              </span>
              <h3 className="font-serif text-[24px] font-bold leading-snug">
                {previewMeta.title}
              </h3>
              <span className="text-[11px] text-white/70">MarketerClaw Studio</span>
            </div>
            {/* Note Body */}
            <div className="max-h-[340px] overflow-y-auto px-4 py-3.5 text-neutral-800">
              <h4 className="text-[15px] font-bold leading-snug text-neutral-900">
                {previewMeta.title}
              </h4>
              <p className="mt-2 whitespace-pre-line text-[13px] leading-relaxed text-neutral-700">
                {previewMeta.plain.slice(0, 650)}
                {previewMeta.plain.length > 650 ? "..." : ""}
              </p>
              {previewMeta.tags.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {previewMeta.tags.map((t) => (
                    <span key={t} className="text-[12px] font-medium text-[#13386C]">
                      {t}
                    </span>
                  ))}
                </div>
              )}
            </div>
            {/* Bottom Action Bar */}
            <div className="flex items-center justify-between border-t border-neutral-100 px-4 py-3 text-[12px] text-neutral-500">
              <span className="rounded-full bg-neutral-100 px-3.5 py-1.5 text-[11.5px] text-neutral-400">
                说点什么...
              </span>
              <div className="flex items-center gap-3.5">
                <span>♡ 1.2k</span>
                <span>☆ 684</span>
                <span>💬 92</span>
              </div>
            </div>
          </div>
        </div>
      ) : viewMode === "wechat" ? (
        /* Authentic Mobile WeChat Official Account Preview + Rich Copy */
        <div className="flex flex-col items-center gap-4 py-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyWechatRich}
              className="btn-vermilion"
            >
              {copiedRich ? "✓ 已复制公众号富文本，去微信后台粘贴" : "一键复制公众号富文本"}
            </button>
          </div>
          <div className="w-full max-w-[430px] overflow-hidden rounded-[34px] border-[8px] border-obsidian bg-white shadow-2xl">
            <div className="border-b border-neutral-100 bg-neutral-50 px-5 py-3 text-center text-[13px] font-semibold text-neutral-800">
              公众号文章真机预览
            </div>
            <div
              ref={wechatRef}
              className="max-h-[620px] overflow-y-auto px-5 py-6 text-[15px] leading-[1.85] text-[#222222]"
            >
              <article className="prose-editorial">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
              </article>
            </div>
          </div>
        </div>
      ) : (
        <div className="editorial-card px-6 py-7 sm:px-10 sm:py-9">
          {rubric && <RubricCard rubric={rubric} />}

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

          <article className="prose-editorial">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
          </article>
        </div>
      )}
    </div>
  );
}
