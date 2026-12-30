"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { ResearchLevel } from "@/lib/task-types";
import { ResearchLevelSelect } from "@/components/research-level-select";
import { campaignTitle } from "@/lib/campaign-title";
import { cn } from "@/lib/utils";

export type ProjectPrefill = { goal?: string; suggestedSkill?: string; researchLevel?: ResearchLevel; activity?: boolean };

interface NewCampaignModalProps {
  open: boolean;
  prefill?: ProjectPrefill;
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
  const heading = prefill?.activity ? "从零策划一场活动" : "新建项目";
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");

  const [goal, setGoal] = useState("");
  const [audience, setAudience] = useState("");
  const [platforms, setPlatforms] = useState<string[]>([]);
  const [suggestedSkill, setSuggestedSkill] = useState("mc-cmo");
  const [researchLevel, setResearchLevel] = useState<ResearchLevel>();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setTitle(prefill?.goal ? campaignTitle(prefill.goal) : "");
    setGoal(prefill?.goal ?? "");
    setSuggestedSkill(prefill?.suggestedSkill ?? "mc-cmo");
    setResearchLevel(prefill?.researchLevel);
    setSlug("");
    setAudience("");
    setPlatforms(PRESET_PLATFORMS.filter(p => prefill?.goal?.includes(p)));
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
    if (!title.trim()) return setError("请填写项目名称");
    const finalSlug = slug.trim() || slugifyHint(title) + "-" + crypto.randomUUID().slice(0,8);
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
          researchLevel,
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
        className="w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-2xl border border-hairline bg-paper-card shadow-2xl"
        role="dialog" aria-modal="true" aria-label={heading}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-hairline bg-paper px-6 py-5">
          <div>

            <h2 className="mt-1 font-serif text-[24px] font-semibold text-ink">
              {heading}
            </h2>
            <p className="mt-0.5 text-[12.5px] text-ink-muted">
              先填名字就能建项目。下面的内容会整理成一份简报，打开后可继续做推广方案、写文案。
            </p>
          </div>
          <button
            aria-label="关闭" onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-hairline text-ink-muted transition hover:border-hairline-strong hover:text-ink"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          <div className="grid gap-3">
            <div>
              <label className="editorial-label block mb-1.5" htmlFor="project-name">{prefill?.activity ? "活动叫什么？" : "项目名称"}</label>
              <input
                type="text"
                id="project-name" autoFocus value={title}
                onChange={(e) => {
                  setTitle(e.target.value);

                }}
                placeholder="例如，周末新豆试饮会"
                className="w-full rounded-xl border border-hairline bg-paper px-3.5 py-2.5 text-[13.5px] text-ink placeholder:text-stone-muted focus:border-vermilion focus:outline-none"
                required
              />
            </div>
          </div>

          <div>
            <label className="editorial-label block mb-1.5" htmlFor="project-goal">{prefill?.activity ? "什么时候办、预算多少、希望有多少人参加？" : "想达成什么目标？"}（选填）</label>
            <textarea
              id="project-goal" rows={3}
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="例如，周六下午在南门店试饮，预算 500 元，希望有 30 位新客到店。"
              className="w-full resize-none rounded-xl border border-hairline bg-paper px-3.5 py-2.5 text-[13.5px] text-ink placeholder:text-stone-muted focus:border-vermilion focus:outline-none"
            />
          </div>

          {researchLevel && <ResearchLevelSelect value={researchLevel} disabled={submitting} onChange={setResearchLevel} />}

          <div>
            <label className="editorial-label block mb-1.5" htmlFor="project-audience">想邀请谁？（选填）</label>
            <input
              type="text"
              id="project-audience" value={audience}
              onChange={(e) => setAudience(e.target.value)}
              placeholder="例如，附近写字楼里平时喝咖啡的上班族"
              className="w-full rounded-xl border border-hairline bg-paper px-3.5 py-2.5 text-[13.5px] text-ink placeholder:text-stone-muted focus:border-vermilion focus:outline-none"
            />
          </div>

          <div>
            <label className="editorial-label block mb-2">准备在哪儿宣传？（可多选）</label>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_PLATFORMS.map((p) => {
                const selected = platforms.includes(p);
                return (
                  <button
                    type="button"
                    key={p} aria-pressed={selected}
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

          {prefill?.activity && !title && !goal && !audience && !platforms.length && (
            <button type="button" className="text-sm text-vermilion-deep hover:underline" onClick={()=>{
              setTitle("周末新豆试饮会");
              setGoal("周六下午在南门店试饮，预算 500 元，希望有 30 位新客到店。");
              setAudience("附近写字楼里平时喝咖啡的上班族");
              setPlatforms(["小红书","微信公众号"]);
            }}>填入示例</button>
          )}
          <details className="text-sm text-ink-muted">
            <summary className="cursor-pointer">自定义保存目录（默认自动生成）</summary>
            <input aria-label="保存目录" value={slug} onChange={e=>setSlug(e.target.value)}
              placeholder="英文、数字或短横线" className="mt-2 w-full rounded-xl border border-hairline p-2" />
          </details>
          {error && (
            <div className="rounded-xl border border-vermilion/30 bg-vermilion-soft px-3.5 py-2 text-[12.5px] text-vermilion-deep">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between border-t border-hairline pt-4">
            <span className="font-mono text-[11px] text-ink-muted">
              保存在本机
            </span>
            <div className="flex items-center gap-2">
              <button type="button" onClick={onClose} className="btn-ghost">
                取消
              </button>
              <button type="submit" disabled={submitting} className="btn-vermilion">
                {submitting ? "创建中…" : prefill?.activity ? "创建并打开活动简报 →" : "创建项目 →"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
