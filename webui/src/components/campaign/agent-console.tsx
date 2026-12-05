"use client";

import { useState } from "react";
import type { AgentStatus, ChatMessage, DispatchResult } from "@/lib/types";
import { cn } from "@/lib/utils";

interface AgentConsoleProps {
  campaignSlug: string;
  agentStatus: AgentStatus;
}

export function AgentConsole({ campaignSlug, agentStatus }: AgentConsoleProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || sending) return;

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: text,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setSending(true);

    try {
      const res = await fetch("/api/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: text }),
      });
      if (res.ok) {
        const data: DispatchResult = await res.json();
        const reply: ChatMessage = {
          id: crypto.randomUUID(),
          role: "assistant",
          content: data.skillInfo
            ? `已路由至 ${data.skillInfo.name}（${data.skillInfo.description}）。复制下方指令即可在终端或 Agent 中推进本战役：`
            : `已由 ${data.entry} 路由至 /${data.skill}。`,
          timestamp: new Date().toISOString(),
          skill: data.skill,
          entry: data.entry,
          command: `/${data.skill} [campaign: ${campaignSlug}] ${text}`,
        };
        setMessages((prev) => [...prev, reply]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "system",
          content: "路由服务暂时不可用，请重试。",
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex h-full flex-col bg-obsidian text-[#F2EEE6]">
      {/* Console Masthead */}
      <div className="flex items-center justify-between border-b border-obsidian-border px-4 py-3">
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "h-2 w-2 rounded-full",
              agentStatus.status === "running"
                ? "bg-ochre animate-pulse"
                : agentStatus.status === "done"
                  ? "bg-[#43C590]"
                  : "bg-[#6E685E]"
            )}
          />
          <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#D2CBC0]">
            TACTICAL CONSOLE
          </span>
        </div>
        <span className="font-mono text-[10.5px] text-[#8E887C]">
          {agentStatus.currentSkill ? `/${agentStatus.currentSkill}` : "SSE LIVE"}
        </span>
      </div>

      {/* Activity Log + Dispatch Feed */}
      <div className="flex-1 overflow-y-auto scrollbar-dark p-4 space-y-4">
        {/* Stateless Disk Activity Log */}
        {agentStatus.log.length > 0 && (
          <div className="space-y-2">
            <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[#7E786E]">
              落盘记录 ({agentStatus.log.length})
            </p>
            <div className="space-y-1.5 rounded-xl border border-obsidian-border bg-obsidian-elevated/60 p-3">
              {agentStatus.log.map((entry, i) => (
                <div
                  key={i}
                  className={cn(
                    "flex items-start gap-2 font-mono text-[11px] leading-relaxed",
                    entry.level === "error" && "text-[#FF785A]",
                    entry.level === "warn" && "text-[#EAB96B]",
                    entry.level === "done" && "text-[#63D9A8]",
                    entry.level === "info" && "text-[#A8A196]",
                    entry.level === "step" && "text-[#F2EEE6]"
                  )}
                >
                  <span className="flex-shrink-0 text-[10px] text-[#6E685E]">
                    {new Date(entry.time).toLocaleTimeString("zh-CN", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                  <span className="break-all">{entry.message}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* CMO Dispatch Conversation */}
        {messages.length > 0 && (
          <div className="space-y-2.5">
            <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[#7E786E]">
              CMO 指令路由
            </p>
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={cn(
                  "animate-fade-in rounded-xl px-3.5 py-2.5 text-[12.5px] leading-relaxed",
                  msg.role === "user"
                    ? "ml-6 bg-vermilion/20 text-[#FFD8CE] border border-vermilion/30"
                    : "mr-3 bg-obsidian-elevated text-[#E4DFD4] border border-obsidian-border"
                )}
              >
                {msg.skill && (
                  <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[10.5px]">
                    <span className="rounded bg-vermilion/25 px-1.5 py-0.5 text-[#FF785A]">
                      /{msg.skill}
                    </span>
                    {msg.entry && (
                      <span className="text-[#7E786E]">via {msg.entry}</span>
                    )}
                  </div>
                )}
                <p>{msg.content}</p>
                {msg.command && (
                  <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-[#11100E] px-2.5 py-1.5 font-mono text-[11px] text-[#C8C2B8]">
                    <span className="truncate">{msg.command}</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(msg.command!).catch(() => {});
                        setCopiedId(msg.id);
                        setTimeout(() => setCopiedId(null), 1500);
                      }}
                      className="flex-shrink-0 text-[10px] text-[#FF785A] hover:underline"
                    >
                      {copiedId === msg.id ? "已复制 ✓" : "复制"}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Empty State */}
        {agentStatus.log.length === 0 && messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-2 py-12 text-center">
            <p className="font-serif text-[18px] text-[#E4DFD4]">等待指令接入</p>
            <p className="max-w-[220px] text-[12px] leading-relaxed text-[#7E786E]">
              在下方输入营销需求，实时调用 CMO 路由器生成本战役的精准技能指令。
            </p>
          </div>
        )}
      </div>

      {/* Input */}
      <div className="border-t border-obsidian-border bg-[#11100E] p-3">
        <div className="flex items-center gap-2 rounded-xl border border-obsidian-border bg-obsidian-elevated px-3 py-1.5 focus-within:border-vermilion/60">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && handleSend()}
            placeholder="输入需求，获取 CMO 路由指令..."
            className="flex-1 bg-transparent py-1 text-[12.5px] text-[#F6F3EC] placeholder:text-[#7E786E] focus:outline-none"
          />
          <button
            type="button"
            onClick={handleSend}
            disabled={!input.trim() || sending}
            className={cn(
              "flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg transition",
              input.trim()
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
