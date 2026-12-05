import fs from "fs";
import path from "path";
import type {
  CampaignMeta,
  CampaignDetail,
  CampaignFile,
  StepStatus,
  AgentStatus,
  AgentLogEntry,
  BrandMemoryData,
} from "./types";
import { WORKFLOW_STEPS } from "./types";
import { parseReviewRubric } from "./rubric";

// Same anchoring as scripts/lib.mjs: MC_WORKSPACE wins, otherwise the repo
// root next to webui/ (the legacy local-repo layout).
const WORKSPACE_ROOT = process.env.MC_WORKSPACE
  ? path.resolve(process.env.MC_WORKSPACE)
  : path.resolve(process.cwd(), "..");

const CAMPAIGNS_DIR = path.join(WORKSPACE_ROOT, "campaigns");
const MEMORY_FILE = path.join(WORKSPACE_ROOT, "memory", "brand-memory.md");

function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

/** True if `target` is `base` itself or strictly inside it. */
function isInside(base: string, target: string): boolean {
  const rel = path.relative(base, target);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

/** Resolve a campaign directory; null for slugs that escape campaigns/. */
function campaignDirFor(slug: string): string | null {
  const dir = path.resolve(CAMPAIGNS_DIR, slug);
  return dir !== CAMPAIGNS_DIR && isInside(CAMPAIGNS_DIR, dir) ? dir : null;
}

function isDeliverableFile(name: string): boolean {
  return name.endsWith(".md") || name.endsWith(".html");
}

function fileStatus(campaignDir: string, file: string): StepStatus {
  const target = path.join(campaignDir, file);
  if (file.endsWith("/")) {
    return fs.existsSync(target) &&
      fs.readdirSync(target).filter((f) => isDeliverableFile(f)).length > 0
      ? "done"
      : "pending";
  }
  return fs.existsSync(target) ? "done" : "pending";
}

/**
 * Derive step statuses purely from files on disk (stateless — no .status.json).
 * Any step that has either its primary output file or a mapped secondary output
 * (e.g. poster.html, storyteller.md, dashboard.md, compete.md) is marked "done".
 */
function resolveSteps(campaignDir: string): Record<string, StepStatus> {
  const steps: Record<string, StepStatus> = {};
  const doneSteps = new Set<string>();

  try {
    for (const entry of fs.readdirSync(campaignDir, { withFileTypes: true })) {
      if (entry.isFile() && isDeliverableFile(entry.name)) {
        doneSteps.add(matchStep(entry.name));
      } else if (entry.isDirectory() && entry.name === "content") {
        const sub = fs.readdirSync(path.join(campaignDir, "content"));
        if (sub.some((f) => isDeliverableFile(f))) doneSteps.add("content");
      }
    }
  } catch {
    // Unreadable campaign dir falls back to empty step map
  }

  for (const step of WORKFLOW_STEPS) {
    const status: StepStatus =
      doneSteps.has(step.id) || fileStatus(campaignDir, step.file) === "done"
        ? "done"
        : "pending";
    if (status === "done" || Boolean(step.manual)) {
      steps[step.id] = status;
    }
  }

  return steps;
}

/** Detect platforms from content directory file names. */
function detectPlatforms(campaignDir: string): string[] {
  const contentDir = path.join(campaignDir, "content");
  if (!fs.existsSync(contentDir)) return [];
  return fs
    .readdirSync(contentDir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => f.replace(".md", ""));
}

/** Collect all deliverable markdown/html files in a campaign directory. */
function collectDeliverables(campaignDir: string): CampaignFile[] {
  const files: CampaignFile[] = [];

  function walk(base: string, rel: string) {
    for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue;
      const full = path.join(base, entry.name);
      const relPath = rel ? path.join(rel, entry.name) : entry.name;
      if (entry.isDirectory()) {
        walk(full, relPath);
      } else if (isDeliverableFile(entry.name)) {
        const stat = fs.statSync(full);
        files.push({
          name: entry.name,
          path: relPath,
          stepId: matchStep(relPath),
          size: stat.size,
          updatedAt: stat.mtime.toISOString(),
        });
      }
    }
  }

  if (fs.existsSync(campaignDir)) walk(campaignDir, "");
  return files.sort(
    (a, b) => new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()
  );
}

