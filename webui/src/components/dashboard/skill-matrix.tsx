"use client";

import { useState } from "react";
import { SKILLS, SKILL_CATEGORIES, type SkillCategory } from "@/lib/types";
import { cn } from "@/lib/utils";

export function SkillMatrix() {
  const [activeCategory, setActiveCategory] = useState<SkillCategory | "all">("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const visibleSkills =
    activeCategory === "all"
      ? SKILLS
      : SKILLS.filter((s) => s.category === activeCategory);

  const handleCopy = (skillId: string) => {
    navigator.clipboard?.writeText(`/${skillId}`).catch(() => {});
    setCopiedId(skillId);
    setTimeout(() => setCopiedId(null), 1600);
  };

  return (
    <section className="space-y-5">
      {/* Section Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="editorial-label">SKILL CONSTELLATION</p>
          <h2 className="mt-1 font-serif text-[28px] font-semibold tracking-tight text-ink">
            {SKILLS.length} 项高内聚营销技能
          </h2>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setActiveCategory("all")}
            className={cn(
              "rounded-full border px-3 py-1 text-[12px] font-medium transition",
              activeCategory === "all"
                ? "border-ink bg-ink text-paper-card"
                : "border-hairline bg-paper-card text-ink-muted hover:border-hairline-strong hover:text-ink"
            )}
          >
            全部 {SKILLS.length}
          </button>
          {SKILL_CATEGORIES.map((cat) => {
            const count = SKILLS.filter((s) => s.category === cat.id).length;
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => setActiveCategory(cat.id)}
                className={cn(
                  "rounded-full border px-3 py-1 text-[12px] font-medium transition",
                  active
                    ? "border-ink bg-ink text-paper-card"
                    : "border-hairline bg-paper-card text-ink-muted hover:border-hairline-strong hover:text-ink"
                )}
              >
                {cat.label}
                <span className={cn("ml-1 font-mono text-[10.5px]", active ? "text-paper-warm/80" : "text-stone-muted")}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Skill Cards Grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
        {visibleSkills.map((skill) => {
          const catMeta = SKILL_CATEGORIES.find((c) => c.id === skill.category);
          const isCopied = copiedId === skill.id;
          return (
            <button
              key={skill.id}
              type="button"
              onClick={() => handleCopy(skill.id)}
              className="group editorial-card-interactive flex flex-col justify-between p-4 text-left"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold text-vermilion">
                    /{skill.id}
                  </span>
                  <span className="font-mono text-[9.5px] uppercase tracking-wider text-stone-muted">
                    {catMeta?.labelEn}
                  </span>
                </div>
                <p className="mt-2 text-[14.5px] font-semibold text-ink transition-colors group-hover:text-vermilion">
                  {skill.name}
                </p>
                <p className="mt-1 text-[12px] leading-relaxed text-ink-muted">
                  {skill.description}
                </p>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-hairline/70 pt-2.5">
                <span className="text-[10.5px] text-stone-muted">
                  {catMeta?.label}
                </span>
                <span
                  className={cn(
                    "font-mono text-[10.5px] font-medium transition-colors",
                    isCopied
                      ? "text-verdigris"
                      : "text-stone-muted group-hover:text-ink"
                  )}
                >
                  {isCopied ? "已复制 ✓" : "复制指令"}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
