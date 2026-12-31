"use client";

import { useEffect, useRef, useState } from "react";
import type { ResearchLevel } from "@/lib/task-types";
import { WORKFLOW_STEPS, type AgentStatus } from "@/lib/types";
import { copyPrompt, parseCopies } from "@/lib/copy-variants";
import { cn } from "@/lib/utils";
import { useWorkspaceUI } from "@/components/layout/app-shell";

interface CopilotMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  targetFile?: string;
  researchLevel?: ResearchLevel;
  applied?: boolean;
  request?: string;
  original?: string;
  copies?: ReturnType<typeof parseCopies>;
  engine?: string;
}

interface AgentConsoleProps {
  campaignSlug: string;
  agentStatus: AgentStatus;
  activeStep: string | null;
  researchLevel?: ResearchLevel;
  activeFilePath: string | null;
  activeFileContent: string | null;
  pendingPrompt?: { id: number; prompt: string; targetFile?: string } | null;
  onAppliedToDisk?: () => void;
}

const QUICK_CHIPS = [
  "把开头改得更有钩子和痛点",
  "生成 3 个高点击率爆款标题",
  "精简冗余表达，去掉 AI 套话",
  "按广告法检查并替换风险词",
];

function CopyChoices({ message, busy, save, rewrite }: {
  message: CopilotMessage;
  busy: boolean;
  save: (text: string) => void;
  rewrite: (original: string | undefined, feedback: string) => void;
}) {
  const [index, setIndex] = useState(0);
  const [feedback, setFeedback] = useState("");
  const selected = message.copies?.[index];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {message.copies?.map(({ label }, i) => (
          <button type="button" key={i} aria-pressed={index === i}
            disabled={message.applied || busy} onClick={() => setIndex(i)}
            className={cn("rounded-full px-2 py-1", index === i ? "bg-vermilion text-white" : "border border-obsidian-border")}>
            {label}
          </button>
        ))}
      </div>
      {selected ? <>
        <div className="max-h-[45vh] overflow-y-auto whitespace-pre-wrap break-words" key={index}>{selected.text}</div>
        <button type="button" disabled={busy || message.applied} className="btn-vermilion"
          onClick={() => save(selected.text)}>
          {message.applied ? "✓ 已保存为草稿" : "采纳这版并保存为草稿"}
        </button>
      </> : <p>没有收到完整的 3 版文案，原稿已保留。</p>}
      <p className="break-all text-xs text-[#B8B1A6]">目标草稿 · {message.targetFile}（保存会替换同名草稿）</p>
      <input className="w-full rounded-lg bg-obsidian p-2" placeholder="重写要求（可选）" value={feedback}
        onChange={e => setFeedback(e.target.value)} />
      <button type="button" disabled={busy} className="text-[#FF987E] hover:underline"
        onClick={() => rewrite(selected?.text ?? message.original, feedback)}>
        {selected ? "基于这版重写 3 版" : "重新生成 3 版"}
      </button>
    </div>
  );
}

