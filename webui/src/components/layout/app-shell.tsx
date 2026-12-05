"use client";

import { createContext, useContext, useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { CommandPalette } from "./command-palette";
import { BrandMemoryDrawer } from "./brand-memory-drawer";
import { NewCampaignModal } from "./new-campaign-modal";

interface WorkspaceUIContextValue {
  openCommandPalette: () => void;
  openBrandMemory: () => void;
  openNewCampaign: (prefill?: { goal?: string; suggestedSkill?: string }) => void;
}

const WorkspaceUIContext = createContext<WorkspaceUIContextValue>({
  openCommandPalette: () => {},
  openBrandMemory: () => {},
  openNewCampaign: () => {},
});

export function useWorkspaceUI() {
  return useContext(WorkspaceUIContext);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [cmdOpen, setCmdOpen] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [newCampaignOpen, setNewCampaignOpen] = useState(false);
  const [campaignPrefill, setCampaignPrefill] = useState<
    { goal?: string; suggestedSkill?: string } | undefined
  >(undefined);

  const openCommandPalette = useCallback(() => setCmdOpen(true), []);
  const openBrandMemory = useCallback(() => setMemoryOpen(true), []);
  const openNewCampaign = useCallback(
    (prefill?: { goal?: string; suggestedSkill?: string }) => {
      setCampaignPrefill(prefill);
      setNewCampaignOpen(true);
    },
    []
  );

  // Global ⌘K / Ctrl+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const isHome = pathname === "/";

  return (
    <WorkspaceUIContext.Provider
      value={{ openCommandPalette, openBrandMemory, openNewCampaign }}
    >
      {/* Top Architectural Masthead */}
      <header className="sticky top-0 z-40 h-14 border-b border-hairline bg-paper/85 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between px-5 sm:px-8">
          {/* Brand Monogram */}
          <div className="flex items-center gap-6">
            <Link href="/" className="group flex items-center gap-2.5">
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
              <div className="flex items-baseline gap-2">
                <span className="font-serif text-[20px] font-semibold tracking-tight text-ink">
                  MarketerClaw
                </span>
                <span className="hidden rounded-full border border-hairline-strong bg-paper-warm px-2 py-0.5 font-mono text-[9.5px] font-medium uppercase tracking-wider text-ink-muted sm:inline-block">
                  v3 · War Room
                </span>
              </div>
            </Link>

            {/* Primary Nav */}
            <nav className="hidden items-center gap-1 md:flex">
              <Link
                href="/"
                className={cn(
                  "rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors",
                  isHome
                    ? "bg-ink text-paper-card"
                    : "text-ink-muted hover:bg-paper-warm hover:text-ink"
                )}
              >
                作战总览
              </Link>
              <button
                onClick={openBrandMemory}
                className="flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium text-ink-muted transition-colors hover:bg-paper-warm hover:text-ink"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-verdigris" />
                品牌记忆
              </button>
            </nav>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2.5">
            <button
              onClick={openCommandPalette}
              className="group flex items-center gap-2.5 rounded-full border border-hairline bg-paper-card px-3.5 py-1.5 text-[12.5px] text-ink-muted shadow-sm transition hover:border-hairline-strong hover:text-ink"
            >
              <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <span className="hidden sm:inline">CMO 指令路由 / 跳转...</span>
              <span className="kbd-cap">⌘K</span>
            </button>

            <button
              onClick={() => openNewCampaign()}
              className="btn-vermilion"
            >
              <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg>
              <span className="hidden sm:inline">新建战役</span>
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
      <NewCampaignModal
        open={newCampaignOpen}
        prefill={campaignPrefill}
        onClose={() => setNewCampaignOpen(false)}
      />
    </WorkspaceUIContext.Provider>
  );
}
