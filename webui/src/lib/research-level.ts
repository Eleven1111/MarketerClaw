import fs from "node:fs";
import { budgets, campaignResearchLevel } from "../../../scripts/research.mjs";
import { campaignDirFor, campaignFilePath, readCampaignFile } from "./campaigns";
import type { ResearchLevel } from "./task-types";

export class ResearchLevelError extends Error {}

export function normalizeResearchLevel(value: unknown): ResearchLevel | undefined {
  if (value === undefined) return;
  if (value === "full") return "deep";
  if (typeof value !== "string" || !Object.hasOwn(budgets, value)) {
    throw new ResearchLevelError("研究档位须为 quick、standard、deep 或 exhaustive，旧值 full 等同 deep。");
  }
  return value as ResearchLevel;
}

export function readResearchDocument(content: string) {
  const marker = content.match(/^\uFEFF?<!-- marketerclaw-research-level: (quick|standard|deep|exhaustive|full) -->(?:\r?\n|$)/);
  return {
    content: marker ? content.slice(marker[0].length) : content,
    researchLevel: normalizeResearchLevel(marker?.[1]),
  };
}

// The CLI owns the campaign default. Only the workbench sees unfinished .drafts.
export function campaignLevel(slug: string, requested?: ResearchLevel) {
  const dir = campaignDirFor(slug);
  if (!dir) throw new ResearchLevelError("无效的战役目录");
  const exists = (file: string) => {
    const name = campaignFilePath(slug, file);
    return name && fs.existsSync(name);
  };
  const stored = normalizeResearchLevel(campaignResearchLevel(dir, "") || undefined);
  const ledger = exists("research/queries.json") && exists("research/evidence.json") ? stored : undefined;
  if (requested && ledger && requested !== ledger) {
    throw new ResearchLevelError(`已有研究台账使用 ${ledger}，无法在同一项目改为 ${requested}。请沿用原档位或另建项目。`);
  }
  if (requested || ledger) return { ledger, level: requested ?? ledger };
  const draft = readCampaignFile(slug, ".drafts/research.md");
  return { ledger, level: (draft ? readResearchDocument(draft).researchLevel : undefined) ?? stored };
}

// Historical reports stay readable even when the ledger needs repair.
export function researchMetadata(slug: string, embedded?: ResearchLevel) {
  try {
    const { ledger, level } = campaignLevel(slug);
    return { researchLevel: ledger ?? embedded ?? level ?? "quick", researchLevelLocked: !!ledger };
  } catch {
    return { researchLevel: embedded, researchLevelWarning: "无法读取研究档位，请在本地核对台账。" };
  }
}

// Older clients passed the research level as "mode" on research.md only.
export function documentLevel(file: string, slug?: string, requested?: string, mode?: string, embedded?: ResearchLevel) {
  if (file !== "research.md") {
    if (requested !== undefined) throw new ResearchLevelError("研究档位只适用于 research.md。");
    return;
  }
  const explicit = normalizeResearchLevel(requested);
  const legacy = normalizeResearchLevel(mode);
  if (explicit && legacy && explicit !== legacy) throw new ResearchLevelError("研究档位与旧版 mode 冲突。");
  const level = explicit ?? legacy;
  // A model-generated Markdown comment may not lower an existing campaign or draft level.
  return (slug ? campaignLevel(slug, level).level : level) ?? embedded ?? "quick";
}