export function AgentConsole({
  campaignSlug,
  agentStatus,
  activeStep,
  researchLevel,
  activeFilePath,
  activeFileContent,
  pendingPrompt,
  onAppliedToDisk,
}: AgentConsoleProps) {
  const { engineLabel, openEngineSettings } = useWorkspaceUI();
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [input, setInput] = useState("");
  const [running, setRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [statusLine, setStatusLine] = useState("");
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [currentId, setCurrentId] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!running) {
      setElapsedSec(0);
      return;
    }
    const start = Date.now();
    const timer = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - start) / 1000));
    }, 500);
    return () => clearInterval(timer);
  }, [running]);

  const runPrompt = async (promptText: string, explicitTargetFile?: string, source?: string, feedback?: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || running) return;

    const step = WORKFLOW_STEPS.find(s => s.id === activeStep);
    const targetFile = (explicitTargetFile || activeFilePath || (step?.file === "content/" ? "content/draft.md" : step?.file) || "copy.md").replace(/^\.drafts\//, "");
    const copyStep = WORKFLOW_STEPS.find(s => ["copy", "content", "livestream"].includes(s.id) &&
      (s.file === targetFile || (s.file.endsWith("/") && targetFile.startsWith(s.file))));
    const original = source ?? (activeFilePath?.replace(/^\.drafts\//, "") === targetFile ? activeFileContent ?? undefined : undefined);
    const level = targetFile === "research.md" ? researchLevel : undefined;
    const userId = crypto.randomUUID();
    const assistantId = crypto.randomUUID();
    setCurrentId(assistantId);

    setMessages((prev) => [
      ...prev,
      { id: userId, role: "user", content: feedback || trimmed },
      { id: assistantId, role: "assistant", content: "", targetFile, researchLevel: level, request: copyStep ? trimmed : undefined, original },
    ]);
    setInput("");
    setRunning(true);
    setStatusLine("正在连接执行引擎...");

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch("/api/agent/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: copyStep ? copyPrompt(trimmed, original, feedback) : trimmed,
          campaignSlug,
          skillId: (copyStep ?? step)?.skill,
          targetFile,
          researchLevel: level,
          currentContent: copyStep ? undefined : activeFileContent || undefined,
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
              engine?: string;
              outputText?: string;
            };
            if (payload.type === "status" && payload.message) {
              setStatusLine(payload.message);
            } else if (payload.type === "log" && payload.message) {
              const firstLine = payload.message.split("\n")[0].trim();
              if (firstLine) setStatusLine(firstLine.slice(0, 60));
            } else if (payload.type === "chunk" && payload.text) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, content: m.content + payload.text }
                    : m
                )
              );
            } else if (payload.type === "error" && payload.message) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    // Keep any partial draft below the error instead of overwriting it.
                    ? { ...m, role: "system", content: m.content
                        ? `${payload.message}\n\n——— 以下为未完成稿件 ———\n${m.content}` : payload.message! }
                    : m
                )
              );
              setStatusLine("执行出错");
            } else if (payload.type === "done") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, engine: payload.engine,
                    copies: copyStep ? parseCopies(payload.outputText || m.content) : undefined } : m
                )
              );
              setStatusLine(copyStep ? "请查看文案结果" : "生成完成，可一键采纳落盘");
            }
          } catch {
            // ignore
          }
        }
      }
    } catch (err) {
      if ((err as Error).name === "AbortError") {
        setStatusLine("已停止生成");
      } else {
        const msg = err instanceof Error ? err.message : "执行失败";
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, role: "system", content: msg } : m
          )
        );
      }
    } finally {
      setRunning(false);
    }
  };

  const handledPrompt = useRef<number>();
  // Respond to external trigger from FileViewer ("一键生成" / "AI 改写")
  useEffect(() => {
    if (!pendingPrompt || handledPrompt.current === pendingPrompt.id) return;
    handledPrompt.current = pendingPrompt.id;
    runPrompt(pendingPrompt.prompt, pendingPrompt.targetFile);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPrompt?.id]);

  // Auto-scroll to bottom on streaming output
  useEffect(() => {
    if (scrollRef.current && (running || messages.at(-1)?.copies)) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, running]);

  const handleApplyToFile = async (msg: CopilotMessage) => {
    if (!msg.targetFile || !msg.content.trim()) return;
    setApplyingId(msg.id);
    try {
      const res = await fetch(`/api/campaigns/${encodeURIComponent(campaignSlug)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file: msg.targetFile, content: msg.content, draft: true, researchLevel: msg.researchLevel }),
      });
      if (res.ok) {
        setMessages((prev) =>
          prev.map((m) => (m.id === msg.id ? { ...m, applied: true } : m))
        );
        setStatusLine("已保存为草稿");
        onAppliedToDisk?.();
      } else {
        setStatusLine("草稿保存失败，请重试");
      }
    } catch {
      setStatusLine("草稿保存失败，请检查网络后重试");
    } finally {
      setApplyingId(null);
    }
  };

  return (
    <div className="flex h-full flex-col bg-obsidian text-[#F2EEE6]">
      {/* Copilot Header */}
      <div className="flex items-center justify-between border-b border-obsidian-border px-4 py-3">
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "h-2 w-2 rounded-full",
              running
                ? "bg-vermilion animate-pulse"
                : agentStatus.status === "running"
                  ? "bg-ochre animate-pulse"
                  : "bg-[#43C590]"
            )}
          />
          <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#D2CBC0]">
            AI 营销搭档
          </span>
        </div>
        <button
          type="button"
          onClick={openEngineSettings}
          className="rounded-full border border-obsidian-border bg-obsidian-elevated px-2.5 py-0.5 font-mono text-[10px] text-[#B8B1A6] transition hover:border-vermilion/60 hover:text-white"
        >
          {engineLabel} ▾
        </button>
      </div>

      {/* Feed */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto scrollbar-dark p-4 space-y-4">
        {messages.length === 0 && (
          <div className="space-y-3 py-6 text-center">
            <p className="font-serif text-[19px] text-[#F2EEE6]">随时帮你改稿与出方案</p>
            <p className="mx-auto max-w-[240px] text-[12px] leading-relaxed text-[#8E887C]">
              已自动读取本战役简报、当前文档与品牌红线。点下方快捷指令或直接说你的想法。
            </p>
            <div className="flex flex-wrap justify-center gap-1.5 pt-2">
              {QUICK_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => runPrompt(chip)}
                  className="rounded-full border border-obsidian-border bg-obsidian-elevated px-3 py-1.5 text-[11.5px] text-[#D2CBC0] transition hover:border-vermilion/60 hover:text-white"
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={cn(
              "animate-fade-in rounded-2xl px-3.5 py-2.5 text-[12.5px] leading-relaxed",
              msg.role === "user"
                ? "ml-6 border border-vermilion/30 bg-vermilion/20 text-[#FFD8CE]"
                : msg.role === "system"
                  ? "border border-vermilion/40 bg-vermilion/10 text-[#FF9B85]"
                  : "mr-2 border border-obsidian-border bg-obsidian-elevated text-[#E4DFD4]"
            )}
          >
            {msg.role === "assistant" && msg.request && (msg.copies || !running || msg.id !== currentId) ? (
              <CopyChoices message={msg} busy={running || !!applyingId}
                save={content => handleApplyToFile({ ...msg, content })}
                rewrite={(original, feedback) => runPrompt(msg.request!, msg.targetFile, original, feedback)} />
            ) : <div className="whitespace-pre-wrap break-words">
              {(!msg.request || msg.role === "system" ? msg.content : "") ||
                (running ? (
                  <span className="inline-flex items-center gap-2 text-[#B8B1A6]">
                    <span className="h-2 w-2 animate-ping rounded-full bg-vermilion" />
                    <span>AI 正在思考并生成内容… ({elapsedSec}s)</span>
                  </span>
                ) : (
                  ""
                ))}
            </div>}

            {msg.role === "system" && (
              <button
                type="button"
                onClick={openEngineSettings}
                className="mt-2 rounded-full bg-vermilion px-3 py-1 text-[11px] font-medium text-white"
              >
                去配置执行引擎
              </button>
            )}

            {msg.role === "assistant" && !msg.request && msg.content && !running && msg.targetFile && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-obsidian-border pt-2.5">
                <span className="truncate font-mono text-[10px] text-[#8E887C]">
                  目标：{msg.targetFile}
                </span>
                <button
                  type="button"
                  disabled={applyingId === msg.id || msg.applied}
                  onClick={() => handleApplyToFile(msg)}
                  className={cn(
                    "rounded-full px-3 py-1 text-[11px] font-medium transition",
                    msg.applied
                      ? "bg-verdigris/25 text-[#63D9A8]"
                      : "bg-vermilion text-white hover:bg-vermilion-deep"
                  )}
                >
                  {msg.applied
                    ? "✓ 已保存为草稿"
                    : applyingId === msg.id
                      ? "写入中..."
                      : "保存为草稿"}
                </button>
              </div>
            )}
          </div>
        ))}

        {/* Stateless Disk Activity Log (compact) */}
        {agentStatus.log.length > 0 && (
          <div className="space-y-1.5 border-t border-obsidian-border pt-3">
            <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[#7E786E]">
              最近落盘 ({agentStatus.log.length})
            </p>
            <div className="space-y-1 rounded-xl border border-obsidian-border bg-[#11100E] p-2.5">
              {agentStatus.log.slice(-4).map((entry, i) => (
                <div
                  key={i}
                  className="flex items-start gap-2 font-mono text-[10.5px] text-[#9A9489]"
                >
                  <span className="flex-shrink-0 text-[#5E584F]">
                    {new Date(entry.time).toLocaleTimeString("zh-CN", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                  <span className="truncate">{entry.message}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Input */}
      <div className="border-t border-obsidian-border bg-[#11100E] p-3 space-y-2">
        {statusLine && (
          <div className="flex items-center justify-between px-1 font-mono text-[10.5px] text-[#8E887C]">
            <span className="truncate">{statusLine}</span>
            {running && (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="text-[#FF785A] hover:underline"
              >
                停止
              </button>
            )}
          </div>
        )}
        <div className="flex items-center gap-2 rounded-xl border border-obsidian-border bg-obsidian-elevated px-3 py-1.5 focus-within:border-vermilion/60">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && runPrompt(input)}
            placeholder="直接说你想怎么改这篇文档..."
            className="flex-1 bg-transparent py-1 text-[12.5px] text-[#F6F3EC] placeholder:text-[#7E786E] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => runPrompt(input)}
            disabled={!input.trim() || running}
            className={cn(
              "flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg transition",
              input.trim() && !running
                ? "bg-vermilion text-white hover:bg-vermilion-deep"
                : "bg-obsidian text-[#5E584F]"
            )}
            aria-label="发送指令"
          >
            <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14M12 5l7 7-7 7" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
