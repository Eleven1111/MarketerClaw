"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";

interface NewCampaignModalProps {
  open: boolean;
  prefill?: { goal?: string; suggestedSkill?: string };
  onClose: () => void;
}

const PRESET_PLATFORMS = ["小红书", "微信公众号", "抖音", "视频号", "Instagram", "TikTok", "独立站"];

function slugifyHint(text: string): string {
  const ascii = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 42);
  if (ascii.length >= 3) return ascii;
  const d = new Date();
  return `campaign-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
}

export function NewCampaignModal({ open, prefill, onClose }: NewCampaignModalProps) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [goal, setGoal] = useState("");
  const [audience, setAudience] = useState("");
  const [platforms, setPlatforms] = useState<string[]>(["小红书"]);
  const [suggestedSkill, setSuggestedSkill] = useState("mc-cmo");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setTitle("");
    setSlugEdited(false);
    setGoal(prefill?.goal ?? "");
    setSuggestedSkill(prefill?.suggestedSkill ?? "mc-cmo");
    setSlug(prefill?.goal ? slugifyHint(prefill.goal) : "");
    setAudience("");
    setPlatforms(["小红书"]);
  }, [open, prefill]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const togglePlatform = (p: string) => {
    setPlatforms((prev) =>
      prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const finalSlug = (slug || slugifyHint(title || goal)).trim();
    if (!finalSlug) {
      setError("请填写战役英文目录名（slug）");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: finalSlug,
          title: title.trim() || finalSlug,
          goal: goal.trim(),
          audience: audience.trim(),
          platforms,
          suggestedSkill,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "创建失败");
        return;
      }
      onClose();
      router.push(`/campaigns/${data.slug}`);
      router.refresh();
    } catch {
      setError("网络请求失败，请重试");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-obsidian/55 px-4 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-hairline bg-paper-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-hairline bg-paper px-6 py-5">
          <div>
            <p className="editorial-label text-vermilion">CAMPAIGN LAUNCHPAD</p>
            <h2 className="mt-1 font-serif text-[24px] font-semibold text-ink">
              发起新营销战役
            </h2>
            <p className="mt-0.5 text-[12.5px] text-ink-muted">
              无状态落盘 <code className="font-mono text-ink">campaigns/&lt;slug&gt;/brief.md</code>，立即进入作战室。
            </p>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-hairline text-ink-muted transition hover:border-hairline-strong hover:text-ink"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="editorial-label block mb-1.5">战役标题</label>
              <input
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (!slugEdited) setSlug(slugifyHint(e.target.value));
                }}
                placeholder="如：夏季防晒霜小红书种草"
                className="w-full rounded-xl border border-hairline bg-paper px-3.5 py-2.5 text-[13.5px] text-ink placeholder:text-stone-muted focus:border-vermilion focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="editorial-label block mb-1.5">目录 Slug (英文)</label>
              <input
                type="text"
                value={slug}
                onChange={(e) => {
                  setSlugEdited(true);
                  setSlug(e.target.value);
                }}
                placeholder="summer-sunscreen-xhs"
                className="w-full rounded-xl border border-hairline bg-paper px-3.5 py-2.5 font-mono text-[13px] text-ink placeholder:text-stone-muted focus:border-vermilion focus:outline-none"
                required
              />
            </div>
          </div>

          <div>
            <label className="editorial-label block mb-1.5">核心营销目标 / Brief</label>
            <textarea
              rows={3}
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="描述本次战役要解决的业务目标、核心卖点、预算或时间窗口..."
              className="w-full resize-none rounded-xl border border-hairline bg-paper px-3.5 py-2.5 text-[13.5px] text-ink placeholder:text-stone-muted focus:border-vermilion focus:outline-none"
            />
          </div>

          <div>
            <label className="editorial-label block mb-1.5">目标人群</label>
            <input
              type="text"
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
              placeholder="如：22–32 岁一线城市通勤护肤人群"
              className="w-full rounded-xl border border-hairline bg-paper px-3.5 py-2.5 text-[13.5px] text-ink placeholder:text-stone-muted focus:border-vermilion focus:outline-none"
            />
          </div>

          <div>
            <label className="editorial-label block mb-2">目标渠道</label>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_PLATFORMS.map((p) => {
                const selected = platforms.includes(p);
                return (
                  <button
                    type="button"
                    key={p}
                    onClick={() => togglePlatform(p)}
                    className={cn(
                      "rounded-full border px-3 py-1 text-[12px] font-medium transition",
                      selected
                        ? "border-ink bg-ink text-paper-card"
                        : "border-hairline bg-paper text-ink-soft hover:border-hairline-strong"
                    )}
                  >
                    {p}
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-vermilion/30 bg-vermilion-soft px-3.5 py-2 text-[12.5px] text-vermilion-deep">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between border-t border-hairline pt-4">
            <span className="font-mono text-[11px] text-ink-muted">
              推荐入口：/{suggestedSkill}
            </span>
            <div className="flex items-center gap-2">
              <button type="button" onClick={onClose} className="btn-ghost">
                取消
              </button>
              <button type="submit" disabled={submitting} className="btn-vermilion">
                {submitting ? "落盘中..." : "创建并进入作战室 →"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
