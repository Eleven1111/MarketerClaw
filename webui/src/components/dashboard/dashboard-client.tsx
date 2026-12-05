"use client";

import { useMemo, useState } from "react";
import type { CampaignMeta, DispatchResult } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useWorkspaceUI } from "@/components/layout/app-shell";
import { CampaignCard } from "./campaign-card";
import { SkillMatrix } from "./skill-matrix";
import { QuickActionModal, type QuickScenario } from "./quick-action-modal";

interface DashboardClientProps {
  campaigns: CampaignMeta[];
}

type FilterMode = "all" | "reviewed" | "poster";

export function DashboardClient({ campaigns }: DashboardClientProps) {
  const {
    openNewCampaign,
    openBrandMemory,
    openMarketingLab,
    openEngineSettings,
    engineLabel,
  } = useWorkspaceUI();

  // Command bar state
  const [prompt, setPrompt] = useState("");
  const [dispatching, setDispatching] = useState(false);
  const [dispatchResult, setDispatchResult] = useState<DispatchResult | null>(null);

  // Quick Action Modal state
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickScenario, setQuickScenario] = useState<QuickScenario>("copy");
  const [quickInitialPrompt, setQuickInitialPrompt] = useState("");

  // Campaign list controls
  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [showAllSkills, setShowAllSkills] = useState(false);

  const openQuick = (scenario: QuickScenario, prefill = "") => {
    setQuickScenario(scenario);
    setQuickInitialPrompt(prefill);
    setQuickOpen(true);
  };

  const runDispatch = async (input: string) => {
    const trimmed = input.trim();
    if (!trimmed) return;
    setDispatching(true);
    try {
      const res = await fetch("/api/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: trimmed }),
      });
      if (res.ok) {
        setDispatchResult((await res.json()) as DispatchResult);
      }
    } finally {
      setDispatching(false);
    }
  };

  const filteredCampaigns = useMemo(() => {
    let list = [...campaigns];
    if (filterMode === "reviewed") {
      list = list.filter((c) => c.reviewScore !== null);
    } else if (filterMode === "poster") {
      list = list.filter((c) => c.hasPoster);
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.slug.toLowerCase().includes(q) ||
          (c.excerpt ?? "").toLowerCase().includes(q)
      );
    }
    list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return list;
  }, [campaigns, filterMode, search]);

  const QUICK_CARDS = [
    {
      title: "写爆款内容",
      desc: "小红书 / 公众号 / 抖音口播，点选即生成",
      badge: "AI 生成",
      accent: "bg-vermilion-soft text-vermilion",
      icon: "✍️",
      onClick: () => openQuick("copy"),
    },
    {
      title: "发前合规体检",
      desc: "粘贴文案 1 秒查广告法违禁词与占位符",
      badge: "0 Token",
      accent: "bg-verdigris-soft text-verdigris",
      icon: "🛡️",
      onClick: () => openMarketingLab("compliance"),
    },
    {
      title: "做商业海报",
      desc: "选尺寸与风格，直出高清 HTML 商业海报",
      badge: "AI 生成",
      accent: "bg-ochre-soft text-ochre",
      icon: "🎨",
      onClick: () => openQuick("poster"),
    },
    {
      title: "投流盈亏算账",
      desc: "秒算保本 ROAS 与最高可承受获客成本",
      badge: "0 Token",
      accent: "bg-paper-warm text-ink",
      icon: "💰",
      onClick: () => openMarketingLab("calculator"),
    },
    {
      title: "CSV 报表诊断",
      desc: "拖入投放/GMV 表格，自动揪出烧钱异常",
      badge: "0 Token",
      accent: "bg-paper-warm text-ink",
      icon: "📊",
      onClick: () => openMarketingLab("csv"),
    },
    {
      title: "品牌红线设置",
      desc: "配置品牌定位、白名单与禁用词，处处生效",
      badge: "可编辑",
      accent: "bg-verdigris-soft text-verdigris",
      icon: "🧠",
      onClick: () => openBrandMemory(),
    },
  ];

  return (
    <div className="mx-auto max-w-[1440px] space-y-10 px-5 py-7 sm:px-8 sm:py-9">
      {/* 1. Hero Launchpad */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="editorial-label text-vermilion">MARKETING LAUNCHPAD</p>
            <h1 className="mt-1 font-serif text-[32px] font-semibold leading-tight tracking-tight text-ink sm:text-[38px]">
              今天想搞定哪件营销大事？
            </h1>
          </div>
          <button
            type="button"
            onClick={openEngineSettings}
            className="flex items-center gap-2 rounded-full border border-hairline bg-paper-card px-3.5 py-1.5 text-[12px] text-ink-muted shadow-sm transition hover:border-ink hover:text-ink"
          >
            <span className="h-2 w-2 rounded-full bg-verdigris" />
            <span>当前执行引擎：</span>
            <strong className="font-mono text-ink">{engineLabel}</strong>
            <span className="text-ink-faint">切换 ▾</span>
          </button>
        </div>

        {/* Obsidian Instant Action Bar */}
        <div className="overflow-hidden rounded-3xl border border-obsidian-border bg-obsidian p-4 text-paper-card shadow-obsidian-float sm:p-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!prompt.trim()) return;
              openQuick("custom", prompt);
            }}
            className="flex flex-col gap-3 sm:flex-row sm:items-center"
          >
            <div className="flex flex-1 items-center gap-3 rounded-2xl bg-white/[0.06] px-4 py-3 ring-1 ring-white/10 focus-within:ring-vermilion/80">
              <span className="text-[16px]">✦</span>
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="直接说人话：帮我写一篇夏季防晒喷雾小红书爆文，或分析新品上市打法..."
                className="w-full bg-transparent text-[14px] text-white placeholder:text-white/40 focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={dispatching || !prompt.trim()}
                onClick={() => runDispatch(prompt)}
                className="rounded-full border border-white/15 bg-white/5 px-4 py-3 text-[12.5px] font-medium text-white/80 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
              >
                {dispatching ? "分诊中..." : "先看路由建议"}
              </button>
              <button
                type="submit"
                disabled={!prompt.trim()}
                className="btn-vermilion shrink-0 px-5 py-3 text-[13px] disabled:opacity-40"
              >
                立即让 AI 执行 →
              </button>
            </div>
          </form>

          {/* Optional Dispatch Preview */}
          {dispatchResult && (
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-[12.5px]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-verdigris/20 px-2.5 py-0.5 font-mono text-[11px] text-emerald-300">
                  推荐技能：/{dispatchResult.skill}
                </span>
                <span className="text-white/70">
                  {dispatchResult.skillInfo?.description ?? `入口：${dispatchResult.entry}`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    openNewCampaign({
                      goal: prompt,
                      suggestedSkill: dispatchResult.skill,
                    })
                  }
                  className="rounded-full bg-white/10 px-3 py-1 text-[11.5px] font-medium text-white hover:bg-white/20"
                >
                  建为战役
                </button>
                <button
                  type="button"
                  onClick={() => openQuick("custom", prompt)}
                  className="rounded-full bg-vermilion px-3 py-1 text-[11.5px] font-medium text-white hover:bg-vermilion-deep"
                >
                  立刻运行
                </button>
              </div>
            </div>
          )}
        </div>

        {/* 6-Card iPhone Quick Actions Grid */}
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {QUICK_CARDS.map((card) => (
            <button
              key={card.title}
              type="button"
              onClick={card.onClick}
              className="paper-card group flex items-start gap-3.5 p-4 text-left"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-paper-warm text-[20px] transition-transform duration-200 group-hover:scale-105">
                {card.icon}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[15px] font-semibold text-ink group-hover:text-vermilion">
                    {card.title}
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 font-mono text-[10px] font-medium",
                      card.accent
                    )}
                  >
                    {card.badge}
                  </span>
                </div>
                <p className="mt-1 text-[12.5px] leading-relaxed text-ink-muted">
                  {card.desc}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 2. Active Campaigns with Next Best Action */}
      <section>
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="editorial-label">ACTIVE CAMPAIGNS</p>
            <h2 className="mt-1 font-serif text-[26px] font-semibold tracking-tight text-ink">
              正在推进的营销战役
              <span className="ml-2 font-mono text-[14px] font-normal text-ink-faint">
                ({filteredCampaigns.length})
              </span>
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <svg
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint"
                width="13"
                height="13"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="筛选战役..."
                className="w-40 rounded-full border border-hairline bg-paper-card py-1.5 pl-8 pr-3 text-[12px] text-ink placeholder:text-ink-faint focus:border-ink focus:outline-none sm:w-48"
              />
            </div>

            <div className="flex items-center rounded-full border border-hairline bg-paper-card p-0.5">
              {(
                [
                  { id: "all", label: "全部" },
                  { id: "reviewed", label: "已审稿" },
                  { id: "poster", label: "含海报" },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  onClick={() => setFilterMode(f.id)}
                  className={cn(
                    "rounded-full px-3 py-1 text-[11.5px] font-medium transition-colors",
                    filterMode === f.id
                      ? "bg-ink text-paper-card"
                      : "text-ink-muted hover:text-ink"
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredCampaigns.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-hairline-strong bg-paper-card/60 py-14 text-center">
            <p className="font-serif text-[20px] text-ink">
              {campaigns.length === 0 ? "还没有正在推进的战役" : "没有符合条件的战役"}
            </p>
            <button
              onClick={() => openNewCampaign()}
              className="btn-vermilion mt-4"
            >
              + 发起第一场战役
            </button>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredCampaigns.map((campaign, idx) => (
              <CampaignCard key={campaign.slug} campaign={campaign} index={idx} />
            ))}
          </div>
        )}
      </section>

      {/* 3. Collapsible App Library (25 Professional Skills) */}
      <section className="border-t border-hairline pt-6">
        <button
          type="button"
          onClick={() => setShowAllSkills((v) => !v)}
          className="flex w-full items-center justify-between rounded-2xl border border-hairline bg-paper-card px-5 py-3.5 text-left transition hover:border-hairline-strong"
        >
          <div>
            <span className="editorial-label">APP LIBRARY · 专家技能库</span>
            <p className="mt-0.5 text-[13.5px] font-medium text-ink">
              查看全部 25 个 MarketerClaw 专业营销模块
            </p>
          </div>
          <span className="rounded-full bg-paper-warm px-3 py-1 font-mono text-[11.5px] text-ink-muted">
            {showAllSkills ? "收起 ▲" : "展开全部 ▼"}
          </span>
        </button>

        {showAllSkills && (
          <div className="mt-6">
            <SkillMatrix />
          </div>
        )}
      </section>

      <QuickActionModal
        open={quickOpen}
        scenario={quickScenario}
        initialPrompt={quickInitialPrompt}
        onClose={() => setQuickOpen(false)}
      />
    </div>
  );
}
