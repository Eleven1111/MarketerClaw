"use client";

import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { SKILLS, type CampaignMeta, type DispatchResult } from "@/lib/types";
import { cn, relativeTime } from "@/lib/utils";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onCreateFromDispatch: (prefill: { goal: string; suggestedSkill: string }) => void;
  onOpenMemory: () => void;
}

export function CommandPalette({
  open,
  onClose,
  onCreateFromDispatch,
  onOpenMemory,
}: CommandPaletteProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [campaigns, setCampaigns] = useState<CampaignMeta[]>([]);
  const [dispatching, setDispatching] = useState(false);
  const [dispatchResult, setDispatchResult] = useState<DispatchResult | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setDispatchResult(null);
    setTimeout(() => inputRef.current?.focus(), 30);
    fetch("/api/campaigns")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) setCampaigns(data);
      })
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const matchedCampaigns = campaigns
    .filter(
      (c) =>
        !q ||
        c.slug.toLowerCase().includes(q) ||
        (c.excerpt && c.excerpt.toLowerCase().includes(q))
    )
    .slice(0, 5);

  const matchedSkills = SKILLS.filter(
    (s) =>
      !q ||
      s.id.toLowerCase().includes(q) ||
      s.name.toLowerCase().includes(q) ||
      s.description.toLowerCase().includes(q)
  ).slice(0, 6);

  const runDispatch = async () => {
    if (!query.trim() || dispatching) return;
    setDispatching(true);
    try {
      const res = await fetch("/api/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: query.trim() }),
      });
      if (res.ok) {
        const data: DispatchResult = await res.json();
        setDispatchResult(data);
      }
    } finally {
      setDispatching(false);
    }
  };

  const copyCommand = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-obsidian/55 px-4 pt-[11vh] backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-obsidian-border bg-obsidian text-[#F2EEE6] shadow-obsidian-float"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search / Dispatch Input */}
        <div className="flex items-center gap-3 border-b border-obsidian-border px-5 py-4">
          <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-vermilion text-white">
            <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (dispatchResult) setDispatchResult(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && query.trim()) {
                e.preventDefault();
                runDispatch();
              }
            }}
            placeholder="搜索战役、25 项技能，或直接输入营销目标按 Enter 让 CMO 路由..."
            className="flex-1 bg-transparent text-[14px] text-[#F6F3EC] placeholder:text-[#7E786E] focus:outline-none"
          />
          {query.trim() && (
            <button
              onClick={runDispatch}
              disabled={dispatching}
              className="rounded-full bg-vermilion px-3 py-1 font-mono text-[11px] font-medium text-white transition hover:bg-vermilion-deep disabled:opacity-60"
            >
              {dispatching ? "路由中..." : "CMO 路由 ↵"}
            </button>
          )}
          <kbd className="rounded border border-obsidian-border bg-obsidian-elevated px-1.5 py-0.5 font-mono text-[10px] text-[#8E887C]">
            ESC
          </kbd>
        </div>

        {/* Live CMO Dispatch Result */}
        {dispatchResult && (
          <div className="border-b border-obsidian-border bg-[#1D1A17] px-5 py-4 animate-fade-in">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-vermilion" />
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#A8A196]">
                  CMO 实时分诊结果
                </span>
              </div>
              <span className="font-mono text-[11px] text-[#8E887C]">
                entry: {dispatchResult.entry}
              </span>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-vermilion/20 px-2 py-0.5 font-mono text-[12px] font-semibold text-[#FF785A]">
                    /{dispatchResult.skill}
                  </span>
                  <span className="text-[14px] font-medium text-[#F6F3EC]">
                    {dispatchResult.skillInfo?.name ?? dispatchResult.skill}
                  </span>
                  <span className="text-[12px] text-[#A8A196]">
                    · {dispatchResult.skillInfo?.description}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => copyCommand("dispatch", dispatchResult.command)}
                  className="rounded-full border border-obsidian-border bg-obsidian-elevated px-3 py-1 text-[11px] font-medium text-[#E4DFD4] transition hover:border-[#4A453E]"
                >
                  {copiedId === "dispatch" ? "已复制指令 ✓" : "复制指令"}
                </button>
                <button
                  onClick={() => {
                    onClose();
                    onCreateFromDispatch({
                      goal: dispatchResult.prompt,
                      suggestedSkill: dispatchResult.skill,
                    });
                  }}
                  className="rounded-full bg-vermilion px-3 py-1 text-[11px] font-medium text-white transition hover:bg-vermilion-deep"
                >
                  以此创建战役 →
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Scrollable results */}
        <div className="max-h-[52vh] overflow-y-auto scrollbar-dark p-3 space-y-4">
          {/* Quick Actions */}
          {!q && (
            <div>
              <p className="px-2 pb-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#7E786E]">
                快捷操作
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => {
                    onClose();
                    onOpenMemory();
                  }}
                  className="flex items-center justify-between rounded-xl border border-obsidian-border/80 bg-obsidian-elevated/60 px-3 py-2.5 text-left transition hover:border-[#4A453E] hover:bg-obsidian-elevated"
                >
                  <div>
                    <p className="text-[13px] font-medium text-[#F6F3EC]">打开品牌记忆</p>
                    <p className="text-[11px] text-[#8E887C]">memory/brand-memory.md</p>
                  </div>
                  <span className="font-mono text-[11px] text-[#7E786E]">→</span>
                </button>
                <button
                  onClick={() => {
                    onClose();
                    onCreateFromDispatch({ goal: "", suggestedSkill: "mc-cmo" });
                  }}
                  className="flex items-center justify-between rounded-xl border border-obsidian-border/80 bg-obsidian-elevated/60 px-3 py-2.5 text-left transition hover:border-vermilion/50 hover:bg-obsidian-elevated"
                >
                  <div>
                    <p className="text-[13px] font-medium text-[#F6F3EC]">新建营销战役</p>
                    <p className="text-[11px] text-[#8E887C]">生成 brief.md 进入作战室</p>
                  </div>
                  <span className="font-mono text-[11px] text-[#FF785A]">+</span>
                </button>
              </div>
            </div>
          )}

          {/* Campaigns */}
          {matchedCampaigns.length > 0 && (
            <div>
              <p className="px-2 pb-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#7E786E]">
                营销战役 ({matchedCampaigns.length})
              </p>
              <div className="space-y-0.5">
                {matchedCampaigns.map((c) => (
                  <button
                    key={c.slug}
                    onClick={() => {
                      onClose();
                      router.push(`/campaigns/${c.slug}`);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left transition hover:bg-obsidian-elevated"
                  >
                    <div className="min-w-0 flex-1 pr-3">
                      <p className="truncate font-mono text-[12.5px] font-medium text-[#F6F3EC]">
                        {c.slug}
                      </p>
                      {c.excerpt && (
                        <p className="truncate text-[11px] text-[#8E887C]">{c.excerpt}</p>
                      )}
                    </div>
                    <div className="flex flex-shrink-0 items-center gap-2">
                      {c.reviewScore !== null && (
                        <span className="rounded bg-verdigris/20 px-1.5 py-0.5 font-mono text-[10px] text-[#5DD6A6]">
                          {c.reviewScore}分
                        </span>
                      )}
                      <span className="font-mono text-[10px] text-[#7E786E]">
                        {relativeTime(c.updatedAt)}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Skills */}
          {matchedSkills.length > 0 && (
            <div>
              <p className="px-2 pb-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#7E786E]">
                专项技能 ({matchedSkills.length} / {SKILLS.length})
              </p>
              <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                {matchedSkills.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => copyCommand(s.id, `/${s.id}`)}
                    className="flex items-center justify-between rounded-xl px-3 py-2 text-left transition hover:bg-obsidian-elevated"
                  >
                    <div className="min-w-0 pr-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-[#FF785A]">/{s.id}</span>
                        <span className="text-[12px] font-medium text-[#F2EEE6]">{s.name}</span>
                      </div>
                      <p className="truncate text-[11px] text-[#8E887C]">{s.description}</p>
                    </div>
                    <span
                      className={cn(
                        "flex-shrink-0 font-mono text-[10px]",
                        copiedId === s.id ? "text-[#5DD6A6]" : "text-[#6E685E]"
                      )}
                    >
                      {copiedId === s.id ? "已复制" : "复制"}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer hint */}
        <div className="flex items-center justify-between border-t border-obsidian-border bg-[#11100E] px-5 py-2.5 text-[11px] text-[#7E786E]">
          <span>输入任意中文营销需求后按 Enter，调用真实 skill-contract.mjs --dispatch</span>
          <span className="font-mono">⌘K</span>
        </div>
      </div>
    </div>
  );
}
