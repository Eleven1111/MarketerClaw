"use client";

import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { BrandMemoryData } from "@/lib/types";
import { relativeTime } from "@/lib/utils";

interface BrandMemoryDrawerProps {
  open: boolean;
  onClose: () => void;
}

function extractHighlights(markdown: string) {
  const positioningMatch = markdown.match(/\*\*一句话定位[^*]*\*\*[:：]\s*([^\n]+)/);
  const personaMatch = markdown.match(/\*\*人格原型\*\*[:：]\s*([^\n]+)/);
  const whitelistMatch = markdown.match(/\*\*白名单词汇\*\*[:：]\s*([^\n]+)/);
  const tabooMatch = markdown.match(/\*\*风格禁区\*\*[:：]\s*([^\n]+)/);

  const whitelist = whitelistMatch
    ? whitelistMatch[1]
        .split(/[\/、,，]/)
        .map((s) => s.replace(/[`。]/g, "").trim())
        .filter(Boolean)
        .slice(0, 10)
    : [];

  return {
    positioning: positioningMatch ? positioningMatch[1].trim() : null,
    persona: personaMatch ? personaMatch[1].trim() : null,
    whitelist,
    taboo: tabooMatch ? tabooMatch[1].trim() : null,
  };
}

export function BrandMemoryDrawer({ open, onClose }: BrandMemoryDrawerProps) {
  const [memory, setMemory] = useState<BrandMemoryData | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    fetch("/api/memory")
      .then((r) => r.json())
      .then((data) => setMemory(data))
      .catch(() => {})
      .finally(() => setLoading(false));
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

  const highlights = memory?.content ? extractHighlights(memory.content) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-obsidian/45 backdrop-blur-[2px] animate-fade-in"
      onClick={onClose}
    >
      <aside
        className="flex h-full w-full max-w-2xl flex-col border-l border-hairline bg-paper-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-hairline px-6 py-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="editorial-label text-vermilion">BRAND BRAIN</span>
              <span className="text-hairline-strong">/</span>
              <span className="font-mono text-[11px] text-ink-muted">
                memory/brand-memory.md
              </span>
            </div>
            <h2 className="mt-1 font-serif text-[22px] font-semibold text-ink">
              品牌长期记忆档案
            </h2>
          </div>
          <div className="flex items-center gap-3">
            {memory?.updatedAt && (
              <span className="font-mono text-[11px] text-ink-muted">
                更新于 {relativeTime(memory.updatedAt)}
              </span>
            )}
            <button
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-hairline text-ink-muted transition hover:border-hairline-strong hover:text-ink"
              aria-label="关闭品牌记忆"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto scrollbar-thin px-6 py-5 space-y-5">
          {loading ? (
            <div className="py-16 text-center font-mono text-[12px] text-ink-muted">
              正在读取品牌记忆...
            </div>
          ) : !memory?.exists ? (
            <div className="rounded-2xl border border-dashed border-hairline-strong bg-paper-warm/50 p-8 text-center">
              <p className="font-serif text-[18px] text-ink">尚未初始化品牌记忆</p>
              <p className="mt-1.5 text-[13px] text-ink-muted">
                运行 <code className="rounded bg-paper-warm px-1.5 py-0.5 font-mono text-vermilion">/mc-brand</code> 或{" "}
                <code className="rounded bg-paper-warm px-1.5 py-0.5 font-mono text-vermilion">/mc-memory</code> 写入你的品牌定位与语调红线。
              </p>
            </div>
          ) : (
            <>
              {/* Structured Highlights */}
              {highlights && (highlights.positioning || highlights.whitelist.length > 0) && (
                <div className="rounded-2xl border border-hairline bg-paper p-5 space-y-4">
                  {highlights.positioning && (
                    <div>
                      <p className="editorial-label">一句话定位</p>
                      <p className="mt-1.5 text-[14px] leading-relaxed text-ink">
                        {highlights.positioning}
                      </p>
                    </div>
                  )}
                  {highlights.persona && (
                    <div className="border-t border-hairline pt-3">
                      <p className="editorial-label">人格原型</p>
                      <p className="mt-1 text-[13px] text-ink-soft">{highlights.persona}</p>
                    </div>
                  )}
                  {highlights.whitelist.length > 0 && (
                    <div className="border-t border-hairline pt-3">
                      <p className="editorial-label">白名单词汇</p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {highlights.whitelist.map((word) => (
                          <span
                            key={word}
                            className="rounded-full border border-verdigris/25 bg-verdigris-soft px-2.5 py-0.5 font-mono text-[11px] text-verdigris"
                          >
                            {word}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {highlights.taboo && (
                    <div className="border-t border-hairline pt-3">
                      <p className="editorial-label text-vermilion">风格禁区</p>
                      <p className="mt-1 text-[12.5px] leading-relaxed text-ink-soft">
                        {highlights.taboo}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Full Markdown */}
              <div className="rounded-2xl border border-hairline bg-paper-card p-6">
                <article className="prose-editorial">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {memory.content.replace(/<!--[\s\S]*?-->/g, "")}
                  </ReactMarkdown>
                </article>
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