/** Extract a concise 1-line editorial excerpt from the campaign's lead document. */
function extractCampaignExcerpt(campaignDir: string): string | null {
  const candidates = ["brief.md", "strategy.md", "brand.md", "copy.md"];
  for (const name of candidates) {
    const full = path.join(campaignDir, name);
    if (!fs.existsSync(full)) continue;
    try {
      const raw = fs.readFileSync(full, "utf-8");
      for (const line of raw.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        if (trimmed.startsWith("#")) {
          const heading = trimmed.replace(/^#+\s*/, "").trim();
          if (heading.length >= 6) return heading.slice(0, 88);
          continue;
        }
        if (trimmed.startsWith(">") || trimmed.startsWith("---") || trimmed.startsWith("|")) {
          continue;
        }
        const clean = trimmed.replace(/[*_`[\]]/g, "").trim();
        if (clean.length >= 10) return clean.slice(0, 96);
      }
    } catch {
      // Ignore unreadable files
    }
  }
  return null;
}

/** Extract review score & verdict if review.md exists. */
function extractReviewSummary(campaignDir: string): {
  reviewScore: number | null;
  reviewVerdict: string | null;
} {
  const reviewPath = path.join(campaignDir, "review.md");
  if (!fs.existsSync(reviewPath)) {
    return { reviewScore: null, reviewVerdict: null };
  }
  try {
    const raw = fs.readFileSync(reviewPath, "utf-8");
    const rubric = parseReviewRubric(raw);
    return {
      reviewScore: rubric?.weightedTotal ?? null,
      reviewVerdict: rubric?.verdict ?? null,
    };
  } catch {
    return { reviewScore: null, reviewVerdict: null };
  }
}

/** Get the most recent mtime among all non-hidden files in a directory. */
function latestMtime(dir: string): Date {
  let latest = new Date(0);
  if (!fs.existsSync(dir)) return latest;

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = latestMtime(full);
      if (sub > latest) latest = sub;
    } else {
      const stat = fs.statSync(full);
      if (stat.mtime > latest) latest = stat.mtime;
    }
  }
  return latest;
}

// ── Public API ──

export function listCampaigns(): CampaignMeta[] {
  ensureDir(CAMPAIGNS_DIR);

  const dirs = fs
    .readdirSync(CAMPAIGNS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("."));

  return dirs
    .map((d) => {
      const dir = path.join(CAMPAIGNS_DIR, d.name);
      const steps = resolveSteps(dir);
      const files = collectDeliverables(dir);
      const hasPoster = files.some((f) => f.stepId === "poster" && f.name.endsWith(".html"));
      const { reviewScore, reviewVerdict } = extractReviewSummary(dir);
      return {
        slug: d.name,
        name: d.name,
        updatedAt: latestMtime(dir).toISOString(),
        steps,
        platforms: detectPlatforms(dir),
        fileCount: files.length,
        hasPoster,
        reviewScore,
        reviewVerdict,
        excerpt: extractCampaignExcerpt(dir),
      } satisfies CampaignMeta;
    })
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

export function getCampaign(slug: string): CampaignDetail | null {
  const dir = campaignDirFor(slug);
  if (!dir || !fs.existsSync(dir)) return null;

  const steps = resolveSteps(dir);
  const files = collectDeliverables(dir);
  const hasPoster = files.some((f) => f.stepId === "poster" && f.name.endsWith(".html"));
  const { reviewScore, reviewVerdict } = extractReviewSummary(dir);

  return {
    slug,
    name: slug,
    updatedAt: latestMtime(dir).toISOString(),
    steps,
    platforms: detectPlatforms(dir),
    fileCount: files.length,
    hasPoster,
    reviewScore,
    reviewVerdict,
    excerpt: extractCampaignExcerpt(dir),
    files,
  };
}

export function readCampaignFile(slug: string, filePath: string): string | null {
  const dir = campaignDirFor(slug);
  if (!dir) return null;
  const full = path.resolve(dir, filePath);
  if (full === dir || !isInside(dir, full)) return null;
  if (!fs.existsSync(full)) return null;
  return fs.readFileSync(full, "utf-8");
}

export function createCampaign(
  rawSlug: string,
  briefMarkdown: string
): { campaign?: CampaignDetail; error?: string } {
  const slug = rawSlug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "");

  if (!slug || slug.length < 2 || slug.length > 64) {
    return { error: "战役 slug 需为 2–64 位英文小写字母、数字或连字符" };
  }

  const dir = campaignDirFor(slug);
  if (!dir) {
    return { error: "无效的战役路径" };
  }

  if (fs.existsSync(dir)) {
    return { error: `战役 "${slug}" 已存在` };
  }

  ensureDir(dir);
  fs.writeFileSync(path.join(dir, "brief.md"), briefMarkdown, "utf-8");

  const created = getCampaign(slug);
  if (!created) return { error: "创建失败" };
  return { campaign: created };
}

export function readBrandMemory(): BrandMemoryData {
  if (!fs.existsSync(MEMORY_FILE)) {
    return { content: "", updatedAt: null, exists: false };
  }
  const stat = fs.statSync(MEMORY_FILE);
  return {
    content: fs.readFileSync(MEMORY_FILE, "utf-8"),
    updatedAt: stat.mtime.toISOString(),
    exists: true,
  };
}

/**
 * Derive campaign status directly from deliverable files on disk (stateless).
 * Eliminates the legacy `.status.json` lock file and permanently-"running" bug.
 */
export function getAgentStatus(slug?: string): AgentStatus {
  if (slug) {
    const dir = campaignDirFor(slug);
    if (dir && fs.existsSync(dir)) {
      const files = collectDeliverables(dir);
      if (files.length > 0) {
        const latest = files[files.length - 1];
        const matched = WORKFLOW_STEPS.find((s) => s.id === latest.stepId);
        const log: AgentLogEntry[] = files.map((f) => ({
          time: f.updatedAt,
          level: "done",
          message: `✓ ${f.stepId} → ${f.path} (${formatBytes(f.size)})`,
        }));
        return {
          campaignSlug: slug,
          currentSkill: matched?.skill ?? null,
          currentStep: latest.stepId,
          status: "done",
          log,
        };
      }
    }
  }

  return {
    campaignSlug: slug ?? null,
    currentSkill: null,
    currentStep: null,
    status: "idle",
    log: [],
  };
}

const SECONDARY_FILE_STEPS: Record<string, string> = {
  "storyteller.md": "brand",
  "dashboard.md": "analytics",
  "compete.md": "monitor",
};

/** Match a relative file path to its workflow step id. */
function matchStep(relPath: string): string {
  for (const step of WORKFLOW_STEPS) {
    if (step.file.endsWith("/")) {
      if (relPath.startsWith(step.file) || relPath.startsWith(step.file.slice(0, -1))) {
        return step.id;
      }
    } else if (relPath === step.file) {
      return step.id;
    }
  }
  if (SECONDARY_FILE_STEPS[relPath]) return SECONDARY_FILE_STEPS[relPath];
  if (/^poster.*\.html$/i.test(relPath)) return "poster";
  return "other";
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n}B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)}KB`;
  return `${(n / 1024 / 1024).toFixed(1)}MB`;
}
