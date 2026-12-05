"use client";

import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { BrandMemoryData } from "@/lib/types";
import { cn, relativeTime } from "@/lib/utils";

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
        .slice(0, 14)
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
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [newWhitelistTerm, setNewWhitelistTerm] = useState("");

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setEditing(false);
    setSavedNotice(null);
    fetch("/api/memory")
      .then((r) => r.json())
      .then((data: BrandMemoryData) => {
        setMemory(data);
        setDraft(data.content || "");
      })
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

  const saveContent = async (nextContent: string, exitEdit = false) => {
    setSaving(true);
    setSavedNotice(null);
    try {
      const res = await fetch("/api/memory", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: nextContent }),
      });
      const data = await res.json();
      if (res.ok && data.memory) {
        setMemory(data.memory);
        setDraft(data.memory.content);
        if (exitEdit) setEditing(false);
        setSavedNotice("已保存到 memory/brand-memory.md，后续所有 Agent 自动生效");
        setTimeout(() => setSavedNotice(null), 3200);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAddWhitelist = async () => {
    const term = newWhitelistTerm.trim();
    if (!term || !memory?.content) return;
    let updated = memory.content;
    if (/\*\*白名单词汇\*\*[:：][^\n]+/.test(updated)) {
      updated = updated.replace(
        /(\*\*白名单词汇\*\*[:：][^\n]+)/,
        `$1 / ${term}`
      );
    } else {
      updated = `${updated.trimEnd()}\n\n- **白名单词汇**：${term}\n`;
    }
    setNewWhitelistTerm("");
    await saveContent(updated);
  };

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
              <span className="editorial-label text-vermilion">BRAND KIT</span>
              <span className="text-hairline-strong">/</span>
              <span className="font-mono text-[11px] text-ink-muted">
                memory/brand-memory.md
              </span>
            </div>
            <h2 className="mt-1 font-serif text-[22px] font-semibold text-ink">
              品牌大脑与红线设置
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {memory?.updatedAt && !editing && (
              <span className="hidden font-mono text-[11px] text-ink-muted sm:inline">
                {relativeTime(memory.updatedAt)}
              </span>
            )}
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className={cn(
                "rounded-full border px-3 py-1 text-[12px] font-medium transition",
                editing
                  ? "border-ink bg-ink text-paper-card"
                  : "border-hairline bg-paper text-ink-muted hover:border-hairline-strong hover:text-ink"
              )}
            >
              {editing ? "返回卡片视图" : "编辑全文"}
            </button>
            <button
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-hairline text-ink-muted transition hover:border-hairline-strong hover:text-ink"
              aria-label="关闭品牌记忆"
            >
              ✕
            </button>
          </div>
        </div>

        {savedNotice && (
          <div className="border-b border-verdigris/20 bg-verdigris-soft px-6 py-2 text-[12px] font-medium text-verdigris">
            ✓ {savedNotice}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto scrollbar-thin px-6 py-5 space-y-5">
          {loading ? (
            <div className="py-16 text-center font-mono text-[12px] text-ink-muted">
              正在读取品牌记忆...
            </div>
          ) : editing ? (
            <div className="flex h-full flex-col gap-3">
              <p className="text-[12.5px] text-ink-muted">
                直接编辑品牌定位、卖点、白名单词汇与风格禁区，保存后所有内容生成与合规审稿都会自动遵守。
              </p>
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={22}
                className="min-h-[420px] flex-1 w-full rounded-2xl border border-hairline bg-paper p-4 font-mono text-[12.5px] leading-relaxed text-ink focus:border-ink focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDraft(memory?.content || "");
                    setEditing(false);
                  }}
                  className="btn-ghost"
                >
                  取消
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveContent(draft, true)}
                  className="btn-vermilion"
                >
                  {saving ? "保存中..." : "保存品牌档案"}
                </button>
              </div>
            </div>
          ) : !memory?.exists ? (
            <div className="rounded-2xl border border-dashed border-hairline-strong bg-paper-warm/50 p-8 text-center">
              <p className="font-serif text-[18px] text-ink">尚未初始化品牌记忆</p>
              <p className="mt-1.5 text-[13px] text-ink-muted">
                点击右上角「编辑全文」立即写入你的品牌定位与风格禁区，一次配置处处生效。
              </p>
              <button
                type="button"
                onClick={() => {
                  setDraft(
                    `# 品牌长期记忆\n\n- **一句话定位**：\n- **人格原型**：\n- **白名单词汇**：\n- **风格禁区**：\n`
                  );
                  setEditing(true);
                }}
                className="btn-vermilion mt-4"
              >
                立即初始化品牌档案
              </button>
            </div>
          ) : (
            <>
              {/* Structured Highlights + Quick Whitelist Adder */}
              {highlights && (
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
                  <div className="border-t border-hairline pt-3">
                    <p className="editorial-label">品牌白名单词汇（快速追加）</p>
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
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleAddWhitelist();
                      }}
                      className="mt-2.5 flex items-center gap-2"
                    >
                      <input
                        type="text"
                        value={newWhitelistTerm}
                        onChange={(e) => setNewWhitelistTerm(e.target.value)}
                        placeholder="输入品牌专有名词，回车加入白名单..."
                        className="flex-1 rounded-full border border-hairline bg-paper-card px-3.5 py-1.5 text-[12px] text-ink placeholder:text-ink-faint focus:border-ink focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!newWhitelistTerm.trim() || saving}
                        className="rounded-full bg-ink px-3 py-1.5 text-[11.5px] font-medium text-paper-card transition hover:bg-obsidian-soft disabled:opacity-40"
                      >
                        + 添加
                      </button>
                    </form>
                  </div>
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
