"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

interface PosterStudioProps {
  campaignSlug: string;
  filePath: string;
  htmlContent: string;
}

export function PosterStudio({
  campaignSlug,
  filePath,
  htmlContent,
}: PosterStudioProps) {
  const [mode, setMode] = useState<"preview" | "source">("preview");
  const [zoom, setZoom] = useState<number>(100);
  const [copied, setCopied] = useState(false);

  const rawUrl = `/api/campaigns/${encodeURIComponent(campaignSlug)}?file=${encodeURIComponent(filePath)}&raw=1`;

  const handleCopy = () => {
    navigator.clipboard?.writeText(htmlContent).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  // Prevent render-blocking external @import (e.g. Google Fonts CJK) from stalling iframe first paint
  const previewHtml = htmlContent.replace(
    /@import\s+url\([^)]+\)\s*;?/gi,
    ""
  );

  return (
    <div className="overflow-hidden rounded-2xl border border-obsidian-border bg-obsidian text-[#F6F3EC] shadow-obsidian-float">
      {/* Studio Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-obsidian-border bg-[#11100E] px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#E05D44]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#D9A041]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#3BA776]" />
          </div>
          <span className="font-mono text-[11px] uppercase tracking-widest text-[#FF785A]">
            POSTER STUDIO
          </span>
          <span className="text-[#4A453E]">·</span>
          <span className="font-mono text-[11.5px] text-[#A8A196]">{filePath}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Preview / Source Toggle */}
          <div className="flex rounded-full border border-obsidian-border bg-obsidian-elevated p-0.5">
            <button
              type="button"
              onClick={() => setMode("preview")}
              className={cn(
                "rounded-full px-3 py-1 text-[11.5px] font-medium transition",
                mode === "preview"
                  ? "bg-paper-card text-ink"
                  : "text-[#A8A196] hover:text-[#F6F3EC]"
              )}
            >
              实时预览
            </button>
            <button
              type="button"
              onClick={() => setMode("source")}
              className={cn(
                "rounded-full px-3 py-1 text-[11.5px] font-medium transition",
                mode === "source"
                  ? "bg-paper-card text-ink"
                  : "text-[#A8A196] hover:text-[#F6F3EC]"
              )}
            >
              HTML 源码
            </button>
          </div>

          {mode === "preview" && (
            <div className="flex items-center gap-1 rounded-full border border-obsidian-border bg-obsidian-elevated px-2 py-1 font-mono text-[11px] text-[#A8A196]">
              {[75, 100, 115].map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => setZoom(z)}
                  className={cn(
                    "rounded px-1.5 py-0.5 transition",
                    zoom === z ? "bg-vermilion text-white" : "hover:text-white"
                  )}
                >
                  {z}%
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={handleCopy}
            className="rounded-full border border-obsidian-border bg-obsidian-elevated px-3 py-1 text-[11.5px] text-[#E4DFD4] transition hover:border-[#4A453E]"
          >
            {copied ? "已复制 HTML ✓" : "复制源码"}
          </button>

          <a
            href={rawUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full bg-vermilion px-3 py-1 text-[11.5px] font-medium text-white transition hover:bg-vermilion-deep"
          >
            新窗口打开 ↗
          </a>
        </div>
      </div>

      {/* Stage */}
      {mode === "preview" ? (
        <div className="relative h-[74vh] min-h-[560px] w-full overflow-auto bg-[#1B1917] p-4 scrollbar-dark">
          <div
            className="origin-top-left transition-transform duration-200"
            style={{
              width: `${Math.round(10000 / zoom)}%`,
              transform: `scale(${zoom / 100})`,
            }}
          >
            <iframe
              srcDoc={previewHtml}
              title={`Poster preview: ${filePath}`}
              sandbox="allow-same-origin"
              className="h-[760px] w-full rounded-xl border border-obsidian-border bg-white shadow-2xl"
            />
          </div>
        </div>
      ) : (
        <div className="h-[74vh] min-h-[560px] overflow-auto bg-[#151412] p-5 scrollbar-dark">
          <pre className="font-mono text-[12px] leading-relaxed text-[#E4DFD4] whitespace-pre-wrap break-all">
            {htmlContent}
          </pre>
        </div>
      )}
    </div>
  );
}
