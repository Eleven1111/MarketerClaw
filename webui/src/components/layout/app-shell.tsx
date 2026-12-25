"use client";

import { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import type { EngineSettings } from "@/lib/settings";
import type { TaskSummary } from "@/lib/task-types";
import { TaskCenter, type TaskCenterHandle } from "./task-center";
import { CommandPalette } from "./command-palette";
import { BrandMemoryDrawer } from "./brand-memory-drawer";
import { NewCampaignModal, type ProjectPrefill } from "./new-campaign-modal";
import { EngineSettingsModal } from "./engine-settings-modal";
import { MarketingLabDrawer, type LabTab } from "./marketing-lab-drawer";

interface WorkspaceUIContextValue {
  openCommandPalette: () => void;
  openBrandMemory: () => void;
  openEngineSettings: () => void;
  openMarketingLab: (tab?: LabTab) => void;
  openNewCampaign: (prefill?: ProjectPrefill) => void;
  notifyTaskSubmitted: (task: TaskSummary) => void;
  engineLabel: string;
}

const WorkspaceUIContext = createContext<WorkspaceUIContextValue>({
  openCommandPalette: () => {},
  openBrandMemory: () => {},
  openEngineSettings: () => {},
  openMarketingLab: () => {},
  openNewCampaign: () => {},
  notifyTaskSubmitted: () => {},
  engineLabel: "检测引擎中...",
});

export function useWorkspaceUI() {
  return useContext(WorkspaceUIContext);
}

function formatEngineLabel(s: EngineSettings | null): string {
  if (!s) return "配置执行引擎";
  if (s.mode === "cli") {
    const map: Record<string, string> = {
      claude: "Claude -p",
      codex: "Codex exec",
      gemini: "Gemini -p",
    };
    return `本地 · ${map[s.cliProvider] || s.cliProvider}`;
  }
  return s.apiKeyConfigured
    ? `API · ${s.apiModel || s.apiProtocol}`
    : "API 未配置 Key";
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const taskCenter = useRef<TaskCenterHandle>(null);
  const notifyTaskSubmitted = useCallback((task: TaskSummary) => {
    taskCenter.current?.notifyTaskSubmitted(task);
  }, []);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [engineOpen, setEngineOpen] = useState(false);
  const [labOpen, setLabOpen] = useState(false);
  const [labTab, setLabTab] = useState<LabTab>("compliance");
  const [newCampaignOpen, setNewCampaignOpen] = useState(false);
  const [campaignPrefill, setCampaignPrefill] = useState<
    ProjectPrefill | undefined
  >(undefined);
  const [engineSettings, setEngineSettings] = useState<EngineSettings | null>(null);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d: { settings?: EngineSettings }) => {
        if (d.settings) setEngineSettings(d.settings);
      })
      .catch(() => {});
  }, []);

  const openCommandPalette = useCallback(() => setCmdOpen(true), []);
  const openBrandMemory = useCallback(() => setMemoryOpen(true), []);
  const openEngineSettings = useCallback(() => setEngineOpen(true), []);
  const openMarketingLab = useCallback((tab: LabTab = "compliance") => {
    setLabTab(tab);
    setLabOpen(true);
  }, []);
  const openNewCampaign = useCallback(
    (prefill?: ProjectPrefill) => {
      setCampaignPrefill(prefill);
      setNewCampaignOpen(true);
    },
    []
  );

  // Global ⌘K / Ctrl+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!document.querySelector("dialog[open]") && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const isHome = pathname === "/";
  const engineLabel = formatEngineLabel(engineSettings);

  return (
    <WorkspaceUIContext.Provider
      value={{
        openCommandPalette,
        openBrandMemory,
        openEngineSettings,
        openMarketingLab,
        openNewCampaign,
        notifyTaskSubmitted,
        engineLabel,
      }}
    >
      {/* Top Architectural Masthead */}
      <header className="sticky top-0 z-40 h-14 border-b border-hairline bg-paper/85 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between px-4 sm:px-8">
          {/* Brand Monogram */}
          <div className="flex items-center gap-5">
            <Link href="/" aria-label="MarketerClaw 工作台" className="group flex items-center gap-2.5">
              <div className="relative flex h-8 w-8 items-center justify-center rounded-xl bg-ink text-paper-card shadow-sm transition-transform duration-200 group-hover:scale-105">
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    d="M4 18V6L10.5 13.5L17 6V18"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle cx="19.5" cy="6.5" r="2.5" fill="#D9411E" />
                </svg>
              </div>
              <span className="hidden min-[520px]:inline font-serif text-[20px] font-semibold tracking-tight text-ink">
                MarketerClaw
              </span>
            </Link>

            {/* Primary Nav */}
            <nav className="hidden items-center gap-1 lg:flex">
              <Link
                href="/"
                className={cn(
                  "rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors",
                  isHome
                    ? "bg-ink text-paper-card"
                    : "text-ink-muted hover:bg-paper-warm hover:text-ink"
                )}
              >
                工作台
              </Link>
              <button
                onClick={() => openMarketingLab("compliance")}
                className="rounded-full px-3.5 py-1.5 text-[13px] font-medium text-ink-muted transition-colors hover:bg-paper-warm hover:text-ink"
              >
                工具箱
              </button>
              <button
                onClick={openBrandMemory}
                className="flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium text-ink-muted transition-colors hover:bg-paper-warm hover:text-ink"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-verdigris" />
                品牌红线
              </button>
            </nav>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2">
            <TaskCenter ref={taskCenter} />
            {/* Engine Status Pill */}
            <button
              onClick={openEngineSettings}
              className="flex items-center gap-2 rounded-full border border-hairline bg-paper-card px-3 py-1.5 text-[12px] font-medium text-ink shadow-sm transition hover:border-hairline-strong"
              aria-label="AI 设置"
              title={engineLabel}
            >
              <span className="h-2 w-2 rounded-full bg-verdigris" />
              <span className="max-w-[52px] min-[370px]:max-w-[78px] sm:max-w-[130px] truncate font-mono text-[11.5px]">
                AI 设置
              </span>
            </button>

            <button
              aria-label="搜索命令" onClick={openCommandPalette}
              className="group hidden items-center gap-2 rounded-full border border-hairline bg-paper-card px-3 py-1.5 text-[12px] text-ink-muted shadow-sm transition hover:border-hairline-strong hover:text-ink md:flex"
            >
              <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <span className="kbd-cap">⌘K</span>
            </button>

            <button
              onClick={() => openNewCampaign()}
              aria-label="新建项目"
              className="btn-vermilion max-sm:px-3"
            >
              <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg>
              <span className="hidden sm:inline">新建项目</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="min-h-[calc(100vh-56px)]">{children}</main>

      {/* Global Overlays */}
      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        onCreateFromDispatch={(prefill) => openNewCampaign(prefill)}
        onOpenMemory={() => setMemoryOpen(true)}
      />
      <BrandMemoryDrawer
        open={memoryOpen}
        onClose={() => setMemoryOpen(false)}
      />
      <EngineSettingsModal
        open={engineOpen}
        onClose={() => setEngineOpen(false)}
        onSaved={(s) => setEngineSettings(s)}
      />
      <MarketingLabDrawer
        open={labOpen}
        initialTab={labTab}
        onClose={() => setLabOpen(false)}
      />
      <NewCampaignModal
        open={newCampaignOpen}
        prefill={campaignPrefill}
        onClose={() => setNewCampaignOpen(false)}
      />
    </WorkspaceUIContext.Provider>
  );
}
