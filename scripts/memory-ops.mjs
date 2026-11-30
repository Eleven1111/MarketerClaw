#!/usr/bin/env node
/**
 * memory-ops.mjs — Deterministic brand-memory & profile helper (mc-memory).
 *
 * Eliminates manual line-counting by LLMs when enforcing the 100-line resident
 * layer budget and validates brand-memory.md section structure against
 * templates/disciplines/memory.md.
 *
 * Usage:
 *   node scripts/memory-ops.mjs init [--workspace <dir>] [--brand <slug>]
 *   node scripts/memory-ops.mjs stats [<path-to-brand-memory.md>] [--max-resident 100]
 *   node scripts/memory-ops.mjs check [<path-to-brand-memory.md>] [--max-resident 100]
 *
 * Zero external dependencies (Node built-in only).
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from "fs";
import { resolve, join, dirname } from "path";
import { fileURLToPath } from "url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const ARCHIVE_MARKER = "<!-- ARCHIVE BELOW";
export const REQUIRED_SECTIONS = [
  "## 品牌定位",
  "## 品牌人格与语调红线",
  "## 当前主推",
  "## 已验证的核心洞察",
  "## 待验证洞察",
  "## Campaign 历史",
  "## 诊断记录",
  "## 历史洞察（含已过期）",
];
export const DEFAULT_MAX_RESIDENT_LINES = 100;

export function inspectBrandMemory(text, { maxResidentLines = DEFAULT_MAX_RESIDENT_LINES } = {}) {
  const lines = String(text ?? "").split("\n");
  const markerIdx = lines.findIndex((l) => l.includes(ARCHIVE_MARKER));
  const hasMarker = markerIdx >= 0;
  const residentLines = hasMarker ? markerIdx : lines.length;
  const archiveLines = hasMarker ? Math.max(0, lines.length - markerIdx - 1) : 0;

  const missingSections = REQUIRED_SECTIONS.filter(
    (h) => !lines.some((l) => l.trim() === h)
  );

  // Check section ordering for present sections
  const positions = REQUIRED_SECTIONS.map((h) => ({
    heading: h,
    idx: lines.findIndex((l) => l.trim() === h),
  })).filter((p) => p.idx >= 0);

  const outOfOrder = [];
  for (let i = 1; i < positions.length; i++) {
    if (positions[i].idx < positions[i - 1].idx) {
      outOfOrder.push(`${positions[i].heading} appears before ${positions[i - 1].heading}`);
    }
  }

  const errors = [];
  if (!hasMarker) errors.push("missing ARCHIVE BELOW marker (legacy format — migrate before writing)");
  if (missingSections.length) errors.push(`missing section(s): ${missingSections.join(", ")}`);
  if (outOfOrder.length) errors.push(`section order mismatch: ${outOfOrder.join("; ")}`);
  if (residentLines > maxResidentLines) {
    errors.push(`resident layer has ${residentLines} lines (budget: <= ${maxResidentLines}) — archive old items`);
  }

  return {
    ok: errors.length === 0,
    totalLines: lines.length,
    residentLines,
    archiveLines,
    maxResidentLines,
    overBudget: residentLines > maxResidentLines,
    hasMarker,
    missingSections,
    outOfOrder,
    errors,
  };
}

export function initMemoryFiles({ workspace = process.cwd(), brand = null } = {}) {
  const created = [];
  const skipped = [];

  const brandSeed = join(ROOT, "memory", "brand-memory.seed.md");
  const profileSeed = join(ROOT, "memory", "default", "profile.seed.md");

  const brandTarget = brand
    ? join(workspace, "memory", brand, "brand-memory.md")
    : join(workspace, "memory", "brand-memory.md");
  const profileTarget = join(workspace, "memory", "default", "profile.md");

  for (const [seed, target] of [
    [brandSeed, brandTarget],
    [profileSeed, profileTarget],
  ]) {
    if (existsSync(target)) {
      skipped.push(target);
      continue;
    }
    mkdirSync(dirname(target), { recursive: true });
    if (existsSync(seed)) {
      copyFileSync(seed, target);
    } else {
      writeFileSync(target, "", "utf-8");
    }
    created.push(target);
  }
  return { created, skipped };
}

// ── CLI ───────────────────────────────────────────────────────────────────────

function getArg(args, flag, fallback = null) {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] ?? fallback : fallback;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const cmd = args[0];

  if (cmd === "init") {
    const workspace = getArg(args, "--workspace", process.cwd());
    const brand = getArg(args, "--brand", null);
    const res = initMemoryFiles({ workspace, brand });
    process.stdout.write(JSON.stringify(res, null, 2) + "\n");
    process.exit(0);
  }

  if (cmd === "stats" || cmd === "check") {
    const target = args[1] && !args[1].startsWith("--")
      ? args[1]
      : join(process.cwd(), "memory", "brand-memory.md");
    const maxResidentLines = Number(getArg(args, "--max-resident", String(DEFAULT_MAX_RESIDENT_LINES)));
    if (!existsSync(target)) {
      process.stderr.write(`[memory-ops] File not found: ${target}\n`);
      process.exit(1);
    }
    const report = inspectBrandMemory(readFileSync(target, "utf-8"), { maxResidentLines });
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
    process.exit(cmd === "check" && !report.ok ? 1 : 0);
  }

  process.stderr.write("Usage: memory-ops.mjs <init|stats|check> [path] [--max-resident 100]\n");
  process.exit(1);
}
