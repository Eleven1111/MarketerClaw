"use client";

import { useState, useMemo } from "react";
import { SKILLS, type CampaignMeta, type DispatchResult } from "@/lib/types";
import { completionPercent, cn } from "@/lib/utils";
import { useWorkspaceUI } from "@/components/layout/app-shell";
import { CampaignCard } from "./campaign-card";
import { SkillMatrix } from "./skill-matrix";

interface DashboardClientProps {
  campaigns: CampaignMeta[];
  memoryUpdatedAt: string | null;
}

const SAMPLE_PROMPTS = [
  "给新款防晒霜写一篇小红书种草笔记",
  "生成新品发布的商业海报 HTML",
  "审查这篇广告文案是否违反广告法",
  "策划一场 Q3 品牌全链路发布战役",
];

type FilterMode = "all" | "poster" | "reviewed" | "multiplatform";
type SortMode = "recent" | "progress";

export function DashboardClient({
  campaigns,
  memoryUpdatedAt,
}: DashboardClientProps) {
  const { openBrandMemory, openNewCampaign } = useWorkspaceUI();

  // CMO live dispatch bar state
  const [prompt, setPrompt] = useState("");
  const [dispatching, setDispatching] = useState(false);
  const [dispatchResult, setDispatchResult] = useState<DispatchResult | null>(null);
  const [copiedDispatch, setCopiedDispatch] = useState(false);

  // Campaign search/filter/sort state
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterMode>("all");
  const [sort, setSort] = useState<SortMode>("recent");

  const runDispatch = async (inputText?: string) => {
    const text = (inputText ?? prompt).trim();
    if (!text || dispatching) return;
    if (inputText) setPrompt(inputText);
    setDispatching(true);
    try {
      const res = await fetch("/api/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: text }),
      });
      if (res.ok) {
        const data: DispatchResult = await res.json();
        setDispatchResult(data);
      }
    } finally {
      setDispatching(false);
    }
  };

  const totalFiles = useMemo(
    () => campaigns.reduce((acc, c) => acc + c.fileCount, 0),
    [campaigns]
  );

  const reviewedCount = useMemo(
    () => campaigns.filter((c) => c.reviewVerdict === "pass").length,
    [campaigns]
  );

  const posterCount = useMemo(
    () => campaigns.filter((c) => c.hasPoster).length,
    [campaigns]
  );

  const filteredCampaigns = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = campaigns.filter((c) => {
      if (filter === "poster" && !c.hasPoster) return false;
      if (filter === "reviewed" && c.reviewVerdict !== "pass") return false;
      if (filter === "multiplatform" && c.platforms.length === 0) return false;
      if (!q) return true;
      return (
        c.slug.toLowerCase().includes(q) ||
        (c.excerpt && c.excerpt.toLowerCase().includes(q)) ||
        c.platforms.some((p) => p.toLowerCase().includes(q))
      );
    });

    if (sort === "progress") {
      return [...list].sort(
        (a, b) => completionPercent(b.steps) - completionPercent(a.steps)
      );
    }
    return list;
  }, [campaigns, search, filter, sort]);

  return (
    <div className="mx-auto max-w-[1440px] space-y-12 px-5 py-8 sm:px-8 sm:py-10">
      {/* ── Editorial Hero + CMO Dispatch + Telemetry Ledger ── */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Editorial Masthead & Live CMO Router */}
        <div className="flex flex-col justify-between space-y-6 lg:col-span-7 animate-reveal-up">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-2 w-2 rounded-full bg-vermilion" />
              <span className="editorial-label">
                MARKETING WAR ROOM · STATELESS DELIVERABLES
              </span>
            </div>
            <h1 className="mt-3 font-serif text-[36px] font-semibold leading-[1.15] tracking-tight text-ink sm:text-[46px]">
              把每一次营销战役，
              <br />
              <span className="italic text-vermilion">编译为可审计的实战资产。</span>
            </h1>
            <p className="mt-3 max-w-xl text-[14.5px] leading-relaxed text-ink-muted">
              无需维护脆弱状态锁，直接从磁盘 deliverables 实时投影进度。输入一句营销目标，CMO 路由器即刻定位最优技能与落盘路径。
            </p>
          </div>

          {/* Live CMO Dispatch Bar (Obsidian Contrast Surface) */}
          <div className="overflow-hidden rounded-2xl border border-obsidian-border bg-obsidian text-[#F6F3EC] shadow-obsidian-float">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runDispatch();
              }}
              className="flex items-center gap-2 px-4 py-3"
            >
              <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-vermilion font-mono text-[11px] font-bold text-white">
                /
              </span>
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="向 CMO 描述你的营销需求，实时演练路由..."
                className="flex-1 bg-transparent text-[13.5px] text-[#F6F3EC] placeholder:text-[#7E786E] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!prompt.trim() || dispatching}
                className="rounded-full bg-vermilion px-4 py-1.5 text-[12px] font-medium text-white transition hover:bg-vermilion-deep disabled:opacity-45"
              >
                {dispatching ? "路由中..." : "CMO 分诊 →"}
              </button>
            </form>

            {/* Dispatch Result Ticket */}
            {dispatchResult ? (
              <div className="border-t border-obsidian-border bg-[#1D1B18] px-4 py-3.5 animate-fade-in">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-widest text-[#8E887C]">
                      ROUTE
                    </span>
                    <span className="rounded bg-obsidian-elevated px-2 py-0.5 font-mono text-[11px] text-[#B8B1A6]">
                      {dispatchResult.entry}
                    </span>
                    <span className="text-[#6E685E]">→</span>
                    <span className="rounded bg-vermilion/20 px-2.5 py-0.5 font-mono text-[12px] font-semibold text-[#FF785A]">
                      /{dispatchResult.skill}
                    </span>
                    <span className="text-[12.5px] text-[#E4DFD4]">
                      {dispatchResult.skillInfo?.description}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(dispatchResult.command).catch(() => {});
                        setCopiedDispatch(true);
                        setTimeout(() => setCopiedDispatch(false), 1500);
                      }}
                      className="rounded-full border border-obsidian-border bg-obsidian-elevated px-3 py-1 text-[11px] text-[#E4DFD4] transition hover:border-[#4A453E]"
                    >
                      {copiedDispatch ? "已复制 ✓" : "复制指令"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        openNewCampaign({
                          goal: dispatchResult.prompt,
                          suggestedSkill: dispatchResult.skill,
                        })
                      }
                      className="rounded-full bg-paper-card px-3 py-1 text-[11px] font-semibold text-ink transition hover:bg-paper"
                    >
                      以此创建战役
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-obsidian-border/80 bg-[#11100E] px-4 py-2.5">
                <span className="font-mono text-[10px] uppercase tracking-wider text-[#6E685E] mr-1">
                  试试：
                </span>
                {SAMPLE_PROMPTS.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => runDispatch(sample)}
                    className="rounded-full border border-obsidian-border bg-obsidian-elevated/70 px-2.5 py-0.5 text-[11px] text-[#A8A196] transition hover:border-[#4A453E] hover:text-[#F6F3EC]"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Architectural Telemetry Ledger */}
        <div className="lg:col-span-5 animate-reveal-up stagger-2">
          <div className="editorial-card flex h-full flex-col justify-between overflow-hidden">
            <div className="flex items-center justify-between border-b border-hairline bg-paper/70 px-5 py-3">
              <span className="editorial-label">WORKSPACE TELEMETRY</span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] text-verdigris">
                <span className="h-1.5 w-1.5 rounded-full bg-verdigris" />
                STATELESS SYNC
              </span>
            </div>

            {/* 2x2 Metrics Grid */}
            <div className="grid flex-1 grid-cols-2 divide-x divide-y divide-hairline">
              <div className="p-5">
                <p className="editorial-label">战役档案</p>
                <p className="mt-2 font-serif text-[40px] font-semibold leading-none tabular-nums text-ink">
                  {campaigns.length}
                </p>
                <p className="mt-2 text-[12px] text-ink-muted">
                  含 {posterCount} 个 HTML 海报项目
                </p>
              </div>
              <div className="p-5">
                <p className="editorial-label">已落盘交付物</p>
                <p className="mt-2 font-serif text-[40px] font-semibold leading-none tabular-nums text-ink">
                  {totalFiles}
                </p>
                <p className="mt-2 text-[12px] text-ink-muted">
                  Markdown &amp; HTML 资产
                </p>
              </div>
              <div className="p-5">
                <p className="editorial-label">双审通过</p>
                <p className="mt-2 font-serif text-[40px] font-semibold leading-none tabular-nums text-verdigris">
                  {reviewedCount}
                </p>
                <p className="mt-2 text-[12px] text-ink-muted">
                  品牌调性 + 广告法门禁
                </p>
              </div>
              <div className="p-5">
                <p className="editorial-label">专项技能</p>
                <p className="mt-2 font-serif text-[40px] font-semibold leading-none tabular-nums text-vermilion">
                  {SKILLS.length}
                </p>
                <p className="mt-2 text-[12px] text-ink-muted">
                  v3 全链路高内聚矩阵
                </p>
              </div>
            </div>

            {/* Brand Memory Shortcut Strip */}
            <button
              type="button"
              onClick={openBrandMemory}
              className="group flex items-center justify-between border-t border-hairline bg-paper/70 px-5 py-3.5 text-left transition hover:bg-paper-warm"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-hairline bg-paper-card font-mono text-[11px] font-semibold text-ink">
                  M
                </span>
                <div>
                  <p className="text-[12.5px] font-semibold text-ink group-hover:text-vermilion transition-colors">
                    查看品牌记忆档案 (Brand Brain)
                  </p>
                  <p className="font-mono text-[10.5px] text-ink-muted">
                    {memoryUpdatedAt
                      ? `memory/brand-memory.md · 已同步`
                      : `尚未写入 brand-memory.md`}
                  </p>
                </div>
              </div>
              <span className="font-mono text-[12px] text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-vermilion">
                →
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* ── Campaigns Gallery ── */}
      <section className="space-y-5">
        <div className="flex flex-col gap-4 border-b border-hairline pb-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="editorial-label">ACTIVE DOSSIERS</p>
            <h2 className="mt-1 font-serif text-[28px] font-semibold tracking-tight text-ink">
              营销战役档案
              <span className="ml-2.5 font-mono text-[14px] font-normal text-stone-muted">
                ({filteredCampaigns.length}/{campaigns.length})
              </span>
            </h2>
          </div>

          {/* Search + Filter + Sort Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <svg
                width="14"
                height="14"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-muted"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="检索战役 / 平台 / 摘要..."
                className="w-56 rounded-full border border-hairline bg-paper-card py-1.5 pl-8 pr-3.5 text-[12.5px] text-ink placeholder:text-stone-muted transition focus:border-vermilion focus:outline-none"
              />
            </div>

            <div className="flex items-center rounded-full border border-hairline bg-paper-card p-0.5">
              {(
                [
                  { id: "all", label: "全部" },
                  { id: "poster", label: "含海报" },
                  { id: "reviewed", label: "已双审" },
                  { id: "multiplatform", label: "含平台稿" },
                ] as { id: FilterMode; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={cn(
                    "rounded-full px-3 py-1 text-[11.5px] font-medium transition",
                    filter === tab.id
                      ? "bg-ink text-paper-card"
                      : "text-ink-muted hover:text-ink"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setSort(sort === "recent" ? "progress" : "recent")}
              className="btn-ghost text-[12px]"
              title="切换排序方式"
            >
              排序：{sort === "recent" ? "最近更新" : "完成度"}
            </button>
          </div>
        </div>

        {filteredCampaigns.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredCampaigns.map((c, idx) => (
              <CampaignCard key={c.slug} campaign={c} index={idx} />
            ))}
          </div>
        ) : (
          <div className="editorial-card flex flex-col items-center justify-center gap-3 py-16 text-center">
            <p className="font-serif text-[22px] text-ink">
              {campaigns.length === 0 ? "还没有营销战役档案" : "未找到匹配的战役"}
            </p>
            <p className="text-[13px] text-ink-muted">
              {campaigns.length === 0
                ? "点击下方按钮创建你的第一个营销作战计划"
                : "尝试清空检索词或切换筛选条件"}
            </p>
            {campaigns.length === 0 ? (
              <button
                type="button"
                onClick={() => openNewCampaign()}
                className="btn-vermilion mt-2"
              >
                + 发起第一个战役
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setFilter("all");
                }}
                className="btn-ghost mt-2"
              >
                重置筛选
              </button>
            )}
          </div>
        )}
      </section>

      {/* ── 25-Skill Interactive Matrix ── */}
      <SkillMatrix />
    </div>
  );
}
